import os
import asyncio
import logging
from browser_use import Agent
from llm_manager.config import Config

logger = logging.getLogger(__name__)

class BrowserAgent:
    def __init__(self):
        self._apply_groq_patch()
        self.llm = self._initialize_llm()

    def _apply_groq_patch(self):
        """
        Groq API, OpenAI adapter'ı üzerinden mesaj içeriklerinin list[] (vision formatı) olmasını 
        desteklemez ('messages[1].content must be a string' hatası). Bu yüzden browser_use'un 
        mesaj serializer'ını çalışma zamanında yamalayarak (monkey-patch) text kısımlarını string'e düzleştiriyoruz.
        """
        try:
            import browser_use.llm.openai.serializer as s
            if not hasattr(s, "_original_serialize"):
                s._original_serialize = s.OpenAIMessageSerializer.serialize_messages
                def patch_serialize(messages):
                    openai_msgs = s._original_serialize(messages)
                    for msg in openai_msgs:
                        content = msg.get('content')
                        if isinstance(content, list):
                            text_parts = [p.get('text', '') for p in content if isinstance(p, dict) and p.get('type') == 'text']
                            if text_parts:
                                msg['content'] = '\n'.join(text_parts)
                    return openai_msgs
                s.OpenAIMessageSerializer.serialize_messages = patch_serialize
                logger.info("BrowserAgent: Groq mesaj formatı yaması (monkey-patch) uygulandı.")
        except Exception as e:
            logger.warning(f"BrowserAgent: Groq yaması uygulanamadı: {e}")

    def _initialize_llm(self):
        Config.load_settings()
        
        # 1. Native Gemini via langchain-google-genai
        if Config.BROWSER_USE_GEMINI_API_KEY:
            try:
                from langchain_google_genai import ChatGoogleGenerativeAI
                logger.info("BrowserAgent: Native Gemini 2.0 Flash kullanılıyor (BROWSER_USE_GEMINI_API_KEY).")
                return ChatGoogleGenerativeAI(
                    model="gemini-2.0-flash-exp",
                    api_key=Config.BROWSER_USE_GEMINI_API_KEY,
                    temperature=0.0
                )
            except ImportError as e:
                logger.error(f"ChatGoogleGenerativeAI yüklenemedi: {e}")
                
        import random
        if Config.OPENROUTER_API_KEY:
            # Birden fazla key varsa (virgülle ayrılmış), birini rastgele seç
            keys = [k.strip() for k in Config.OPENROUTER_API_KEY.split(",") if k.strip()]
            selected_key = random.choice(keys) if keys else None
            
            if selected_key:
                try:
                    from browser_use.llm.openai.chat import ChatOpenAI
                    logger.info("BrowserAgent: OpenRouter üzerinden google/gemini-2.5-flash kullanılıyor.")
                    return ChatOpenAI(
                        base_url="https://openrouter.ai/api/v1",
                        api_key=selected_key,
                        model="google/gemini-3.6-flash",
                        temperature=0.0,
                        max_retries=10
                    )
                except ImportError as e:
                    logger.error(f"ChatOpenAI (OpenRouter) yüklenemedi: {e}")
                
        # 2. Eğer Gemini yoksa Groq deneyelim. 
        # (Kullanıcı limiti aşmamak için geçici olarak devre dışı bırakıp Ollama'ya düşmesini istedi)
        # if Config.GROQ_API_KEY:
        #     try:
        #         from browser_use.llm.openai.chat import ChatOpenAI
        #         logger.info("BrowserAgent: Groq Llama 3.3 70B kullanılıyor (browser-use native, OpenAI wrapper).")
        #         # Groq API json_schema formatını desteklemediği için ChatOpenAI üzerinden dont_force_structured_output 
        #         # parametresiyle kullanmak zorundayız.
        #         return ChatOpenAI(
        #             base_url="https://api.groq.com/openai/v1",
        #             api_key=Config.GROQ_API_KEY,
        #             model="llama-3.1-8b-instant",
        #             temperature=0.0,
        #             dont_force_structured_output=True
        #         )
        #     except ImportError as e:
        #         logger.error(f"ChatOpenAI (browser-use) yüklenemedi: {e}")
                
        # A local model must be explicitly configured/discovered by the registry;
        # do not silently assume a nonexistent model tag.
        try:
            from browser_use.llm.ollama.chat import ChatOllama
            logger.warning("BrowserAgent: Bulut API bulunamadı; yerel Ollama için qwen3:latest deneniyor.")
            return ChatOllama(
                model=os.getenv("BROWSER_OLLAMA_MODEL", "qwen3:latest"),
                ollama_options={'num_ctx': 32768}
            )
        except ImportError as e:
            logger.error(f"ChatOllama (browser-use) yüklenemedi: {e}")
            return None

    async def _run_agent(self, task: str):
        keys = []
        is_native_gemini = False
        
        if Config.BROWSER_USE_GEMINI_API_KEY:
            keys = [Config.BROWSER_USE_GEMINI_API_KEY.strip()]
            is_native_gemini = True
        elif Config.OPENROUTER_API_KEY:
            keys = [k.strip() for k in Config.OPENROUTER_API_KEY.split(",") if k.strip()]
            import random
            random.shuffle(keys)
            
        if not keys:
            keys = [None] # Use default self.llm if no keys
            
        try:
            from browser_use import Browser, Agent

            browser = Browser(
                keep_alive=False,
                use_cloud=False,
                headless=os.getenv("BROWSER_HEADLESS", "true").lower() == "true",
            )
            task_with_rule = task
            
            for idx, key in enumerate(keys):
                if key and is_native_gemini:
                    logger.info(f"BrowserAgent: Native Gemini denemesi (Key {idx+1}/{len(keys)})")
                    from langchain_google_genai import ChatGoogleGenerativeAI
                    current_llm = ChatGoogleGenerativeAI(
                        model="gemini-2.0-flash-exp",
                        api_key=key,
                        temperature=0.0
                    )
                elif key and not is_native_gemini:
                    logger.info(f"BrowserAgent: OpenRouter denemesi (Key {idx+1}/{len(keys)})")
                    from browser_use.llm.openai.chat import ChatOpenAI
                    current_llm = ChatOpenAI(
                        base_url="https://openrouter.ai/api/v1",
                        api_key=key,
                        model="google/gemini-3.6-flash",
                        temperature=0.0,
                        max_retries=10
                    )
                else:
                    current_llm = self.llm
                    
                if not current_llm:
                    return "Hata: Browser Agent için LLM yapılandırılamadı."
                    
                agent = Agent(task=task_with_rule, llm=current_llm, browser=browser)
                result = await agent.run()
                
                final_res = None
                if hasattr(result, "final_result"):
                    final_res = result.final_result()
                else:
                    final_res = str(result)
                    
                if final_res is not None:
                    return str(final_res) # Ensure it's always a string
                    
                logger.warning(f"BrowserAgent: Görev tamamlanamadı (Kota/Kredi hatası olabilir). Diğer anahtara geçiliyor...")
                
            return "Hata: Görev tamamlanamadı veya tüm API anahtarlarının kredisi tükendi."
        except Exception as e:
            logger.error(f"BrowserAgent hatası: {e}")
            return f"Browser Agent hatası: {str(e)}"
            
    def run_sync(self, task: str):
        """Senkron ortamlardan asenkron browser-use çağırmak için. 
        Otonom ajanın işi bitene kadar bekler ve sonucu döndürür."""
        try:
            return asyncio.run(self._run_agent(task))
        except Exception as e:
            logger.error(f"BrowserAgent senkron çalışma hatası: {e}")
            return f"Browser Agent hatası: {e}"
