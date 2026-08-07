# 🧠 Lumina — Local AI Assistant Platform

> **Çok motorlu, akıllı belleğe sahip, ajan destekli yerel ve bulut LLM yönetim platformu.**

[![Backend CI](https://github.com/your-username/lumina/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/your-username/lumina/actions)
[![Frontend CI](https://github.com/your-username/lumina/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/your-username/lumina/actions)
[![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-blue.svg)](https://python.org)
[![Next.js 14](https://img.shields.io/badge/Next.js-14-black.svg)](https://nextjs.org)

---

## ✨ Özellikler

| Özellik | Açıklama |
|---------|---------|
| 🔀 **Çok Motorlu Router** | HuggingFace, AirLLM, Ollama, Gemini, Groq, Anthropic, OpenRouter tek çatı altında |
| ⚡ **SSE Streaming** | Token-by-token gerçek zamanlı yanıt akışı |
| 🧠 **Akıllı Bellek (Mem0)** | Qdrant tabanlı kalıcı konuşma belleği |
| 📚 **RAG Pipeline** | Doküman yükle → chunk → embed → vektör DB → otomatik retrieval |
| 🌐 **Web Araması** | DuckDuckGo + Crawl4AI ile derin web içeriği entegrasyonu |
| 🤖 **Browser Agent** | browser-use ile otonom web gezgin ajan |
| 💻 **Open Interpreter** | Yerel Python kodu güvenli çalıştırma |
| 🎤 **STT/TTS** | Whisper ile ses tanıma, edge-tts ile Türkçe ses sentezi |
| 📊 **Sistem Monitörü** | CPU/RAM/GPU gerçek zamanlı izleme |
| 🎬 **YouTube Özetleyici** | Video altyazısını otomatik çekip özetleme |
| 📄 **PDF Reader** | Doküman içeriğini otomatik analiz etme |
| ✍️ **Humanizer** | AI kalıplarını temizleyip doğal metin üretme |
| 🔀 **Model Karşılaştırma** | İki modeli yan yana aynı prompt ile test etme |

---

## 🚀 Hızlı Başlangıç

### Gereksinimler

- Python 3.11+
- Node.js 20+
- [Ollama](https://ollama.ai) (yerel modeller için)
- CUDA (GPU hızlandırma için, isteğe bağlı)

### 1. Kurulum

```bash
git clone https://github.com/your-username/lumina.git
cd lumina

# Python bağımlılıkları
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # Linux/macOS
pip install -r requirements.txt

# Frontend bağımlılıkları
cd frontend && npm install && cd ..
```

### 2. Yapılandırma

```bash
# .env.example'dan kopyala
copy .env.example .env    # Windows
# cp .env.example .env    # Linux/macOS

# .env dosyasını düzenle ve API anahtarlarını ekle
notepad .env
```

> ⚠️ **Güvenlik:** `.env` ve `settings.json` dosyalarını **asla** Git'e commit etmeyin. `.gitignore` bu dosyaları otomatik olarak dışlar.

### 3. Çalıştırma

```bash
# Backend (Terminal 1)
.venv\Scripts\activate
python app.py

# Frontend (Terminal 2)
cd frontend
npm run dev
```

Tarayıcıda `http://localhost:3000` adresini açın.

---

## 🔌 API Dokümantasyonu

Backend başlatıldıktan sonra `http://localhost:8019/docs` adresinde Swagger UI mevcuttur.

### Önemli Endpointler

| Method | Endpoint | Açıklama |
|--------|----------|---------|
| `POST` | `/api/chat` | Standart chat (bloklamalı) |
| `POST` | `/api/chat/stream` | SSE streaming chat |
| `GET` | `/api/models` | Kullanılabilir modeller |
| `GET` | `/api/system/stats` | CPU/RAM/GPU istatistikleri |
| `GET` | `/api/model/status` | Yüklü model durumu |
| `POST` | `/api/rag/upload` | RAG doküman yükleme |
| `GET` | `/api/rag/documents` | Yüklü dokümanlar listesi |
| `DELETE` | `/api/rag/documents/{id}` | Doküman silme |
| `POST` | `/api/stt` | Ses → Metin (Whisper) |
| `POST` | `/api/tts` | Metin → Ses (edge-tts) |
| `GET` | `/api/settings` | Ayarları getir |
| `POST` | `/api/settings` | Ayarları kaydet |

---

## 🐳 Docker ile Çalıştırma

```bash
# .env dosyasını oluştur (API anahtarlarını ekle)
copy .env.example .env

# Tüm servisleri başlat
docker-compose up -d

# Logları görüntüle
docker-compose logs -f backend
```

---

## 🏗️ Mimari

```
lumina/
├── app.py                    # FastAPI ana uygulama (v2.0)
├── llm_manager/
│   ├── config.py             # Yapılandırma yönetimi
│   ├── core/
│   │   ├── model_registry.py # Model tarama ve kayıt
│   │   ├── router.py         # Motor yönlendirme
│   │   ├── session_manager.py# SQLite oturum yönetimi
│   │   ├── mem0_manager.py   # Kalıcı bellek (Qdrant)
│   │   ├── rag_manager.py    # RAG pipeline
│   │   ├── browser_agent.py  # browser-use otomasyon ajan
│   │   ├── interpreter_agent.py # Open Interpreter
│   │   ├── crawler_manager.py # Crawl4AI web tarayıcı
│   │   └── system_monitor.py # CPU/RAM/GPU monitör
│   └── engines/
│       ├── base_engine.py    # Soyut motor arayüzü
│       ├── hf_engine.py      # HuggingFace Transformers
│       ├── airllm_engine.py  # AirLLM (büyük modeller)
│       ├── ollama_native_engine.py # Ollama GGUF
│       ├── gemini_engine.py  # Google Gemini API
│       ├── groq_engine.py    # Groq API
│       ├── anthropic_engine.py # Anthropic Claude API
│       └── openrouter_engine.py # OpenRouter (340+ model)
└── frontend/                 # Next.js 14 + TypeScript UI
```

---

## 🤝 Katkıda Bulunma

1. Fork et
2. Feature branch oluştur (`git checkout -b feature/harika-ozellik`)
3. Değişikliklerini commit et (`git commit -m 'feat: harika özellik eklendi'`)
4. Push et (`git push origin feature/harika-ozellik`)
5. Pull Request aç

Lütfen [CONTRIBUTING.md](CONTRIBUTING.md) dosyasını okuyun.

---

## 📄 Lisans

MIT License — Detaylar için [LICENSE](LICENSE) dosyasına bakın.
