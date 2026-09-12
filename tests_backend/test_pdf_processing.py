import io
import pytest
from starlette.testclient import TestClient
from PyPDF2 import PdfWriter
from app import app, _validate_attached_images, ChatRequest, Message


def _create_sample_pdf(num_pages: int = 2, text: str = "Lumina PDF Test Metni") -> bytes:
    writer = PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=300, height=300)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_analyze_pdf_endpoint_success():
    client = TestClient(app)
    pdf_bytes = _create_sample_pdf(num_pages=2)
    files = {"file": ("test_doc.pdf", pdf_bytes, "application/pdf")}
    response = client.post("/api/analyze/pdf", files=files)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["filename"] == "test_doc.pdf"
    assert data["pages"] == 2
    assert "text" in data
    assert data["status"] == "ok"


def test_analyze_pdf_corrupted_file():
    client = TestClient(app)
    files = {"file": ("broken.pdf", b"not a valid pdf data", "application/pdf")}
    response = client.post("/api/analyze/pdf", files=files)
    assert response.status_code in (400, 500)
    assert "detail" in response.json()


def test_analyze_pdf_rejects_non_pdf():
    client = TestClient(app)
    files = {"file": ("script.py", b"print('hello')", "text/x-python")}
    response = client.post("/api/analyze/pdf", files=files)
    assert response.status_code == 400


def test_validate_attached_images_20mb():
    # 6MB base64 image (used to fail under 5MB / 7,000,000 limit, should now pass)
    six_mb_img = "data:image/jpeg;base64," + ("A" * 8_000_000)
    req = ChatRequest(
        model_name="gemini/gemini-2.5-flash",
        messages=[Message(role="user", content="Resmi analiz et")],
        attached_images=[six_mb_img]
    )
    # Should not raise
    _validate_attached_images(req)

    # > 20MB Base64 (> 28,000,000 chars) should raise 413
    huge_img = "data:image/jpeg;base64," + ("A" * 29_000_000)
    req_huge = ChatRequest(
        model_name="gemini/gemini-2.5-flash",
        messages=[Message(role="user", content="Devasa resim")],
        attached_images=[huge_img]
    )
    with pytest.raises(Exception) as exc_info:
        _validate_attached_images(req_huge)
    assert "413" in str(exc_info.value) or "20MB" in str(exc_info.value)


def test_message_validation_allows_large_data_urls():
    # Data URLs (like base64 documents) should not be blocked by 100k limit
    large_data = "data:application/pdf;base64," + ("A" * 120_000)
    msg = Message(role="user", content=large_data)
    assert msg.content == large_data
