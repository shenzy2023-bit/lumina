import asyncio
import os
import sys
import argparse
import aiohttp
from dotenv import load_dotenv

from pipecat.frames.control_frames import EndFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.aggregators.openai_llm_context import OpenAILLMContext
from pipecat.services.cartesia import CartesiaTTSService
from pipecat.services.deepgram import DeepgramSTTService
from pipecat.services.openai import OpenAILLMService
from pipecat.transports.services.livekit import LiveKitTransport, LiveKitParams

load_dotenv()

async def main(room_name: str, session_id: str):
    print(f"Starting Voice Agent for room {room_name}")
    
    transport = LiveKitTransport(
        LiveKitParams(
            url=os.getenv("LIVEKIT_URL"),
            api_key=os.getenv("LIVEKIT_API_KEY"),
            api_secret=os.getenv("LIVEKIT_API_SECRET"),
            token=None,  
            room_name=room_name,
            participant_identity="lumina-agent",
            participant_name="Lumina",
        )
    )

    stt = DeepgramSTTService(api_key=os.getenv("DEEPGRAM_API_KEY"))
    
    # We will use OpenRouter via OpenAILLMService
    llm = OpenAILLMService(
        api_key=os.getenv("OPENROUTER_API_KEY"),
        model="google/gemini-1.5-flash",
        base_url="https://openrouter.ai/api/v1"
    )

    tts = CartesiaTTSService(
        api_key=os.getenv("CARTESIA_API_KEY"),
        voice_id="a0e99841-438c-4a64-b6a9-fe08d57d544a" # A fast standard voice
    )

    context = OpenAILLMContext(
        [
            {"role": "system", "content": "Sen Lumina'sın. Kullanıcı ile sesli olarak sohbet ediyorsun. Yanıtların kısa, akıcı ve doğal konuşma dilinde olmalı. Markdown kullanma."},
        ]
    )

    context_aggregator = llm.create_context_aggregator(context)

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
        PipelineParams(
            allow_interruptions=True,
            enable_metrics=True,
            enable_usage_metrics=True,
        ),
    )

    @transport.event_handler("on_participant_joined")
    async def on_participant_joined(transport, participant):
        print(f"Participant joined: {participant.identity}")
        transport.capture_participant_transcription(participant.identity)
        from pipecat.frames.frames import LLMMessagesFrame
        messages = context.get_messages()
        messages.append({"role": "system", "content": "Kullanıcı odaya katıldı. Lütfen 'Merhaba, ben Lumina. Size nasıl yardımcı olabilirim?' diyerek söze başla."})
        await task.queue_frames([LLMMessagesFrame(messages)])

    @transport.event_handler("on_participant_left")
    async def on_participant_left(transport, participant, reason):
        print(f"Participant left: {participant.identity}")
        await task.queue_frames([EndFrame()])

    runner = PipelineRunner()
    
    await runner.run(task)
    print("Voice Agent ended.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Lumina Voice Agent")
    parser.add_argument("--room", required=True, help="LiveKit Room Name")
    parser.add_argument("--session", required=True, help="Session ID for context")
    args = parser.parse_args()

    asyncio.run(main(args.room, args.session))
