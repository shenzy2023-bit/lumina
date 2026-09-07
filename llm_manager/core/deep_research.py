"""
Lumina Autonomous Deep Research Engine (Derin Araştırmacı).
Provides end-to-end research orchestration: multi-angle query generation,
concurrent web crawling, PDF & document downloading and parsing via PyPDF2,
Stage 1 Executive Summary Dossier synthesis, and Stage 2 Humanizer-powered
comprehensive research paper generation.
"""

from __future__ import annotations

import asyncio
import html
import io
import logging
import re
from typing import Any, Awaitable, Callable, Dict, List, Optional
from urllib.parse import urlparse

import httpx
from duckduckgo_search import DDGS

try:
    from PyPDF2 import PdfReader
except ImportError:
    PdfReader = None

logger = logging.getLogger(__name__)

# Limits for safety and performance
MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_PDF_PAGES = 15
MAX_WEB_CONTENT_CHARS = 4000
MAX_PDF_CONTENT_CHARS = 8000
HTTP_TIMEOUT_SECONDS = 8.0

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36 LuminaResearch/2.0"
    )
}


def clean_html(raw_html: str) -> str:
    """Strip scripts, styles, navigation, and tags to extract clean text."""
    if not raw_html:
        return ""
    text = re.sub(r"<(script|style|nav|header|footer|aside|noscript)[^>]*>.*?</\1>", " ", raw_html, flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def is_pdf_candidate(url: str, content_type: str = "") -> bool:
    """Check if URL or content-type indicates a PDF document."""
    parsed = urlparse(url)
    path = parsed.path.lower()
    if path.endswith(".pdf"):
        return True
    if "application/pdf" in (content_type or "").lower():
        return True
    return False


class DeepResearchManager:
    _instance: Optional[DeepResearchManager] = None

    @classmethod
    def get_instance(cls) -> DeepResearchManager:
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def plan_research_queries(self, topic: str) -> List[str]:
        """
        Derive multi-perspective targeted queries from user topic:
        1. General web and literature query
        2. Direct PDF and whitepaper query (filetype:pdf)
        3. Statistical and analytical query
        """
        clean_topic = re.sub(r"[\x00-\x1f\x7f]", " ", topic or "").strip()
        core_topic = " ".join(clean_topic.split()[:12])

        queries = [
            core_topic,
            f"{core_topic} filetype:pdf",
            f"{core_topic} araştırma raporu veriler analiz",
        ]
        return queries

    def _ddgs_search(self, query: str, max_results: int = 4) -> List[Dict[str, str]]:
        """Run DuckDuckGo text search synchronously."""
        try:
            with DDGS() as ddgs:
                results = list(ddgs.text(query, max_results=max_results))
                return [
                    {
                        "title": r.get("title", ""),
                        "url": r.get("href", ""),
                        "snippet": r.get("body", ""),
                    }
                    for r in results
                    if r.get("href")
                ]
        except Exception as e:
            logger.warning("DDGS search error for query '%s': %s", query, e)
            return []

    async def search_all_angles(self, queries: List[str]) -> List[Dict[str, str]]:
        """Run multiple search queries in parallel and deduplicate URLs."""
        loop = asyncio.get_running_loop()
        tasks = [
            loop.run_in_executor(None, lambda q=q: self._ddgs_search(q, max_results=4))
            for q in queries
        ]
        results_lists = await asyncio.gather(*tasks, return_exceptions=True)

        seen_urls = set()
        deduped: List[Dict[str, str]] = []

        for res in results_lists:
            if isinstance(res, list):
                for item in res:
                    url = item.get("url", "")
                    if url and url not in seen_urls:
                        seen_urls.add(url)
                        deduped.append(item)

        return deduped

    async def fetch_target(self, client: httpx.AsyncClient, target: Dict[str, str]) -> Dict[str, Any]:
        """
        Fetch either HTML web page or download and parse PDF document.
        Safe memory limits and graceful fallbacks.
        """
        url = target.get("url", "")
        title = target.get("title", "")
        snippet = target.get("snippet", "")

        result: Dict[str, Any] = {
            "title": title,
            "url": url,
            "snippet": snippet,
            "type": "web",
            "content": "",
            "pages": 0,
            "error": None,
        }

        if not url or not (url.startswith("http://") or url.startswith("https://")):
            return result

        try:
            resp = await client.get(url, headers=HEADERS, timeout=HTTP_TIMEOUT_SECONDS, follow_redirects=True)
            content_type = resp.headers.get("content-type", "")

            if is_pdf_candidate(url, content_type):
                result["type"] = "pdf"
                content_bytes = resp.content
                if len(content_bytes) > MAX_PDF_SIZE_BYTES:
                    content_bytes = content_bytes[:MAX_PDF_SIZE_BYTES]

                if PdfReader is not None:
                    try:
                        reader = PdfReader(io.BytesIO(content_bytes))
                        total_pages = len(reader.pages)
                        result["pages"] = total_pages
                        extracted_pages = []
                        for idx, page in enumerate(reader.pages[:MAX_PDF_PAGES]):
                            text = page.extract_text() or ""
                            if text.strip():
                                extracted_pages.append(f"[Sayfa {idx+1}]\n{text.strip()}")

                        full_pdf_text = "\n\n".join(extracted_pages)
                        result["content"] = full_pdf_text[:MAX_PDF_CONTENT_CHARS]
                        result["snippet"] = (snippet or (full_pdf_text[:300] + "..."))
                    except Exception as pe:
                        logger.warning("PDF parse failed for %s: %s", url, pe)
                        result["error"] = f"PDF okunamadı: {pe}"
                        result["content"] = snippet
                else:
                    result["content"] = snippet
            else:
                # Regular web page
                raw_html = resp.text
                clean_text = clean_html(raw_html)
                result["content"] = clean_text[:MAX_WEB_CONTENT_CHARS]

        except Exception as e:
            logger.debug("Fetch failed for %s: %s", url, e)
            result["error"] = str(e)
            result["content"] = snippet

        return result

    async def crawl_and_extract(
        self,
        targets: List[Dict[str, str]],
        status_callback: Optional[Callable[[str], Awaitable[None]]] = None,
    ) -> Dict[str, List[Dict[str, Any]]]:
        """Crawl top web targets and PDF documents concurrently."""
        pdf_targets = [t for t in targets if is_pdf_candidate(t.get("url", ""))][:3]
        web_targets = [t for t in targets if not is_pdf_candidate(t.get("url", ""))][:5]

        selected_targets = pdf_targets + web_targets
        if not selected_targets:
            selected_targets = targets[:6]

        if status_callback:
            await status_callback(
                f"📄 {len(selected_targets)} kaynak taranıyor ({len(pdf_targets)} PDF / Döküman tespit edildi)..."
            )

        async with httpx.AsyncClient(verify=False, follow_redirects=True) as client:
            fetch_tasks = [self.fetch_target(client, t) for t in selected_targets]
            fetched = await asyncio.gather(*fetch_tasks, return_exceptions=True)

        web_sources = []
        pdf_sources = []

        for item in fetched:
            if isinstance(item, dict):
                if item.get("type") == "pdf":
                    pdf_sources.append(item)
                else:
                    web_sources.append(item)

        return {
            "web": web_sources,
            "pdf": pdf_sources,
        }

    def build_research_context(self, web_sources: List[Dict[str, Any]], pdf_sources: List[Dict[str, Any]]) -> str:
        """Combine web and PDF extracted knowledge into structured context."""
        context_parts = []

        if pdf_sources:
            context_parts.append("### [TARANAN İNTERNET PDF VE DÖKÜMANLARI]")
            for idx, pdf in enumerate(pdf_sources, 1):
                title = pdf.get("title") or f"PDF Dokümanı {idx}"
                url = pdf.get("url", "")
                pages = pdf.get("pages", 0)
                content = pdf.get("content") or pdf.get("snippet", "")
                context_parts.append(
                    f"#### PDF {idx}: {title}\n"
                    f"- Kaynak Linki: {url}\n"
                    f"- Sayfa Sayısı: {pages if pages > 0 else 'Bilinmiyor'}\n"
                    f"- Dokümandan Çıkarılan Metin & Bulgular:\n{content[:2500]}\n"
                )

        if web_sources:
            context_parts.append("### [TARANAN WEB VE LİTERATÜR KAYNAKLARI]")
            for idx, web in enumerate(web_sources, 1):
                title = web.get("title") or f"Web Kaynağı {idx}"
                url = web.get("url", "")
                content = web.get("content") or web.get("snippet", "")
                context_parts.append(
                    f"#### Kaynak {idx}: {title} ({url})\n"
                    f"- İçerik Özeti:\n{content[:2000]}\n"
                )

        return "\n\n".join(context_parts)

    def get_executive_dossier_prompt(self, topic: str, context: str) -> str:
        """Prompt to synthesize Stage 1 Executive Summary Dossier."""
        return (
            "[LUMINA DERİN ARAŞTIRMACI - YÖNETİCİ ÖZET DOSYASI (AŞAMA 1)]\n"
            "Sen Lumina'nın Otonom Derin Araştırmacısısın (Autonomous Deep Research Engine). "
            "Aşağıda internetteki web sitelerinden ve doğrudan taranıp ayrıştırılan PDF dökümanlarından "
            "elde edilen veriler bulunmaktadır. Görevin, kullanıcıya yüksek akademik/profesyonel standartta, "
            "kapsamlı ve yapısal bir 'YÖNETİCİ ÖZET DOSYASI' (Executive Summary Dossier) sunmaktır.\n\n"
            f"KULLANICI ARAŞTIRMA KONUSU: {topic}\n\n"
            f"ARAŞTIRMA VERİ HAVUZU:\n{context}\n\n"
            "DOSYA YAPILANDIRMA VE FORMATI (Aşağıdaki başlıkları eksiksiz kullan):\n"
            "# 📋 [ARAŞTIRMA YÖNETİCİ ÖZET DOSYASI]\n\n"
            "## 🎯 1. Araştırma Kapsamı & Temel Amaç\n"
            "(Konunun önemi, ana araştırma soruları ve incelenen temel çerçeve.)\n\n"
            "## 📊 2. Kritik Bulgular, İstatistikler & Karşılaştırmalı Veriler\n"
            "(Maddeler halinde somut veriler, karşılaştırmalar, oranlar ve kanıtlanmış bulgular.)\n\n"
            "## 📑 3. Taranan PDF & Akademik Döküman Analizi\n"
            "(İncelenen PDF ve raporların her biri için: Döküman Adı, Sayfa Sayısı, Temel Tezi ve Çıkarılan Kritik Veri.)\n\n"
            "## 🌐 4. Web ve Literatür Taraması Sentezi\n"
            "(Sektörel/akademik kaynakların uzlaştığı ve ayrıştığı noktalar.)\n\n"
            "## 🧭 5. Stratejik Değerlendirme & Sonuç\n"
            "(Nihai çıkarımlar, riskler, fırsatlar ve önerilen sonraki adımlar.)\n\n"
            "## 📚 6. İncelenen Kaynakça\n"
            "(Tüm PDF ve web kaynaklarını linkleri ve başlıklarıyla listeleyin.)\n\n"
            "NOT: İfadeler net, veriye dayalı ve profesyonel olmalıdır. Asla yüzeysel genellemeler yapmayın."
        )

    def get_comprehensive_report_prompt(self, topic: str, context: str, dossier: str) -> str:
        """Prompt to synthesize Stage 2 Comprehensive Long-form Deep Research Report."""
        return (
            "[LUMINA DERİN ARAŞTIRMACI - KAPSAMLI DERİN ARAŞTIRMA RAPORU (AŞAMA 2)]\n"
            "Sen Lumina'nın Baş Araştırmacısısın. Kullanıcı araştırma özet dosyasını incelemiş olup, "
            "tüm detayları, metodolojiyi, vaka analizlerini ve teorik temelleri içeren "
            "kapsamlı, uzun soluklu bir 'DERİN ARAŞTIRMA RAPORU' talep etmiştir.\n\n"
            f"KONU: {topic}\n"
            f"ÖNCEKİ ÖZET DOSYASI:\n{dossier}\n\n"
            f"KAYNAK VE DOKÜMAN HAVUZU:\n{context}\n\n"
            "RAPOR STANDARTLARI:\n"
            "- Ayrıntılı bölümler: Yönetici Özeti, Giriş & Problem Tanımı, Literatür & PDF İncelemesi, "
            "Metodolojik Yaklaşım, Detaylı Bulgular & Karşılaştırmalı Analiz, Vaka İncelemeleri/Örnekler, "
            "Gelecek Projeksiyonları, Risk & Kısıtlar, Kapsamlı Sonuç ve Akademik Kaynakça.\n"
            "- Her bölümü derinlemesine, teknik ve akademik titizlikle açıkla."
        )

    async def run_humanizer_pipeline(
        self,
        text_to_humanize: str,
        router: Any,
        model_name: str,
        status_callback: Optional[Callable[[str], Awaitable[None]]] = None,
    ) -> str:
        """
        Transform text through Lumina's multi-pass Humanizer pipeline:
        Pass 1: Burstiness, Perplexity, natural human idioms, varied sentence lengths.
        Pass 2: Anti-AI critique pass to strip robotic cliches ('Sonuç olarak', 'Özetle', etc.).
        """
        if not text_to_humanize or not text_to_humanize.strip():
            return text_to_humanize

        if status_callback:
            await status_callback("✨ Humanizer devrede: Rapor doğal insan kalemiyle yeniden işleniyor (1. Geçiş - Cümle Ritim & Çeşitlilik)...")

        humanizer_prompt = (
            "[ROLE & TASK]\n"
            "Sen uzman bir editör ve metin insanlaştırma (humanizer) uzmanısın. Görevin, sana verilen "
            "araştırma raporunu anlamını, teknik terimlerini, verilerini ve akademik ciddiyetini KESİNLİKLE "
            "kaybetmeden, yapay zeka tespit araçlarının (%0 AI tespiti vereceği) tamamen organik, "
            "doğal bir insan araştırmacının kalemiyle yeniden yazmaktır.\n\n"
            "[TEMEL MEKANİK KURALLAR]\n"
            "1. BURSTINESS: Cümle uzunluklarını sert varyasyona uğrat. Çok kısa (1-4 kelimelik vurgulu) cümleler ile "
            "uzun, akıcı bileşik cümleleri doğal biçimde harmanla.\n"
            "2. PERPLEXITY: Standart robotik AI geçiş bağlaçlarını KESİNLİKLE KULLANMA.\n"
            "   YASAKLI: 'Sonuç olarak', 'Özetle', 'Bununla birlikte', 'Ayrıca', 'Şüphesiz', 'Önemli bir rol oynar', 'Göz önünde bulundurulduğunda'.\n"
            "   YERİNE: Doğal, akıcı, yer yer dinamik bağlaçlar ve insani geçişler kullan.\n"
            "3. İNSANİ PÜRÜZLER & AKICILIK: Şiirsel ya da aşırı ağdalı edebiyat yapma; gerçek bir uzmanın veya araştırmacının "
            "çalışma masasından çıkmış gibi açık, net ve dinamik bir Türkçe ile yaz.\n\n"
            "SADECE NİHAİ İNSANLAŞTIRILMIŞ RAPORU VER.\n\n"
            f"[DÖNÜŞTÜRÜLECEK METİN]\n{text_to_humanize}"
        )

        loop = asyncio.get_running_loop()
        first_pass = await loop.run_in_executor(
            None,
            lambda: router.generate(
                messages=[{"role": "user", "content": humanizer_prompt}],
                model_name=model_name,
                max_new_tokens=4096,
                temperature=0.82,
            ),
        )

        if status_callback:
            await status_callback("✨ Humanizer 2. Geçiş: Anti-AI filtresi uygulanıyor ve robotik kalıplar temizleniyor...")

        critique_prompt = (
            "Sen tavizsiz bir anti-AI baş editörüsün. Aşağıdaki araştırma metnini incele. "
            "Eğer içinde yapay zekanın yazdığını ele veren en ufak bir kalıp, şablon veya "
            "robotik geçiş varsa ('Sonuç olarak', 'Özetle', 'Bununla birlikte', 'Ele alındığında' vb.) "
            "bunları temizle ve metni akıcı, kusursuz bir insan diline uyarla. "
            "Metnin veri ve alıntı içeriğini koru.\n\n"
            "SADECE NİHAİ DÜZELTİLMİŞ METNİ VER.\n\n"
            f"[İNCELENECEK METİN]\n{first_pass}"
        )

        second_pass = await loop.run_in_executor(
            None,
            lambda: router.generate(
                messages=[{"role": "user", "content": critique_prompt}],
                model_name=model_name,
                max_new_tokens=4096,
                temperature=0.75,
            ),
        )

        return second_pass.strip() or first_pass.strip()
