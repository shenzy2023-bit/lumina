import io
import pytest
from unittest.mock import patch, MagicMock, AsyncMock
from starlette.testclient import TestClient
from app import app
from llm_manager.core.deep_research import (
    DeepResearchManager,
    clean_html,
    is_pdf_candidate,
)
from PyPDF2 import PdfWriter


def test_clean_html_and_pdf_candidate():
    raw_html = (
        "<html><head><script>alert(1)</script><style>body{color:red}</style></head>"
        "<body><nav>Menu</nav><header>Header</header><main><h1>Lumina Deep Research</h1>"
        "<p>Otonom araştırma motoru.</p></main><footer>Footer</footer></body></html>"
    )
    cleaned = clean_html(raw_html)
    assert "alert" not in cleaned
    assert "body{color:red}" not in cleaned
    assert "Lumina Deep Research" in cleaned
    assert "Otonom araştırma motoru" in cleaned

    assert is_pdf_candidate("https://example.com/report.pdf") is True
    assert is_pdf_candidate("https://example.com/report.PDF?token=123") is True
    assert is_pdf_candidate("https://example.com/report", content_type="application/pdf") is True
    assert is_pdf_candidate("https://example.com/article.html") is False


def test_plan_research_queries():
    mgr = DeepResearchManager.get_instance()
    queries = mgr.plan_research_queries("Kuantum hesaplama algoritmaları ve qiskit")
    assert len(queries) == 5
    assert any("pdf" in q for q in queries)
    assert any("dergipark" in q or "makale" in q for q in queries)
    assert any("tartışmalar" in q for q in queries)

    # Verify fsa.md prompt compliance
    dossier_prompt = mgr.get_executive_dossier_prompt("Kuantum", "Örnek bağlam")
    assert "Bilgi Sentezleyici Asistan" in dossier_prompt
    assert "ANLIK ARAŞTIRMA ÖZETİ" in dossier_prompt

    report_prompt = mgr.get_comprehensive_report_prompt("Kuantum", "Örnek bağlam", "Özet")
    assert "Bilgi Sentezleyici Asistan" in report_prompt
    assert "Kapsamlı Araştırma ve Sentez Raporu" in report_prompt


def test_extract_core_topic():
    from llm_manager.core.deep_research import extract_core_topic
    assert extract_core_topic("ömer hayyam hakkında detaylı bir araştırma yapar mısın") == "ömer hayyam"
    assert extract_core_topic("Albert Einstein kimdir") == "Albert Einstein"
    assert extract_core_topic("Kuantum dolanıklığı nedir") == "Kuantum dolanıklığı"
    assert extract_core_topic("Yapay Zeka") == "Yapay Zeka"


def test_is_valid_research_content():
    from llm_manager.core.deep_research import is_valid_research_content
    # Valid content mentioning topic
    valid_text = "Ömer Hayyam (18 Mayıs 1048 - 4 Aralık 1131), İranlı şair, filozof, matematikçi ve gökbilimcidir."
    assert is_valid_research_content(valid_text, topic="ömer hayyam") is True

    # Too short (< 50 chars)
    assert is_valid_research_content("Kısa metin", topic="ömer hayyam") is False

    # Cloudflare challenge
    cf_text = "Just a moment... Please wait while we verify your browser before accessing the site."
    assert is_valid_research_content(cf_text, topic="ömer hayyam") is False

    # WhatsApp error
    wa_text = "Error Sorry, something went wrong. Looking for WhatsApp Web? Please download the official application."
    assert is_valid_research_content(wa_text, topic="ömer hayyam") is False

    # Completely irrelevant content (does not contain topic keywords)
    irrelevant_text = "State of Louisiana vs Walter Sullivan. In the Court of Appeal of Louisiana Fourth Circuit. Affirmed."
    assert is_valid_research_content(irrelevant_text, topic="ömer hayyam") is False


@pytest.mark.asyncio
async def test_fetch_wikipedia_knowledge():
    from llm_manager.core.deep_research import fetch_wikipedia_knowledge
    mock_client = AsyncMock()
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "title": "Ömer Hayyam",
        "extract": "Ömer Hayyam, İranlı şair, matematikçi ve gökbilimci. Rubaileriyle dünya çapında ün kazanmıştır.",
        "description": "Fars şair ve bilgin",
        "content_urls": {"desktop": {"page": "https://tr.wikipedia.org/wiki/%C3%96mer_Hayyam"}}
    }
    mock_client.get.return_value = mock_resp

    wiki_res = await fetch_wikipedia_knowledge("ömer hayyam", mock_client)
    assert wiki_res is not None
    assert "Ömer Hayyam" in wiki_res["title"]
    assert "Rubaileriyle" in wiki_res["content"]
    assert wiki_res["type"] == "web"


@pytest.mark.asyncio
async def test_fetch_target_mock_pdf():
    # Generate in-memory 2-page PDF
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    writer.add_blank_page(width=100, height=100)
    pdf_buf = io.BytesIO()
    writer.write(pdf_buf)
    pdf_bytes = pdf_buf.getvalue()

    mgr = DeepResearchManager.get_instance()
    mock_client = AsyncMock()
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"content-type": "application/pdf"}
    mock_resp.content = pdf_bytes
    mock_client.get.return_value = mock_resp

    target = {
        "title": "Quantum Computing Whitepaper",
        "url": "https://arxiv.org/pdf/1234.5678.pdf",
        "snippet": "Initial abstract snippet",
    }

    result = await mgr.fetch_target(mock_client, target)
    assert result["type"] == "pdf"
    assert result["pages"] == 2
    assert result["title"] == "Quantum Computing Whitepaper"


@pytest.mark.asyncio
async def test_run_humanizer_pipeline():
    mgr = DeepResearchManager.get_instance()
    mock_router = MagicMock()
    mock_router.generate.side_effect = [
        "1. Geçiş İnsanlaştırılmış Metin: Kuantum araştırmaları hız kesmeden ilerliyor.",
        "Nihai Anti-AI Düzeltilmiş Metin: Kuantum dünyasındaki gelişmeler gerçekten şaşırtıcı bir boyuta ulaştı.",
    ]

    status_msgs = []
    async def status_cb(msg: str):
        status_msgs.append(msg)

    res = await mgr.run_humanizer_pipeline(
        text_to_humanize="Sonuç olarak kuantum modelleri önemlidir.",
        router=mock_router,
        model_name="gemini/gemini-3.8-flash",
        status_callback=status_cb,
    )
    assert "Nihai Anti-AI Düzeltilmiş Metin" in res
    assert len(status_msgs) == 2


def test_expand_research_endpoint():
    client = TestClient(app)
    with patch("app.router.generate", side_effect=[
        "Kapsamlı Derin Araştırma Raporu Taslağı: Metodoloji ve Bulgular...",
        "İnsanlaştırılmış Rapor 1: Akıcı ve Doğal...",
        "İnsanlaştırılmış Rapor 2: %0 AI tespitli nihai sonuç.",
    ]):
        response = client.post("/api/research/expand", json={
            "topic": "Yapay Zeka Ajanları",
            "dossier_summary": "Özet: Çoklu ajan sistemleri popülerleşiyor.",
            "model_name": "gemini/gemini-3.8-flash",
            "humanize": True,
            "context": "Context bilgileri..."
        })
        assert response.status_code == 200
        data = response.json()
        assert data["topic"] == "Yapay Zeka Ajanları"
        assert data["is_humanized"] is True
        assert len(data["expanded_report"]) > 0


def test_chat_endpoint_deep_research_metadata():
    client = TestClient(app)
    with patch.object(DeepResearchManager, "search_all_angles", new_callable=AsyncMock) as mock_search, \
         patch.object(DeepResearchManager, "crawl_and_extract", new_callable=AsyncMock) as mock_crawl, \
         patch("app.router.generate", return_value="# 📋 [ARAŞTIRMA YÖNETİCİ ÖZET DOSYASI]\n\nBulgular..."):

        mock_search.return_value = [
            {"title": "AI Paper", "url": "https://example.com/ai.pdf", "snippet": "Snippet 1"}
        ]
        mock_crawl.return_value = {
            "web": [{"title": "Web Overview", "url": "https://example.com/info", "content": "Web data"}],
            "pdf": [{"title": "AI Paper", "url": "https://example.com/ai.pdf", "pages": 5, "content": "PDF extracted text", "snippet": "PDF snippet"}],
        }

        response = client.post("/api/chat", json={
            "model_name": "gemini/gemini-3.8-flash",
            "messages": [{"role": "user", "content": "Yapay zeka modellerini araştır"}],
            "deep_research": True,
            "stream": False,
        })
        assert response.status_code == 200
        data = response.json()
        assert "metadata" in data
        assert "research_dossier" in data["metadata"]
        dossier = data["metadata"]["research_dossier"]
        assert len(dossier["pdfSources"]) == 1
        assert dossier["pdfSources"][0]["pages"] == 5


def test_chat_stream_deep_research():
    client = TestClient(app)
    with patch.object(DeepResearchManager, "search_all_angles", new_callable=AsyncMock) as mock_search, \
         patch.object(DeepResearchManager, "crawl_and_extract", new_callable=AsyncMock) as mock_crawl, \
         patch("app.router.get_engine") as mock_get_engine:

        mock_search.return_value = []
        mock_crawl.return_value = {"web": [], "pdf": []}

        mock_engine = MagicMock()
        mock_engine.generate.return_value = "# 📋 Yönetici Özeti tamamlandı."
        delattr(mock_engine, "stream_generate")
        mock_get_engine.return_value = mock_engine

        response = client.post("/api/chat/stream", json={
            "model_name": "gemini/gemini-3.8-flash",
            "messages": [{"role": "user", "content": "Derin araştırma yap"}],
            "deep_research": True,
            "stream": True,
        })
        assert response.status_code == 200
        assert "done" in response.text
        assert "research_dossier" in response.text
