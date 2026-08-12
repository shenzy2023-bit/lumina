import os
os.environ["PYTHONIOENCODING"] = "utf-8"
os.environ["PYTHONUTF8"] = "1"
import logging
import json
import asyncio
import re
import base64
import io
import traceback
import ipaddress
from typing import List, Dict, Any, Optional, AsyncGenerator, Union

from fastapi import FastAPI, HTTPException, BackgroundTasks, Request, UploadFile, File, Form, Request
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator
from starlette.responses import Response

# Optional: slowapi for rate limiting (graceful degradation if not installed)
try:
    from slowapi import Limiter, _rate_limit_exceeded_handler
    from slowapi.util import get_remote_address
    from slowapi.errors import RateLimitExceeded
    limiter = Limiter(key_func=get_remote_address)
    RATE_LIMIT_ENABLED = True
except ImportError:
    # Dummy limiter decorator for graceful degradation
    class DummyLimiter:
        def limit(self, limit_value):
            def decorator(func):
                return func
            return decorator
    limiter = DummyLimiter()
    RATE_LIMIT_ENABLED = False

from duckduckgo_search import DDGS
from youtube_transcript_api import YouTubeTranscriptApi
from PyPDF2 import PdfReader
from urllib.parse import urlparse, parse_qs

from llm_manager.config import Config
from llm_manager.core.model_registry import ModelRegistry
from llm_manager.core.router import Router
from llm_manager.core.session_manager import SessionManager
from llm_manager.core.browser_agent import BrowserAgent
from llm_manager.core.mem0_manager import Mem0Manager
from llm_manager.core.crawler_manager import CrawlerManager
from llm_manager.core.rag_manager import RAGManager
from llm_manager.core.system_monitor import get_system_stats
from llm_manager.core.council_manager import CouncilManager
from llm_manager.core.semantic_cache import SemanticCacheManager
# ─── Logging ──────────────────────────────────────────────────────────────────
class JSONFormatter(logging.Formatter):
    def format(self, record):
        log_obj = {
            "timestamp": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            log_obj["exception"] = self.formatException(record.exc_info)
        return json.dumps(log_obj, ensure_ascii=False)

file_handler = logging.FileHandler("app.log", encoding="utf-8")
file_handler.setFormatter(JSONFormatter())

stream_handler = logging.StreamHandler()
stream_handler.setFormatter(JSONFormatter())

logging.basicConfig(
    level=logging.INFO,
    handlers=[file_handler, stream_handler]
)
logger = logging.getLogger(__name__)

# ─── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="Lumina Local AI Assistant",
    description="Çok motorlu, yerel + bulut LLM yönetim platformu.",
    version="2.0.0"
)

cors_origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

if RATE_LIMIT_ENABLED:
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# ─── Component Init ────────────────────────────────────────────────────────────
registry = ModelRegistry()
registry.scan_models()
router = Router(registry)
SUPABASE_URL = os.environ.get("NEXT_PUBLIC_SUPABASE_URL", "https://REDACTED_PROJECT.supabase.co")
SUPABASE_KEY = os.environ.get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "REDACTED_SUPABASE_PUBLISHABLE_KEY")
session_manager = SessionManager(supabase_url=SUPABASE_URL, supabase_key=SUPABASE_KEY)
browser_agent = BrowserAgent()
mem0_manager = Mem0Manager.get_instance()
rag_manager = RAGManager.get_instance()

# ─── Pydantic Models ───────────────────────────────────────────────────────────

class Message(BaseModel):
    role: str
    content: Union[str, List[Dict[str, Any]]]

    @field_validator('content')
    @classmethod
    def validate_content_length(cls, v):
        if isinstance(v, str) and len(v) > 100000:
            raise ValueError("Mesaj içeriği 100.000 karakteri aşamaz.")
        return v

class ChatRequest(BaseModel):
    messages: List[Message] = Field(max_length=50)
    model_name: str
    session_id: Optional[str] = ""
    user_id: Optional[str] = "default_user"
    agent_mode: Optional[bool] = False
    max_tokens: int = Field(default=512, ge=1, le=8192)
    fast_mode: bool = False
    web_search: bool = False
    selected_entities: Optional[List[str]] = None
    image_mode: bool = False
    humanizer: bool = False
    prompt_enhancer: bool = False
    grammar_checker: bool = False
    reasoning: bool = False
    use_mem0: bool = False
    use_rag: bool = False
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    system_prompt: Optional[str] = None
    stream: bool = False  # NEW: streaming flag
    is_council_mode: bool = False
    council_members: List[dict] = Field(default_factory=list)
    judge_model: Optional[str] = None
    attached_images: Optional[List[str]] = None

class RenameSessionRequest(BaseModel):
    name: str

class TitleRequest(BaseModel):
    model_name: str
    prompt: str

class SettingsRequest(BaseModel):
    models_dir: str
    airllm_threshold: float
    gemini_api_key: str = ""
    browser_use_gemini_api_key: str = ""
    browser_use_cloud_api_key: str = ""
    groq_api_key: str = ""
    anthropic_api_key: str = ""
    openrouter_api_key: str = ""

class BranchRequest(BaseModel):
    run_index: int

# ─── Events & Middleware ───────────────────────────────────────────────────────

@app.on_event("startup")
async def startup_event():
    logger.info("Uygulama başlatılıyor...")
    try:
        SemanticCacheManager.get_instance()
        RAGManager.get_instance()
        logger.info("Tüm bileşenler hazır.")
    except Exception as e:
        logger.error(f"Startup hatası: {e}")

@app.on_event("shutdown")
async def shutdown_event():
    logger.info("Uygulama kapatılıyor...")

import uuid
@app.middleware("http")
async def add_request_id(request: Request, call_next):
    request_id = str(uuid.uuid4())[:8]
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    return response

@app.get("/api/health")
async def health_check():
    return {
        "status": "ok",
        "version": "3.0.0",
        "components": {
            "semantic_cache": SemanticCacheManager.get_instance().enabled if SemanticCacheManager._instance else False,
            "rag": True,
            "models_loaded": len(registry.list_models())
        }
    }

# ─── Helpers ──────────────────────────────────────────────────────────────────

def _session_identity(http_request: Request) -> tuple[str, str]:
    """Return the verified Supabase identity used for persisted history."""
    authorization = http_request.headers.get("authorization", "")
    token = authorization.removeprefix("Bearer ").strip() if authorization.startswith("Bearer ") else ""
    user_id = session_manager.user_id_from_token(token)
    if not user_id:
        raise HTTPException(status_code=401, detail="Oturum geçmişi için giriş yapmalısınız.")
    return user_id, token

def _build_system_prompt_injections(request: ChatRequest, dict_messages: list) -> None:
    """Inject system prompts based on active plugins (mutates dict_messages in-place)."""
    humanizer_prompt = """[ROLE & TASK]
Sen uzman bir editör ve metin insanlaştırma (humanizer) uzmanısın. Görevin, sana verilen metni anlamını ve ana mesajını KESİNLİKLE değiştirmeden, AI algılama araçlarının (%0 AI tespiti vereceği) tamamen doğal bir insan kalemiyle yeniden yazmaktır.

[CORE MECHANICAL RULES - MUST FOLLOW]
1. BURSTINESS: Cümle uzunluklarını sert varyasyona uğrat. Çok kısa (1-4 kelime) ile uzun cümleleri rastgele harmanla.
2. PERPLEXITY: Standart AI geçiş bağlaçlarını KESİNLİKLE KULLANMA.
   YASAKLI: "Sonuç olarak", "Özetle", "Bununla birlikte", "Ayrıca", "Şüphesiz", "Önemli bir rol oynar".
   YERİNE: "Lafı uzatmadan söyleyeyim", "İşin garibi", "Açıkçası", "Zaten", "Neyse".
3. İNSANİ PÜRÜZLER: Şiirsel/abartılı metaforlardan KESİNLİKLE UZAK DUR. Yer yer devrik cümleler kullan.

[PROCESSING STEPS]
Adım 1: Robotik kalıpları tespit et.
Adım 2: Paragraf paragraf ele alıp cümle yapılarını (uzun-kısa) kır.
Adım 3: Sadece nihai insanlaştırılmış metni ver."""

    if getattr(request, "humanizer", False):
        dict_messages.insert(0, {"role": "system", "content": humanizer_prompt})

    if getattr(request, "prompt_enhancer", False):
        last_user_msg = next((m for m in reversed(dict_messages) if m["role"] == "user"), None)
        if last_user_msg:
            last_user_msg["content"] = (
                f"Kullanıcı şu kısa/eksik istemi girdi: '{last_user_msg['content']}'. "
                "Lütfen bu istemi LLM'in en iyi anlayacağı, detaylı ve yapısal bir prompt'a dönüştür. "
                "Doğrudan geliştirilmiş istemi ver."
            )

    if getattr(request, "grammar_checker", False):
        dict_messages.insert(0, {
            "role": "system",
            "content": "Sen bir dil bilgisi ve imla düzeltici uzmansın. Kullanıcının verdiği metnin İÇERİĞİNİ ASLA DEĞİŞTİRME, sadece noktalama, imla hataları ve anlatım bozukluklarını düzelt. Ek açıklama yapma."
        })

    if getattr(request, "reasoning", False):
        dict_messages.insert(0, {
            "role": "system",
            "content": "Sen adım adım düşünen (Chain-of-Thought) bir mantık uzmanısın. Herhangi bir sonuca varmadan önce problemin çözümünü mantıksal adımlara bölerek <düşünce></düşünce> etiketleri arasında sesli düşün."
        })

    if getattr(request, "system_prompt", None):
        dict_messages.insert(0, {"role": "system", "content": request.system_prompt})


async def _build_context(request: ChatRequest, dict_messages: list) -> None:
    """Add URL crawl, Mem0, RAG context to last user message (mutates in-place)."""
    last_user_msg = next((m for m in reversed(dict_messages) if m["role"] == "user"), None)
    if not last_user_msg:
        return

    combined_context = ""

    # Mem0 memory context
    if request.use_mem0:
        mem_context = mem0_manager.get_context(last_user_msg["content"], user_id=request.user_id or "default_user")
        if mem_context:
            combined_context += mem_context + "\n\n"

    # RAG context
    if request.use_rag:
        try:
            rag_context = rag_manager.query(last_user_msg["content"], user_id=request.user_id or "default_user")
            if rag_context:
                combined_context += rag_context + "\n\n"
        except Exception as e:
            logger.error(f"RAG sorgu hatası: {e}")

    # URL crawling
    url_pattern = r'https?://[^\s<>()\[\]{}]+\b'
    urls_in_msg = re.findall(url_pattern, last_user_msg["content"])
    urls_in_msg = [url for url in urls_in_msg if _is_public_http_url(url)]
    if urls_in_msg:
        crawler = CrawlerManager.get_instance()
        try:
            crawled_data = await crawler.crawl_urls(urls_in_msg)
            crawl_context = ""
            for url, markdown in crawled_data.items():
                crawl_context += f"\n--- {url} İçeriği ---\n{markdown[:15000]}\n-------------------\n"
            if crawl_context:
                combined_context += "Aşağıda mesajımda geçen bağlantıların detaylı içerikleri bulunuyor:\n" + crawl_context + "\n\n"
        except Exception as e:
            logger.error(f"Crawl hatası: {e}")

    if combined_context:
        last_user_msg["content"] = combined_context + "Kullanıcı Sorusu/Mesajı:\n" + last_user_msg["content"]


async def _apply_auto_triggers(dict_messages: list, request: ChatRequest) -> None:
    """Auto-triggers: YouTube, fact-check, code reviewer, PDF, image mode."""
    last_user_msg = next((m for m in reversed(dict_messages) if m["role"] == "user"), None)
    if not last_user_msg:
        return

    content_lower = last_user_msg["content"].lower()

    # 1. YouTube
    yt_match = re.search(r'(?:v=|youtu\.be/|youtube\.com/embed/)([^&?]+)', last_user_msg["content"])
    if yt_match:
        try:
            loop = asyncio.get_running_loop()
            transcript = await loop.run_in_executor(None, lambda: YouTubeTranscriptApi.get_transcript(yt_match.group(1), languages=["tr", "en"]))
            text = " ".join([t["text"] for t in transcript])
            last_user_msg["content"] += (
                f"\n\n[SİSTEM: YouTube altyazısı:\n{text[:5000]}]"
            )
        except Exception as e:
            logger.error(f"YouTube altyazı hatası: {e}")

    # 2. Fact-checker
    if any(kw in content_lower for kw in ["doğrula", "fact-check", "teyit et"]):
        try:
            loop = asyncio.get_running_loop()
            results = await loop.run_in_executor(None, lambda: DDGS().text(last_user_msg["content"], max_results=2))
            if results:
                ctx = "Aşağıdaki internet sonuçlarını kullanarak doğruluk kontrolü yap:\n"
                for r in results:
                    ctx += f"- {r.get('body', '')}\n"
                last_user_msg["content"] += f"\n\n[SİSTEM BAĞLAMI: {ctx}]"
        except Exception as e:
            logger.error(f"Fact-check error: {e}")

    # 3. Code reviewer
    if "```" in last_user_msg["content"] and any(kw in content_lower for kw in ["incele", "hata", "review"]):
        dict_messages.insert(0, {
            "role": "system",
            "content": "Sen bir Kıdemli Yazılım Mühendisisin. Verilen kodu performans, güvenlik ve mimari açıdan incele."
        })

    # 4. PDF reader
    if "data:application/pdf;base64," in last_user_msg["content"]:
        try:
            def pdf_replacer(match):
                b64_data = match.group(1)
                pdf_bytes = base64.b64decode(b64_data)
                reader = PdfReader(io.BytesIO(pdf_bytes))
                extracted = "".join(page.extract_text() + "\n" for page in reader.pages)
                return f"[PDF İÇERİĞİ BAŞLANGICI]\n{extracted}\n[PDF İÇERİĞİ SONU]"
            last_user_msg["content"] = re.sub(
                r'data:application/pdf;base64,([A-Za-z0-9+/=]+)',
                pdf_replacer,
                last_user_msg["content"]
            )
        except Exception as e:
            logger.error(f"PDF okuma hatası: {e}")

    # 5. Image mode
    if request.image_mode:
        last_user_msg["content"] = (
            f"{last_user_msg['content']}\n\n"
            "[SİSTEM TALİMATI: Bu bir GÖRÜNTÜ ÜRETME isteğidir. "
            "Yukarıdaki isteği detaylı ve yaratıcı bir İNGİLİZCE resim promptuna dönüştür. "
            "SADECE İNGİLİZCE PROMPTU YAZ.]"
        )

    # 6. Web search
    if request.web_search:
        query = last_user_msg["content"]
        try:
            loop = asyncio.get_running_loop()
            results = await loop.run_in_executor(None, lambda: DDGS().text(query, max_results=3))
            if results:
                search_context = "Aşağıdaki güncel internet arama sonuçlarını kullanarak kullanıcının sorusunu yanıtla:\n\n"
                urls_to_crawl = []
                for i, r in enumerate(results, 1):
                    search_context += f"{i}. {r.get('title', '')}: {r.get('body', '')}\n"
                    if r.get("href"):
                        url = r.get("href")
                        if _is_public_http_url(url):
                            urls_to_crawl.append(url)

                if urls_to_crawl:
                    crawler = CrawlerManager.get_instance()
                    try:
                        crawled_data = await crawler.crawl_urls(urls_to_crawl[:2])
                        for url, markdown in crawled_data.items():
                            search_context += f"\n--- {url} İçeriği ---\n{markdown[:4000]}\n---"
                    except Exception as e:
                        logger.error(f"Derin arama hatası: {e}")
                last_user_msg["content"] = f"{search_context}\nSoru: {query}"
        except Exception as e:
            logger.error(f"Web arama hatası: {e}")

    # 7. Fast mode
    if request.fast_mode:
        dict_messages.insert(0, {
            "role": "system",
            "content": "Sen hızlı bir asistansın. Yanıtlarını çok kısa, öz ve doğrudan ver."
        })

    # 8. Attached Images (Vision)
    if request.attached_images:
        last_user_msg["content"] = [
            {"type": "text", "text": last_user_msg["content"]},
            *[{"type": "image_url", "image_url": {"url": img}} for img in request.attached_images]
        ]


def _is_public_http_url(url: str | None) -> bool:
    """Reject non-HTTP, localhost and literal private-network crawl targets."""
    if not url:
        return False
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False
    hostname = parsed.hostname.lower().rstrip(".")
    if hostname in {"localhost", "localhost.localdomain"} or hostname.endswith(".local"):
        return False
    try:
        address = ipaddress.ip_address(hostname)
        return not (address.is_private or address.is_loopback or address.is_link_local or address.is_reserved or address.is_multicast)
    except ValueError:
        return True


def _validate_attached_images(request: ChatRequest) -> None:
    if request.attached_images:
        if len(request.attached_images) > 4:
            raise HTTPException(status_code=400, detail="Bir mesaja en fazla 4 resim eklenebilir.")
        for img in request.attached_images:
            if not img.startswith("data:image/"):
                raise HTTPException(status_code=400, detail="Geçersiz resim formatı. Yalnızca resim dosyaları desteklenir.")
            if len(img) > 7000000:
                raise HTTPException(status_code=413, detail="Resim boyutu 5MB'ı aşamaz.")


async def _generate_response(request: ChatRequest, dict_messages: list) -> str:
    """Run the appropriate engine and return the final response."""
    last_user_msg = next((m for m in reversed(dict_messages) if m["role"] == "user"), None)

    if request.agent_mode:
        return await browser_agent.run(last_user_msg["content"] if last_user_msg else "")
    else:
        loop = asyncio.get_running_loop()
        response = await loop.run_in_executor(
            None,
            lambda: router.generate(
                messages=dict_messages,
                model_name=request.model_name,
                max_new_tokens=request.max_tokens,
                temperature=request.temperature
            )
        )
        # Humanizer 2nd pass
        if request.humanizer and response:
            critique_prompt = (
                "Sen acımasız bir anti-AI editörüsün. Aşağıdaki metni dikkatlice oku. "
                "Eğer içinde yapay zekanın yazdığını ele veren en ufak bir şablon varsa "
                "(örn: 'Kısacası', 'Bununla birlikte', 'Sonuç olarak') "
                "ya da aşırı abartılı, ağdalı metaforlar kullanılmışsa, bunları acımasızca SİL "
                "ve tamamen doğal, sıradan bir insanın diline çevir. "
                "Metnin orijinal anlamını KESİNLİKLE değiştirme.\n\n"
                "SADECE NİHAİ DÜZELTİLMİŞ METNİ VER.\n\n"
                f"[İNCELENECEK METİN]\n{response}"
            )
            response = router.generate(
                messages=[{"role": "user", "content": critique_prompt}],
                model_name=request.model_name,
                max_new_tokens=request.max_tokens,
                temperature=0.85
            ).strip()

        return response


async def _process_image_mode(response: str) -> str:
    import urllib.parse
    clean_prompt = response.replace("Prompt Inserted:", "").replace("`", "").strip()
    encoded_prompt = urllib.parse.quote(clean_prompt)
    return f"![Resim](https://image.pollinations.ai/prompt/{encoded_prompt}?width=1024&height=1024&nologo=true)"


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.get("/")
@app.head("/")
def read_root():
    return {"status": "Lumina API is running"}


@app.get("/health")
@app.head("/health")
def health_check():
    """Endpoint for UptimeRobot to ping and keep the server awake."""
    return {"status": "ok", "version": "2.0.0"}


@app.get("/api/models")
def list_models():
    models = router.registry.list_models()
    engine_map = {
        "airllm": "AirLLM", "gemini": "Gemini", "groq": "Groq",
        "anthropic": "Anthropic", "openrouter": "OpenRouter", "hf": "HF"
    }
    for m in models:
        engine = m.get("recommended_engine", "")
        if m.get("type") == "ollama_gguf":
            m["engine_display"] = "Ollama"
        else:
            m["engine_display"] = engine_map.get(engine, "HF")
    return {"models": models}


@app.get("/api/system/stats")
def system_stats():
    """Real-time CPU, RAM, GPU usage."""
    return get_system_stats()


@app.get("/api/model/status")
def model_status():
    """Returns which model is currently loaded in memory (Stateless in cloud)."""
    return {
        "active_model": "Stateless (Cloud)",
        "active_engine": "Dynamic",
    }


# ─── Main Chat Endpoint ────────────────────────────────────────────────────────

@app.post("/api/chat")
@limiter.limit("20/minute")
async def chat(request: Request, payload: ChatRequest, background_tasks: BackgroundTasks):
    http_request = request
    request = payload
    logger.info(f"Chat isteği: Model={request.model_name}, Mesaj sayısı={len(request.messages)}")

    user_id, access_token = _session_identity(http_request)
    request.user_id = user_id
    
    _validate_attached_images(request)
    
    dict_messages = [{"role": m.role, "content": m.content} for m in request.messages]
    
    def _get_text_content(content) -> str:
        if isinstance(content, list):
            return " ".join(c.get("text", "") for c in content if c.get("type") == "text")
        return str(content) if content else ""
        
    last_user_content = _get_text_content(request.messages[-1].content) if request.messages else ""

    # Build context (Mem0 + RAG + URL crawl)
    await _build_context(request, dict_messages)

    # Auto-triggers
    await _apply_auto_triggers(dict_messages, request)

    # System prompt injections
    _build_system_prompt_injections(request, dict_messages)

    try:
        if request.is_council_mode and request.council_members and request.judge_model:
            response_text = CouncilManager.sync_council(
                router=router,
                messages=dict_messages,
                council_members=request.council_members,
                judge_model=request.judge_model,
                max_tokens=request.max_tokens,
                temperature=request.temperature
            )
        else:
            response_text = await _generate_response(request, dict_messages)

        if request.image_mode:
            response_text = await _process_image_mode(response_text)

        if not response_text or not response_text.strip():
            response_text = "🚨 **HATA:** Model boş cevap döndürdü. Context penceresi aşılmış olabilir."

        # Session management
        if request.session_id:
            session_id = request.session_id
            if not session_manager.add_interaction(session_id, last_user_content, response_text, user_id=user_id, model_name=request.model_name, access_token=access_token):
                raise HTTPException(status_code=404, detail="Oturum bulunamadı veya seçili modele ait değil.")
        else:
            title = last_user_content[:40] + "..." if len(last_user_content) > 40 else last_user_content
            if not title.strip():
                title = "Yeni Sohbet"
            
            session_model = request.model_name
            if request.is_council_mode and request.judge_model:
                session_model = "Council: " + request.judge_model
                
            session_id = session_manager.create_session(session_model, title, last_user_content, response_text, user_id=user_id, access_token=access_token)
            if not session_id:
                raise HTTPException(status_code=503, detail="Oturum kaydedilemedi.")

        if request.use_mem0 and last_user_content:
            background_tasks.add_task(mem0_manager.add_interaction, last_user_content, response_text, user_id=request.user_id, router=router, eval_model=request.model_name)

        return {"response": response_text, "session_id": session_id}

    except Exception as e:
        logger.error(f"Chat hatası: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# ─── Streaming Chat Endpoint ──────────────────────────────────────────────────

@app.post("/api/chat/stream")
@limiter.limit("20/minute")
async def chat_stream(request: Request, payload: ChatRequest, background_tasks: BackgroundTasks):
    """SSE streaming endpoint — sends tokens as they are generated."""
    http_request = request
    request = payload
    logger.info(f"Stream isteği: Model={request.model_name}")

    user_id, access_token = _session_identity(http_request)
    request.user_id = user_id
    
    _validate_attached_images(request)
    
    dict_messages = [{"role": m.role, "content": m.content} for m in request.messages]
    
    def _get_text_content(content) -> str:
        if isinstance(content, list):
            return " ".join(c.get("text", "") for c in content if c.get("type") == "text")
        return str(content) if content else ""
        
    last_user_content = _get_text_content(request.messages[-1].content) if request.messages else ""

    await _build_context(request, dict_messages)
    await _apply_auto_triggers(dict_messages, request)
    _build_system_prompt_injections(request, dict_messages)

    async def event_generator() -> AsyncGenerator[str, None]:
        full_response = ""
        session_id = request.session_id or ""

        try:
            if request.is_council_mode and request.council_members and request.judge_model:
                async for chunk in CouncilManager.stream_council(
                    router=router,
                    messages=dict_messages,
                    council_members=request.council_members,
                    judge_model=request.judge_model,
                    max_tokens=request.max_tokens,
                    temperature=request.temperature
                ):
                    if '"done": true' in chunk and '"full_context":' in chunk:
                        try:
                            data_str = chunk.replace("data: ", "").strip()
                            data_json = json.loads(data_str)
                            full_response = data_json.get("full_context", "")
                        except:
                            pass
                        yield chunk
                    else:
                        yield chunk
                
                # Session save for council mode (Stream)
                if request.session_id:
                    session_id = request.session_id
                    if not session_manager.add_interaction(session_id, last_user_content, full_response, user_id=user_id, model_name="Council", access_token=access_token):
                        raise RuntimeError("Oturum bulunamadı veya erişim izni yok.")
                else:
                    title_guess = last_user_content[:30] + "..." if last_user_content else "Yeni Oturum"
                    session_id = session_manager.create_session("Council", title_guess, last_user_content, full_response, user_id=user_id, access_token=access_token)
                    if not session_id:
                        raise RuntimeError("Oturum kaydedilemedi.")
                
                if request.use_mem0 and last_user_content:
                    background_tasks.add_task(mem0_manager.add_interaction, last_user_content, full_response, user_id=request.user_id, router=router, eval_model=request.model_name)
                
                yield f"data: {json.dumps({'chunk': '', 'done': True, 'session_id': session_id})}\n\n"
                return # End stream generator for council mode

            is_cacheable = (
                not request.agent_mode and
                not request.image_mode and
                not request.web_search and
                not request.use_rag and
                len(dict_messages) <= 2
            )
            
            cached_response = None
            if is_cacheable and last_user_content:
                cached_response = SemanticCacheManager.get_instance().check_cache(last_user_content, request.model_name)

            if cached_response:
                words = cached_response.split(" ")
                for i in range(0, len(words), 3):
                    chunk = " ".join(words[i:i+3]) + " "
                    full_response += chunk
                    yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\n\n"
                    await asyncio.sleep(0.01)
            else:
                # Get an independent engine instance (Stateless & Lock-free)
                engine = router.get_engine(request.model_name)
    
                # Try native streaming if available
                has_stream = hasattr(engine, "stream_generate")
    
                if has_stream and not request.agent_mode and not request.image_mode:
                    async for chunk in engine.stream_generate(dict_messages, max_new_tokens=request.max_tokens, temperature=request.temperature):
                        full_response += chunk
                        yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\n\n"
                        await asyncio.sleep(0)
                else:
                    # Fallback or image_mode: run blocking call in threadpool, yield full response at once
                    loop = asyncio.get_running_loop()
                    fallback_response = await loop.run_in_executor(
                        None,
                        lambda: router.generate(
                            messages=dict_messages,
                            model_name=request.model_name,
                            max_new_tokens=request.max_tokens,
                            temperature=request.temperature
                        )
                    )
                    full_response += fallback_response
                    if not request.image_mode:
                        # Simulate streaming for better UX
                        words = fallback_response.split(" ")
                        for i in range(0, len(words), 3):
                            chunk = " ".join(words[i:i+3]) + " "
                            yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\n\n"
                            await asyncio.sleep(0.01)
                        
                if is_cacheable and last_user_content and full_response:
                    background_tasks.add_task(
                        SemanticCacheManager.get_instance().add_to_cache,
                        last_user_content,
                        full_response,
                        request.model_name
                    )

            if request.image_mode:
                # Görüntü modunda önceki streamlenen chunk'ları önemsemiyoruz,
                # çünkü zaten prompt text'i yield etmemeliydik, ancak yukarıdaki mantıkta is_cacheable veya fallback
                # olarak stream simüle edildiğinde text gidebilir. Aslında image_mode'da stream kapalı olsa daha iyi.
                # Burada sadece son url'yi gönderiyoruz.
                full_response = await _process_image_mode(full_response)
                yield f"data: {json.dumps({'chunk': full_response, 'done': False})}\n\n"

            # Session save (Normal Stream)
            if request.session_id:
                session_id = request.session_id
                if not session_manager.add_interaction(session_id, last_user_content, full_response, user_id=user_id, model_name=request.model_name, access_token=access_token):
                    raise RuntimeError("Oturum bulunamadı veya seçili modele ait değil.")
            else:
                title_guess = last_user_content[:30] + "..." if last_user_content else "Yeni Oturum"
                session_id = session_manager.create_session(request.model_name, title_guess, last_user_content, full_response, user_id=user_id, access_token=access_token)
                if not session_id:
                    raise RuntimeError("Oturum kaydedilemedi.")

            if request.use_mem0 and last_user_content:
                background_tasks.add_task(mem0_manager.add_interaction, last_user_content, full_response, user_id=request.user_id, router=router, eval_model=request.model_name)

            yield f"data: {json.dumps({'chunk': '', 'done': True, 'session_id': session_id})}\n\n"

        except Exception as e:
            logger.error(f"Stream hatası: {traceback.format_exc()}")
            yield f"data: {json.dumps({'error': str(e), 'done': True})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        }
    )


# ─── RAG Endpoints ────────────────────────────────────────────────────────────

@app.post("/api/rag/upload")
async def rag_upload(file: UploadFile = File(...), user_id: str = Form(default="default_user")):
    """Upload and ingest a document into the RAG knowledge base."""
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:  # 10MB limit
        raise HTTPException(status_code=413, detail="Dosya çok büyük (Maks 10MB)")
    try:
        result = rag_manager.ingest(content, file.filename or "document", user_id=user_id)
        return result
    except Exception as e:
        logger.error(f"RAG upload hatası: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/rag/documents")
def rag_list(user_id: str = "default_user"):
    """List uploaded documents for a user."""
    return {"documents": rag_manager.list_documents(user_id=user_id)}


@app.delete("/api/rag/documents/{doc_id}")
def rag_delete(doc_id: str, user_id: str = "default_user"):
    """Delete a document from the knowledge base."""
    if rag_manager.delete_document(doc_id, user_id=user_id):
        return {"status": "deleted", "doc_id": doc_id}
    raise HTTPException(status_code=404, detail="Doküman bulunamadı")


# ─── STT Endpoint ────────────────────────────────────────────────────────────

@app.post("/api/stt")
async def speech_to_text(audio: UploadFile = File(...)):
    """Convert uploaded audio to text using Groq Whisper API (zero local RAM)."""
    try:
        from llm_manager.config import Config
        import tempfile

        if not Config.GROQ_API_KEY:
            raise HTTPException(status_code=503, detail="Groq API Key bulunamadı. Ses çevirisi yapılamıyor.")

        content = await audio.read()
        suffix = os.path.splitext(audio.filename or ".webm")[1] or ".webm"

        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(content)
            tmp_path = tmp.name

        try:
            # Use Groq API
            import httpx
            url = "https://api.groq.com/openai/v1/audio/transcriptions"
            headers = {"Authorization": f"Bearer {Config.GROQ_API_KEY}"}
            
            async with httpx.AsyncClient() as client:
                with open(tmp_path, "rb") as f:
                    files = {"file": (os.path.basename(tmp_path), f)}
                    data = {"model": "whisper-large-v3", "language": "tr"}
                    response = await client.post(url, headers=headers, files=files, data=data)
            
            if response.status_code == 200:
                result = response.json()
                return {"text": result.get("text", "")}
            else:
                logger.error(f"Groq API Error: {response.text}")
                raise Exception(f"Groq API Error: {response.status_code}")

                
        finally:
            os.unlink(tmp_path)

    except Exception as e:
        logger.error(f"STT hatası: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ─── TTS Endpoint ─────────────────────────────────────────────────────────────

@app.post("/api/tts")
async def text_to_speech(request: Request):
    """Convert text to speech using edge-tts (Microsoft Neural TTS, free)."""
    try:
        import edge_tts  # type: ignore
        import tempfile

        body = await request.json()
        text = body.get("text", "")
        voice = body.get("voice", "tr-TR-AhmetNeural")

        if not text:
            raise HTTPException(status_code=400, detail="Metin boş olamaz.")

        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
            tmp_path = tmp.name

        communicate = edge_tts.Communicate(text, voice)
        await communicate.save(tmp_path)

        with open(tmp_path, "rb") as f:
            audio_bytes = f.read()
        os.unlink(tmp_path)

        return Response(content=audio_bytes, media_type="audio/mpeg")

    except ImportError:
        raise HTTPException(status_code=503, detail="edge-tts paketi yüklü değil.")
    except Exception as e:
        logger.error(f"TTS hatası: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ─── Session Endpoints ────────────────────────────────────────────────────────

@app.get("/api/sessions")
def get_sessions(http_request: Request, type: str = "agent", component_id: str = ""):
    user_id, access_token = _session_identity(http_request)
    sessions = session_manager.get_sessions_by_model(component_id, user_id=user_id, access_token=access_token)
    return {
        "data": sessions,
        "meta": {"page": 1, "limit": 100, "total_pages": 1, "total_count": len(sessions)}
    }


@app.get("/api/sessions/{session_id}/runs")
def get_session_runs(session_id: str, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    session = session_manager.get_session(session_id, user_id, access_token)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session.get("runs", [])


@app.put("/api/sessions/{session_id}")
def rename_session(session_id: str, request: RenameSessionRequest, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    if session_manager.rename_session(session_id, request.name, user_id, access_token):
        return {"status": "success"}
    raise HTTPException(status_code=404, detail="Session not found")


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    if session_manager.delete_session(session_id, user_id, access_token):
        return {"status": "success"}
    raise HTTPException(status_code=404, detail="Oturum bulunamadı")


@app.post("/api/sessions/{session_id}/branch")
def branch_session(session_id: str, request: BranchRequest, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    new_session_id = session_manager.branch_session(session_id, request.run_index, user_id, access_token)
    if new_session_id:
        return {"status": "success", "new_session_id": new_session_id}
    raise HTTPException(status_code=404, detail="Oturum veya geçersiz index bulunamadı")


# ─── Settings Endpoints ───────────────────────────────────────────────────────

@app.get("/api/settings")
def get_settings():
    return {
        "models_dir": Config.MODELS_DIR,
        "airllm_threshold": Config.AIRLLM_THRESHOLD_GB,
        "gemini_api_key": Config.GEMINI_API_KEY,
        "browser_use_gemini_api_key": Config.BROWSER_USE_GEMINI_API_KEY,
        "browser_use_cloud_api_key": Config.BROWSER_USE_CLOUD_API_KEY,
        "groq_api_key": Config.GROQ_API_KEY,
        "anthropic_api_key": Config.ANTHROPIC_API_KEY,
        "openrouter_api_key": Config.OPENROUTER_API_KEY
    }


@app.post("/api/settings")
def update_settings(req: SettingsRequest):
    try:
        Config.set_models_dir(req.models_dir)
        Config.set_airllm_threshold(req.airllm_threshold)
        Config.set_gemini_api_key(req.gemini_api_key)
        Config.set_browser_use_gemini_api_key(req.browser_use_gemini_api_key)
        Config.set_browser_use_cloud_api_key(req.browser_use_cloud_api_key)
        Config.set_groq_api_key(req.groq_api_key)
        Config.set_anthropic_api_key(req.anthropic_api_key)
        Config.set_openrouter_api_key(req.openrouter_api_key)
        registry.scan_models()
        return {"status": "success", "message": "Ayarlar güncellendi ve modeller yeniden tarandı."}
    except Exception as e:
        logger.error(f"Ayarlar güncellenirken hata: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ─── Misc Endpoints ───────────────────────────────────────────────────────────

@app.post("/api/title")
def generate_title(request: TitleRequest):
    try:
        title = router.generate(
            messages=[{"role": "user", "content": f"Aşağıdaki metin için en fazla 4 kelimelik kısa bir sohbet başlığı yaz. Sadece başlığı ver:\n\n{request.prompt}"}],
            model_name=request.model_name,
            max_new_tokens=20
        )
        title = title.replace("Sohbet Başlığı:", "").replace("Başlık:", "").strip().strip('"\'')
        return {"title": title}
    except Exception as e:
        logger.error(f"Başlık üretme hatası: {e}")
        return {"title": "Yeni Sohbet"}


@app.get("/api/logs")
def get_logs():
    try:
        if os.path.exists("app.log"):
            with open("app.log", "r", encoding="utf-8") as f:
                lines = f.readlines()
            return {"logs": "".join(lines[-100:])}
        return {"logs": "Henüz log kaydı bulunmuyor."}
    except Exception as e:
        return {"logs": f"Log okuma hatası: {str(e)}"}




if __name__ == "__main__":
    import uvicorn
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8019"))
    uvicorn.run(app, host=host, port=port)
