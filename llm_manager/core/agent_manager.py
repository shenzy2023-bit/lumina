"""
Lumina Autonomous Agent Engine (Agent Mode).
Provides deep reasoning, multi-step planning, automated web research,
and structured execution without requiring heavy browser binaries or crashing on serverless.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Callable, Awaitable, Optional

from duckduckgo_search import DDGS

from llm_manager.core.web_research import classify_query, bounded_search_query

logger = logging.getLogger(__name__)


class AgentManager:
    _instance: Optional[AgentManager] = None

    @classmethod
    def get_instance(cls) -> AgentManager:
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    async def prepare_agent_context(
        self,
        request: Any,
        dict_messages: list,
        status_callback: Optional[Callable[[str], Awaitable[None]]] = None,
    ) -> dict[str, Any]:
        """
        Analyze the task, perform autonomous research if required, and augment the prompt.
        """
        last_user_msg = next((m for m in reversed(dict_messages) if m.get("role") == "user"), None)
        user_text = ""
        if last_user_msg:
            if isinstance(last_user_msg.get("content"), str):
                user_text = last_user_msg["content"]
            elif isinstance(last_user_msg.get("content"), list):
                # Vision/multimodal list
                for part in last_user_msg["content"]:
                    if isinstance(part, dict) and part.get("type") == "text":
                        user_text += part.get("text", "") + " "
        
        user_text = user_text.strip()
        metadata: dict[str, Any] = {
            "agent_mode": True,
            "sources": [],
            "web_research": {"performed": False, "sources_count": 0},
            "steps": ["Görev Analiz Edildi", "Otonom Planlama"],
        }

        if status_callback:
            await status_callback("🤖 Ajan Modu devrede: Görev analiz ediliyor ve planlama yapılıyor...")

        # Autonomous web search determination
        decision = classify_query(user_text, explicit_web_search=getattr(request, "web_search", False))
        needs_search = decision.should_search
        if not needs_search and len(user_text) > 15 and decision.reason != "casual_message":
            # Proactive research for queries that benefit from fact verification / live info
            needs_search = True

        if needs_search and user_text:
            if status_callback:
                await status_callback("🌐 Ajan Modu: Güncel bilgi kaynakları taranıyor...")

            search_query = bounded_search_query(user_text, limit=300)
            try:
                loop = asyncio.get_running_loop()
                def _do_search():
                    with DDGS() as ddgs:
                        return list(ddgs.text(search_query, max_results=4))

                results = await loop.run_in_executor(None, _do_search)
                if results:
                    search_context = "\n\n[AJAN MODU: DIŞ BİLGİ VE ARAŞTIRMA VERİLERİ]\n"
                    for idx, r in enumerate(results, 1):
                        title = r.get("title", "")
                        body = r.get("body", "")
                        href = r.get("href", "")
                        search_context += f"{idx}. Başlık: {title}\nÖzet: {body}\nKaynak: {href}\n\n"

                    metadata["sources"] = [
                        {"title": r.get("title", ""), "url": r.get("href", "")}
                        for r in results
                        if r.get("href")
                    ]
                    metadata["web_research"]["performed"] = True
                    metadata["web_research"]["sources_count"] = len(metadata["sources"])
                    metadata["steps"].append("Web Araştırması Tamamlandı")

                    if last_user_msg and isinstance(last_user_msg.get("content"), str):
                        last_user_msg["content"] = f"{last_user_msg['content']}\n\n{search_context}"
            except Exception as e:
                logger.warning("AgentManager web search error: %s", e)
                metadata["web_research"]["error"] = str(e)

        # Inject Agent Operational System Frame
        agent_system_prompt = (
            "[AJAN MODU - LUMINA OTONOM UZMAN AJAN]\n"
            "Sen Lumina'nın Otonom Ajanısın (Agent Mode). Kullanıcının verdiği görevi sıradan yüzeysel bir cevap yerine, "
            "baştan sona organize, eksiksiz, analitik ve yüksek nitelikli bir profesyonel gibi çözersin.\n\n"
            "ÇALIŞMA DİSİPLİNİ:\n"
            "1. Hedef ve Kapsam: İstenen sonucu ve gereksinimleri net belirle.\n"
            "2. Analitik Derinlik: Varsa sağlanan araştırma verilerini ve gerçekleri tarafsızca değerlendir.\n"
            "3. Aksiyon Planı: Çözümü uygulanabilir adımlara ve net parçalara böl.\n"
            "4. Eksiksiz Çıktı: Kullanıcının başka bir şeye ihtiyaç duymayacağı tam ve doğrudan nihai sonucu sun.\n\n"
            "YAPILANDIRMA:\n"
            "- 🎯 **Hedef & Görev Özeti**\n"
            "- 🔍 **Temel Analiz & Bulgular**\n"
            "- 📋 **Adım Adım Çözüm / Uygulama**\n"
            "- 💡 **Nihai Tavsiye & Sonuç**"
        )
        dict_messages.insert(0, {"role": "system", "content": agent_system_prompt})

        if status_callback:
            await status_callback("⚡ Ajan Modu: Analiz sentezlenip nihai aksiyon raporu üretiliyor...")

        return metadata

    async def run(self, request: Any, dict_messages: list, router: Any) -> str:
        """Execute full agent flow synchronously/blocking for non-stream /api/chat."""
        await self.prepare_agent_context(request, dict_messages)
        loop = asyncio.get_running_loop()
        response = await loop.run_in_executor(
            None,
            lambda: router.generate(
                messages=dict_messages,
                model_name=request.model_name,
                max_new_tokens=request.max_tokens,
                temperature=request.temperature or 0.7,
            ),
        )
        return response
