import pytest
from unittest.mock import MagicMock
from llm_manager.core.council_manager import CouncilManager


@pytest.mark.asyncio
async def test_council_manager_stream_parallel():
    # Mock router
    mock_router = MagicMock()
    mock_engine_1 = MagicMock()
    
    async def mock_stream_1(*args, **kwargs):
        yield "Görüş 1 "
        yield "detayı."
        
    mock_engine_1.stream_generate = mock_stream_1

    mock_engine_judge = MagicMock()
    async def mock_stream_judge(*args, **kwargs):
        yield "Yargıç "
        yield "kararı."
    mock_engine_judge.stream_generate = mock_stream_judge

    def get_engine_mock(model_name):
        if "judge" in model_name:
            return mock_engine_judge
        return mock_engine_1

    mock_router.get_engine.side_effect = get_engine_mock

    messages = [{"role": "user", "content": "Yapay zeka etiği hakkında ne düşünüyorsunuz?"}]
    council_members = [
        {"model": "model-1", "role_name": "Contrarian", "role_prompt": "Karşı çık"},
        {"model": "model-2", "role_name": "Principle", "role_prompt": "İlkeli yaklaş"}
    ]

    chunks = []
    async for event_str in CouncilManager.stream_council(
        router=mock_router,
        messages=messages,
        council_members=council_members,
        judge_model="model-judge",
        max_tokens=256,
        temperature=0.7
    ):
        chunks.append(event_str)

    import json
    parsed_chunks = []
    for line in "".join(chunks).splitlines():
        if line.startswith("data: "):
            data = json.loads(line[6:])
            if "chunk" in data:
                parsed_chunks.append(data["chunk"])

    text_stream = "".join(parsed_chunks)
    assert '<council_member name="Contrarian - model-1">' in text_stream
    assert '<council_member name="Principle - model-2">' in text_stream
    assert '<council_judge name="model-judge">' in text_stream
    assert 'Yargıç' in text_stream
