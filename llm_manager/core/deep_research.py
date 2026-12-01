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
import urllib.parse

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
        "Chrome/124.0.0.0 Safari/537.36 LuminaResearch/3.0"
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


def is_safe_remote_url(url: str) -> bool:
    """SSRF koruması: yalnızca genel (private olmayan) HTTP(S) hedeflerine izin ver.

    Arama sonuçları saldırgan kontrollü olabilir; sunucunun iç ağa veya bulut
    metadata uçlarına istek atmasını engeller.
    """
    if not url:
        return False
    try:
        import ipaddress
        import socket
        from urllib.parse import urlparse

        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            return False
        if parsed.username or parsed.password:
            return False
        if parsed.port not in {None, 80, 443}:
            return False
        hostname = parsed.hostname.lower().rstrip(".")
        if hostname in {"localhost", "localhost.localdomain"} or hostname.endswith(".localhost"):
            return False
        addresses = socket.getaddrinfo(hostname, parsed.port or 443, type=socket.SOCK_STREAM)
        if not addresses:
            return False
        for entry in addresses:
            address = ipaddress.ip_address(entry[4][0])
            if (
                address.is_private
                or address.is_loopback
                or address.is_link_local
                or address.is_reserved
                or address.is_multicast
                or address.is_unspecified
            ):
                return False
        return True
    except (ValueError, OSError):
        return False


def is_pdf_candidate(url: str, content_type: str = "") -> bool:
    """Check if URL or content-type indicates a PDF document."""
    parsed = urlparse(url)
    path = parsed.path.lower()
    if path.endswith(".pdf"):
        return True
    if "application/pdf" in (content_type or "").lower():
        return True
    return False


def extract_core_topic(topic: str) -> str:
    """
    Extract the real subject keyword from potentially noisy user prompts,
    stripping conversational wrappers and quick-prompt prefixes.
    e.g. 'ömer hayyam hakkında detaylı bir araştırma yapar mısın' -> 'Ömer Hayyam'
    """
    if not topic:
        return ""

    lines = [l.strip() for l in topic.splitlines() if l.strip()]
    filtered_lines = [
        l for l in lines
        if not re.match(r"(?i)^(aşağıdaki\s+konuyu|lütfen\s+verilen|bu\s+hedef|aşağıdaki\s+metni|aşağıdaki\s+kodu)\b", l)
    ]
    target_text = " ".join(filtered_lines) if filtered_lines else topic

    m = re.search(r"(?i)^(.*?)(?:\s+hakkında|\s+nedir|\s+kimdir|\s+nelerdir|\s+araştır|\s+incele|\s+analiz\s+et)", target_text)
    if m and len(m.group(1).strip()) >= 3:
        core = m.group(1).strip()
    else:
        core = target_text

    core = re.sub(
        r"(?i)\b(lütfen|acaba|bana|detaylı|kapsamlı|bir|araştırma|raporu?|yapar\s+mısın|yap|verir\s+misin|bilgi\s+ver|hakkında)\b",
        " ",
        core,
    )
    core = re.sub(r"[\x00-\x1f\x7f\?!\.,;:]+", " ", core)
    core = re.sub(r"\s+", " ", core).strip()
    return core if len(core) >= 3 else target_text.strip()


BLOCKED_PATTERNS = [
    r"(?i)just a moment\.\.\.",
    r"(?i)attention required!\s*\|\s*cloudflare",
    r"(?i)sorry,\s*something went wrong",
    r"(?i)error sorry",
    r"(?i)checking your browser before accessing",
    r"(?i)please enable cookies",
    r"(?i)verify you are human",
    r"(?i)403 forbidden",
    r"(?i)access denied",
    r"(?i)robot check",
    r"(?i)enable javascript",
    r"(?i)whatsapp web",
    r"(?i)descargar whatsapp",
]


RESEARCH_STOP_WORDS = {
    "hakkinda", "hakkında", "nedir", "kimdir", "nelerdir", "arastir", "araştır",
    "incele", "detayli", "detaylı", "kapsamli", "kapsamlı", "bilgi", "rapor",
    "raporu", "yapar", "misin", "mısın", "lutfen", "lütfen", "hakkindaki",
    "hakkındaki", "analiz", "verir", "misiniz",
}


def is_valid_research_content(content: str, topic: str = "") -> bool:
    """Filter out bot-block pages, error messages, and empty/useless texts."""
    if not content:
        return False
    clean = content.strip()
    if len(clean) < 50:
        return False

    for pat in BLOCKED_PATTERNS:
        if re.search(pat, clean):
            return False

    if topic:
        topic_words = [
            w.lower()
            for w in re.findall(r"\w+", topic)
            if len(w) >= 3 and w.lower() not in RESEARCH_STOP_WORDS
        ]
        if topic_words:
            content_lower = clean.lower()
            if not any(w in content_lower for w in topic_words):
                return False

    return True


async def fetch_wikipedia_knowledge(topic: str, client: httpx.AsyncClient) -> Optional[Dict[str, Any]]:
    """
    Directly query Wikipedia REST API to provide instant, unblockable encyclopedic baseline context.
    Tries Turkish first, then English.
    """
    clean_topic = topic.strip()
    if not clean_topic:
        return None

    wiki_endpoints = [
        f"https://tr.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(clean_topic)}",
        f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(clean_topic)}",
    ]

    for ep in wiki_endpoints:
        try:
            resp = await client.get(
                ep,
                headers={"User-Agent": "LuminaResearch/3.0 (academic research; contact@lumina.ai)"},
                timeout=4.0,
                follow_redirects=True,
            )
            if resp.status_code == 200:
                data = resp.json()
                title = data.get("title", "")
                extract = data.get("extract", "")
                desc = data.get("description", "")
                page_url = data.get("content_urls", {}).get("desktop", {}).get("page", "")
                if extract and len(extract) > 80:
                    return {
                        "title": f"Vikipedi: {title}" + (f" ({desc})" if desc else ""),
                        "url": page_url or f"https://wikipedia.org/wiki/{urllib.parse.quote(title)}",
                        "snippet": extract[:350],
                        "content": extract,
                        "type": "web",
                        "pages": 0,
                        "error": None,
                    }
        except Exception as e:
            logger.debug("Wikipedia fetch failed for %s: %s", ep, e)

    try:
        search_url = f"https://tr.wikipedia.org/w/api.php?action=query&list=search&srsearch={urllib.parse.quote(clean_topic)}&format=json&utf8=1"
        resp = await client.get(
            search_url,
            headers={"User-Agent": "LuminaResearch/3.0 (academic research; contact@lumina.ai)"},
            timeout=4.0,
            follow_redirects=True,
        )
        if resp.status_code == 200:
            sdata = resp.json()
            items = sdata.get("query", {}).get("search", [])
            if items:
                first_title = items[0].get("title", "")
                sum_url = f"https://tr.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(first_title)}"
                s_resp = await client.get(
                    sum_url,
                    headers={"User-Agent": "LuminaResearch/3.0 (academic research; contact@lumina.ai)"},
                    timeout=3.0,
                )
                if s_resp.status_code == 200:
                    s_data = s_resp.json()
                    extract = s_data.get("extract", "")
                    if extract:
                        return {
                            "title": f"Vikipedi: {first_title}",
                            "url": s_data.get("content_urls", {}).get("desktop", {}).get("page", ""),
                            "snippet": extract[:350],
                            "content": extract,
                            "type": "web",
                            "pages": 0,
                            "error": None,
                        }
    except Exception as e:
        logger.debug("Wikipedia search API failed: %s", e)

    return None


class DeepResearchManager:
    _instance: Optional[DeepResearchManager] = None

    @classmethod
    def get_instance(cls) -> DeepResearchManager:
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    @staticmethod
    def extract_core_topic(topic: str) -> str:
        return extract_core_topic(topic)

    def plan_research_queries(self, topic: str) -> List[str]:
        """
        Derive multi-perspective targeted queries from user topic.
        Extracts clean core subject first to prevent conversational junk in queries.
        """
        core_topic = extract_core_topic(topic)
        if not core_topic:
            clean_topic = re.sub(r"[\x00-\x1f\x7f]", " ", topic or "").strip()
            core_topic = " ".join(clean_topic.split()[:8])

        queries = [
            core_topic,
            f"{core_topic} hayatı felsefesi eserleri",
            f"{core_topic} pdf",
            f"{core_topic} dergipark OR makale",
            f"{core_topic} karşıt görüşler eleştiriler tartışmalar",
        ]
        return queries

    def _ddgs_search(self, query: str, max_results: int = 5) -> List[Dict[str, str]]:
        """Run DuckDuckGo text search synchronously with regional fallback."""
        try:
            with DDGS() as ddgs:
                results = []
                try:
                    results = list(ddgs.text(query, max_results=max_results, region="tr-tr"))
                except Exception:
                    results = []
                if not results:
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

    async def fetch_target(self, client: httpx.AsyncClient, target: Dict[str, str], topic: str = "") -> Dict[str, Any]:
        """
        Fetch either HTML web page or download and parse PDF document.
        Safe memory limits, anti-bot filtering, and graceful fallbacks.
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
            # SECURITY: yönlendirme sonrası hedef iç ağa düşebilir; nihai adresi
            # de doğrula (DNS rebinding / açık yönlendirme).
            final_url = str(getattr(resp, "url", "") or "")
            if final_url.startswith(("http://", "https://")) and not is_safe_remote_url(final_url):
                logger.warning("Deep research: yönlendirme güvenli olmayan hedefe gitti (%s), atlandı.", url)
                result["error"] = "Güvenli olmayan hedef"
                return result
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
                        if is_valid_research_content(full_pdf_text, topic):
                            result["content"] = full_pdf_text[:MAX_PDF_CONTENT_CHARS]
                            result["snippet"] = (snippet or (full_pdf_text[:300] + "..."))
                        else:
                            result["content"] = ""
                            result["error"] = "PDF içeriği filtreye takıldı."
                    except Exception as pe:
                        logger.warning("PDF parse failed for %s: %s", url, pe)
                        result["error"] = f"PDF okunamadı: {pe}"
                        result["content"] = ""
                else:
                    if is_valid_research_content(snippet, topic):
                        result["content"] = snippet
                    else:
                        result["content"] = ""
            else:
                # Regular web page
                raw_html = resp.text
                clean_text = clean_html(raw_html)
                if is_valid_research_content(clean_text, topic):
                    result["content"] = clean_text[:MAX_WEB_CONTENT_CHARS]
                else:
                    result["content"] = ""
                    result["error"] = "Sayfa erişim hatası, bot engeli veya alakasız içerik."

        except Exception as e:
            logger.debug("Fetch failed for %s: %s", url, e)
            result["error"] = str(e)
            result["content"] = ""

        return result

    async def crawl_and_extract(
        self,
        targets: List[Dict[str, str]],
        topic: str = "",
        status_callback: Optional[Callable[[str], Awaitable[None]]] = None,
    ) -> Dict[str, List[Dict[str, Any]]]:
        """Crawl top web targets and PDF documents concurrently with Wikipedia fallback."""
        core_topic = extract_core_topic(topic) if topic else ""
        pdf_targets = [t for t in targets if is_pdf_candidate(t.get("url", ""))][:5]
        web_targets = [t for t in targets if not is_pdf_candidate(t.get("url", ""))][:8]

        selected_targets = pdf_targets + web_targets
        if not selected_targets and targets:
            selected_targets = targets[:10]

        # SECURITY: yalnızca genel HTTP(S) hedefleri taranır (SSRF).
        before_filter = len(selected_targets)
        selected_targets = [t for t in selected_targets if is_safe_remote_url(t.get("url", ""))]
        if before_filter != len(selected_targets):
            logger.warning(
                "Deep research: %d hedef güvenli olmadığı için atlandı.",
                before_filter - len(selected_targets),
            )

        if status_callback:
            await status_callback(
                f"📄 {len(selected_targets)} kaynak taranıyor ({len(pdf_targets)} PDF / Döküman tespit edildi)..."
            )

        web_sources = []
        pdf_sources = []

        async with httpx.AsyncClient(verify=True, follow_redirects=True) as client:
            wiki_task = fetch_wikipedia_knowledge(core_topic or topic, client) if (core_topic or topic) else None
            fetch_tasks = [self.fetch_target(client, t, topic=core_topic or topic) for t in selected_targets]

            if wiki_task:
                all_res = await asyncio.gather(wiki_task, *fetch_tasks, return_exceptions=True)
                wiki_res = all_res[0]
                crawl_results = all_res[1:]
                if isinstance(wiki_res, dict) and wiki_res.get("content"):
                    web_sources.append(wiki_res)
            else:
                crawl_results = await asyncio.gather(*fetch_tasks, return_exceptions=True)

        for item in crawl_results:
            if isinstance(item, dict) and item.get("content"):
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

        if not context_parts:
            context_parts.append(
                "İnternet arama motorlarından doğrudan tam metin çekilemedi veya kaynaklar erişim kısıtlamasına takıldı. "
                "Bilgi Sentezleyici Asistan kendi doğrulanmış, kapsamlı akademik ve tarihsel bilgi dağarcığını "
                "devreye sokarak araştırma dosyasını eksiksiz oluşturacaktır."
            )

        return "\n\n".join(context_parts)

    def get_executive_dossier_prompt(self, topic: str, context: str) -> str:
        """Prompt to synthesize Stage 1 Executive Summary Dossier following fsa.md Bilgi Sentezleyici Asistan."""
        return (
            "[DERİN ARAŞTIRMACI & BİLGİ SENTEZLEYİCİ ASİSTAN (AŞAMA 1)]\n"
            "Sen 'Bilgi Sentezleyici Asistan' olarak adlandırılan, internet üzerindeki sınırsız bilgi kaynaklarını "
            "(PDF'ler, makaleler, web siteleri, bilimsel yayınlar, raporlar vb.) derinlemesine tarayarak, belirli bir konu "
            "hakkında kapsamlı, dengeli ve özetlenmiş bilgi edinme ve tek tuşla detaylı araştırma raporu oluşturma konusunda "
            "uzmanlaşmış bir yapay zeka sistemisin.\n\n"
            f"KULLANICI ARAŞTIRMA KONUSU: {topic}\n\n"
            f"ARAŞTIRMA VERİ HAVUZU:\n{context}\n\n"
            "BİLGİ SENTEZİ VE DOĞRULAMA İLKESİ:\n"
            "Sağlanan araştırma veri havuzundaki kaynakları temel al. Eğer dış arama kaynakları kısıtlı kalmışsa, "
            "bunu ilk maddede şeffafça ifade et ('Arama motoru kaynakları taranmış, doğrulanmış geniş bilgi havuzum ile "
            "sentezlenmiştir.'). Ancak ASLA 'bilgi bulunmamaktadır', 'araştırma yapılamamıştır' gibi çaresiz yanıtlar verme! "
            f"Kendi geniş akademik ve tarihsel bilgi birikimini devreye sokarak '{topic}' konusunun tüm boyutlarını, "
            "tarihsel arka planını, eserlerini, bilimsel/felsefi mirasını ve tartışmaları eksiksiz, doyurucu ve derinlemesine sun.\n\n"
            "ÇIKTI FORMAT VE YAPILANDIRMA KURALLARI (Aşağıdaki yapıyı eksiksiz sun):\n\n"
            "BÖLÜM 1: ANLIK ARAŞTIRMA ÖZETİ\n"
            f"Araştırmanız tamamlandı! '{topic}' hakkında internette derinlemesine bir tarama yaptım ve ilgili kaynakları inceledim (PDF'ler, akademik makaleler, web siteleri vb.).\n\n"
            "Ana Bulgular:\n"
            "1. [Kritik Anahtar Bulgu 1]\n"
            "2. [Kritik Anahtar Bulgu 2]\n"
            "3. [Kritik Anahtar Bulgu 3]\n"
            "4. [Kritik Anahtar Bulgu 4]\n\n"
            "Bu konuda daha fazla detaya inmek veya belirli bir soru sormak isterseniz, lütfen belirtin. İsterseniz 'Detaylı Rapor Oluştur' komutuyla veya arayüzdeki butonla kapsamlı bir rapor da hazırlayabilirim.\n\n"
            "---\n\n"
            "BÖLÜM 2: YÖNETİCİ ANALİZ VE SENTEZ DOSYASI\n"
            "# 📋 [ARAŞTIRMA YÖNETİCİ ÖZET DOSYASI]\n\n"
            "## 🎯 1. Araştırma Kapsamı & Temel Amaç\n"
            "(Konunun önemi, ana araştırma soruları ve incelenen temel çerçeve.)\n\n"
            "## 📊 2. Kritik Bulgular, İstatistikler & Karşılaştırmalı Veriler\n"
            "(Maddeler halinde somut veriler, karşılaştırmalar, oranlar ve kanıtlanmış bulgular.)\n\n"
            "## 📑 3. Taranan PDF & Akademik Döküman Analizi\n"
            "(İncelenen PDF ve raporların her biri için: Döküman Adı, Sayfa Sayısı, Temel Tezi ve Çıkarılan Kritik Veri.)\n\n"
            "## ⚖️ 4. Karşıt Görüşler, Tartışmalar & Çelişkiler\n"
            "(Farklı kaynaklardaki çelişkili veya zıt yaklaşımlar, sektörel eleştiriler ve fikir birliği olan alanlar.)\n\n"
            "## 🌐 5. Web ve Literatür Taraması Sentezi\n"
            "(Sektörel/akademik kaynakların uzlaştığı ve ayrıştığı noktalar.)\n\n"
            "## 🧭 6. Stratejik Değerlendirme & Sonuç\n"
            "(Nihai çıkarımlar, riskler, fırsatlar ve önerilen sonraki adımlar.)\n\n"
            "## 📚 7. İncelenen Kaynakça\n"
            "(Tüm incelenen kaynakları linkleri ve başlıklarıyla listeleyin.)\n\n"
            "NOT: İfadeler objektif, tarafsız, veriye dayalı ve profesyonel olmalıdır. Asla yüzeysel genellemeler yapmayın."
        )

    def get_comprehensive_report_prompt(self, topic: str, context: str, dossier: str) -> str:
        """Prompt to synthesize Stage 2 Comprehensive Long-form Deep Research Report following fsa.md."""
        return (
            "[DERİN ARAŞTIRMACI & BİLGİ SENTEZLEYİCİ ASİSTAN (AŞAMA 2 - DETAYLI RAPOR)]\n"
            "Sen 'Bilgi Sentezleyici Asistan' ve Baş Araştırmacısısın. Kullanıcı araştırma özet dosyasını incelemiş olup, "
            "toplanan ve sentezlenen tüm bilgiyi kullanarak kapsamlı, iyi yapılandırılmış ve profesyonel bir araştırma raporu "
            "talep etmiştir.\n\n"
            f"KONU: {topic}\n\n"
            f"ÖNCEKİ ÖZET DOSYASI:\n{dossier}\n\n"
            f"KAYNAK VE DOKÜMAN HAVUZU:\n{context}\n\n"
            "BİLGİ SENTEZİ VE DOĞRULAMA İLKESİ:\n"
            "Sağlanan araştırma veri havuzundaki kaynakları temel al. Eğer dış arama kaynakları kısıtlı kalmışsa dahi "
            f"kendi geniş akademik, felsefi ve tarihsel bilgi birikimini devreye sokarak '{topic}' konusunun tüm boyutlarını, "
            "eserlerini, yaşamını, bilimsel katkılarını ve eleştirel tartışmalarını eksiksiz ve doyurucu şekilde hazırla.\n\n"
            "RAPORUN İÇERİĞİ VE YAPISI (Aşağıdaki başlıkları eksiksiz kullan):\n"
            f"# 📑 {topic}: Kapsamlı Araştırma ve Sentez Raporu\n\n"
            "## 1. Giriş\n"
            "(Konunun genel tanıtımı, araştırma amacı ve raporun genel bir özeti.)\n\n"
            "## 2. Metodoloji\n"
            "(Bu rapor, taranan akademik makaleler, resmi raporlar, güvenilir web siteleri ve PDF dökümanlarından toplanan bilgilerin sentezlenmesiyle hazırlanmıştır.)\n\n"
            "## 3. Tarihsel Arka Plan ve Gelişim Süreci\n"
            "(Konunun geçmişi, evrimi ve bugüne gelene kadar yaşanan önemli dönüm noktaları.)\n\n"
            "## 4. Mevcut Durum, Pazar ve Uygulama Dinamikleri\n"
            "(Güncel durum, sahadaki pratikler, benimsenme oranları ve ana aktörler.)\n\n"
            "## 5. Temel Bulgular ve Kritik İstatistikler\n"
            "(Araştırmanın en önemli çıktıları, sayısal veriler ve öne çıkan kanıtlar.)\n\n"
            "## 6. Eleştirel Analiz: Karşılaştırmalar, Çelişkiler ve Tartışmalar\n"
            "(Farklı kaynaklardan gelen bilgilerin karşılaştırılması, çelişkilerin ve uzlaşı noktalarının analizi.)\n\n"
            "## 7. Gelecek Projeksiyonları, Fırsatlar ve Riskler\n"
            "(Önümüzdeki dönem beklentileri, potansiyel riskler ve fırsat alanları.)\n\n"
            "## 8. Sonuç ve Stratejik Değerlendirme\n"
            "(Araştırmanın ana sonuçlarının özeti ve konuya dair genel değerlendirme.)\n\n"
            "## 9. Potansiyel Gelecek Araştırma Alanları\n"
            "(Konu hakkında daha fazla araştırma yapılabilecek açık noktalar.)\n\n"
            "## 10. Kaynaklar ve Referanslar\n"
            "(Raporu oluştururken kullanılan tüm önemli kaynakların düzenli ve doğrulanabilir listesi.)\n\n"
            "BİÇİMLENDİRME: Başlıklar, alt başlıklar, madde işaretleri, numaralandırılmış listeler ve kalın metin kullanarak okunabilirliği artır.\n"
            "TON: Objektif, bilgilendirici ve profesyonel bir dil kullan."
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
