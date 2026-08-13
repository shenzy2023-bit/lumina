"""Lumina LiveKit voice agent for Pipecat 1.7+."""

from __future__ import annotations

import argparse
import asyncio
import os

from dotenv import load_dotenv
from pipecat.frames.frames import EndFrame, LLMRunFrame, LLMMessagesAppendFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair
from pipecat.services.cartesia.tts import CartesiaTTSService
from pipecat.services.deepgram.stt import DeepgramSTTService
from pipecat.services.openai.llm import OpenAILLMService
from pipecat.transports.livekit.transport import LiveKitParams, LiveKitTransport


PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
load_dotenv(os.path.join(PROJECT_ROOT, ".env"))


async def main(room_name: str, session_id: str, token: str) -> None:
    """Join one LiveKit room and run the STT -> LLM -> TTS pipeline."""
    del session_id

    livekit_url = os.getenv("LIVEKIT_URL", "").strip()
    deepgram_key = os.getenv("DEEPGRAM_API_KEY", "").strip()
    cartesia_key = os.getenv("CARTESIA_API_KEY", "").strip()
    openrouter_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not all((livekit_url, token, deepgram_key, cartesia_key, openrouter_key)):
        raise RuntimeError(
            "Voice agent yapılandırması eksik: LIVEKIT_URL, token, "
            "DEEPGRAM_API_KEY, CARTESIA_API_KEY ve OPENROUTER_API_KEY gereklidir."
        )

    transport = LiveKitTransport(
        livekit_url,
        token,
        room_name,
        LiveKitParams(
            audio_in_enabled=True,
            audio_out_enabled=True,
        ),
    )

    stt = DeepgramSTTService(api_key=deepgram_key)
    llm = OpenAILLMService(
        api_key=openrouter_key,
        model=os.getenv("VOICE_LLM_MODEL", "google/gemini-1.5-flash"),
        base_url="https://openrouter.ai/api/v1",
    )
    tts = CartesiaTTSService(
        api_key=cartesia_key,
        voice_id=os.getenv(
            "CARTESIA_VOICE_ID", "a0e99841-438c-4a64-b6a9-fe08d57d544a"
        ),
        model=os.getenv("CARTESIA_MODEL", "sonic-2"),
    )

    context = LLMContext(
        messages=[
            {
                "role": "system",
                "content": (
                    "Sen Lumina adındaki Türkçe konuşan, doğal ve kısa yanıtlar veren "
                    "bir sesli asistansın. Markdown, emoji veya uzun listeler kullanma."
                ),
            }
        ]
    )
    context_aggregator = LLMContextAggregatorPair(context)
    pipeline = Pipeline(
        [
            transport.input(),
            stt,
            context_aggregator.user(),
            llm,
            tts,
            transport.output(),
            context_aggregator.assistant(),
        ]
    )
    task = PipelineTask(
        pipeline,
        params=PipelineParams(
            allow_interruptions=True,
            enable_metrics=True,
            enable_usage_metrics=True,
        ),
    )

    @transport.event_handler("on_first_participant_joined")
    async def on_first_participant_joined(participant_id: str) -> None:
        print(f"Participant joined: {participant_id}")
        await task.queue_frames(
            [
                LLMMessagesAppendFrame(
                    messages=[
                        {
                            "role": "user",
                            "content": "Kullanıcı odaya katıldı. Kısa bir selam ver ve nasıl yardımcı olabileceğini sor.",
                        }
                    ]
                ),
                LLMRunFrame(),
            ]
        )

    @transport.event_handler("on_participant_disconnected")
    async def on_participant_disconnected(participant_id: str) -> None:
        print(f"Participant left: {participant_id}")
        await task.queue_frames([EndFrame()])

    await PipelineRunner().run(task)
    print("Voice Agent ended.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Lumina Voice Agent")
    parser.add_argument("--room", required=True, help="LiveKit room name")
    parser.add_argument("--session", required=True, help="Session ID")
    parser.add_argument("--token", required=True, help="Signed LiveKit participant token")
    args = parser.parse_args()
    asyncio.run(main(args.room, args.session, args.token))
