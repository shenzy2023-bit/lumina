---
title: Lumina AI
emoji: ✨
colorFrom: blue
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
license: mit
---

# Lumina AI Backend

Lumina AI asistan backend. Bu Space, mobil uygulamanın ihtiyacı olan AI API'yi sağlar.

## Kurulum

1. Bu repo'yu HF Space'inize kopyalayın
2. Space Settings'te **Repository secrets** → `.env` değişkenlerini girin
3. Space otomatik build olur

## Environment Variables

| Değişken | Zorunlu | Açıklama |
|----------|---------|----------|
| `GEMINI_API_KEY` | ✅ | Gemini API anahtarı |
| `GROQ_API_KEY` | ✅ | Groq API anahtarı |
| `OPENROUTER_API_KEY` | ✅ | OpenRouter anahtarı (virgülle birden) |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase proje URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✅ | Supabase publishable key |
| `ADMIN_SECRET_KEY` | ✅ | Uzun rastgele değer |
| `ANTHROPIC_API_KEY` | ❌ | Anthropic anahtarı (opsiyonel) |
| `QDRANT_URL` / `QDRANT_API_KEY` | ❌ | Mem0/Qdrant (opsiyonel) |
