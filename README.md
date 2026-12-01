<div align="center">

# 🍊 Lumina

**Çok sağlayıcılı, gizlilik öncelikli yapay zekâ çalışma istasyonu.**

Sohbet · Derin araştırma · Yapay Zekâ Konseyi · Proje çalışma alanı · RAG · Uzun vadeli hafıza · Ses

[![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.100%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![Qdrant](https://img.shields.io/badge/Qdrant-Vector_DB-DC244C)](https://qdrant.tech)
[![Lisans](https://img.shields.io/badge/Lisans-MIT-green)](LICENSE)

</div>

---

## Lumina nedir?

Lumina, birden fazla büyük dil modeli sağlayıcısını **tek bir arayüzde** birleştiren, açık kaynak bir yapay zekâ çalışma istasyonudur. Amaç yalnızca "sohbet etmek" değil; araştırmak, karşılaştırmak, hatırlamak ve üretmek için tutarlı bir çalışma ortamı sunmaktır.

Sohbetlerin **kullanıcıya ait** kalması tasarımın merkezindedir: her satır Supabase'de Row Level Security ile korunur, hafıza ve belgeler kullanıcı adına ayrıştırılır, sağlayıcı anahtarları diske yazılmaz.

> **Durum:** Bu proje aktif olarak üretimde kullanılmıyor; teknik referans ve öğrenme amacıyla açık kaynak olarak yayınlanıyor. Kod tabanı üretim kalitesini hedefler: 68 backend testi, tip kontrolü, build ve güvenlik taraması CI'da çalışır.

---

## Öne çıkanlar

| | Yetenek | Ne yapar |
|---|---|---|
| 🔀 | **Çok sağlayıcılı yönlendirme** | Gemini, Anthropic, Groq, OpenRouter ve yerel Ollama'yı tek API üzerinden yönlendirir. Anahtar havuzu; kota düşen anahtarı soğumaya alıp bir sonrakine geçer. |
| ⚡ | **Gerçek zamanlı akış** | Server-Sent Events ile token bazlı akış; proxy katmanı bilinçli olarak akışı bozmadan iletir. |
| 🔬 | **Derin araştırma** | Konuyu alt sorgulara böler, web + Wikipedia + PDF kaynaklarını tarar, iki aşamada (dosya → rapor) sentezler. |
| 🏛️ | **Yapay Zekâ Konseyi** | Aynı soruyu farklı rollerdeki (Karşıt, İlke, Fırsat, Dışarıdan, Uygulayıcı) modellere sorar; bir "yargıç" model sentezler. |
| 📚 | **RAG** | Belgeyi parçalayıp Qdrant üzerinde hibrit (dense + BM25, RRF füzyonu) arama yapar; alıntı döndürür. |
| 🧠 | **Uzun vadeli hafıza** | Mem0 üzerinden yalnızca kalıcı değeri olan bilgileri çıkarır; kullanıcı hafızayı listeleyip silebilir. |
| 🗂️ | **Proje çalışma alanı** | Proje bazlı talimatlar, bağlı oturumlar ve kaydedilebilir çıktılar (not, brief, kontrol listesi, tablo, araştırma, karar). |
| 🎭 | **Personalar** | Sisteme özel rol ve talimatlarla karakter tanımlama. |
| 🎙️ | **Ses** | LiveKit/Pipecat tabanlı gerçek zamanlı sesli asistan + düşük bellekli kurulumlar için HTTP ses akışı, Groq Whisper ile STT, edge-tts ile TTS. |
| 📄 | **Belge analizi** | PDF metin çıkarımı, CSV/XLSX istatistiksel özeti. |
| 🔗 | **Paylaşılabilir oturumlar** | TTL'li public link; okuma yalnızca `SECURITY DEFINER` bir fonksiyon üzerinden. |
| 🛡️ | **Yönetici paneli** | Sistem metrikleri, model durumu, log görüntüleme — ayrı yönetici anahtarıyla. |

---

## Mimari

```mermaid
flowchart LR
    subgraph Tarayıcı
        UI[Next.js 15 · React 18<br/>Zustand · Tailwind · Mermaid]
    end

    subgraph Vercel
        PROXY["/api/[...path]<br/>akışı koruyan proxy"]
        API[FastAPI<br/>serverless function]
    end

    subgraph Sağlayıcılar
        G[Gemini]
        A[Anthropic]
        R[OpenRouter]
        Q[Groq]
        O[Ollama]
    end

    subgraph Veri
        SB[(Supabase<br/>Postgres + RLS)]
        QD[(Qdrant<br/>vektör)]
    end

    UI --> PROXY --> API
    API --> G & A & R & Q & O
    API --> SB
    API --> QD
    API -. SSRF korumalı .-> WEB[Web / PDF kaynakları]
```

### İstek yaşam döngüsü (sohbet)

```mermaid
sequenceDiagram
    participant U as Kullanıcı
    participant N as Next.js proxy
    participant F as FastAPI
    participant M as Sağlayıcı
    participant D as Supabase

    U->>N: POST /api/chat/stream (Bearer token)
    N->>F: aynı gövde + başlıklar
    F->>F: JWT doğrula → kimlik
    F->>F: RAG + Mem0 + URL kazıma + oto tetikleyiciler
    F->>M: istem gönder (anahtar havuzundan)
    M-->>F: token akışı
    F-->>N: SSE: {chunk} …
    F->>D: oturum + run kaydı (RLS)
    F-->>U: SSE: {done, session_id, sources}
```

### Katmanlar

| Katman | Sorumluluk |
|---|---|
| `frontend/` | Next.js App Router; sohbet, çalışma alanı, admin, paylaşım sayfaları; API proxy |
| `app.py` | HTTP sözleşmesi, kimlik çözümleme, içerik hazırlama, SSE üretimi |
| `llm_manager/core/` | İş mantığı: yönlendirme, hafıza, RAG, araştırma, konsey, oturum, güvenlik yardımcıları |
| `llm_manager/engines/` | Sağlayıcı adaptörleri (her biri tek bir SDK'yı sarar) |
| `supabase_*.sql` | Veritabanı şeması, RLS politikaları ve migration'lar |

---

## Teknoloji yığını

<table>
<tr><td><b>Frontend</b></td><td>
Next.js 15 (App Router) · React 18 · TypeScript 5 · Tailwind CSS · Zustand · Framer Motion · Radix UI · Nuqs · Lucide · Sonner · Mermaid · KaTeX · react-markdown
</td></tr>
<tr><td><b>Backend</b></td><td>
Python 3.12 · FastAPI · Pydantic v2 · slowapi · httpx · PyPDF2 · pandas · edge-tts · LiveKit/Pipecat
</td></tr>
<tr><td><b>Veri</b></td><td>
Supabase (PostgreSQL + Auth + RLS) · Qdrant (RAG, Mem0, semantik önbellek)
</td></tr>
<tr><td><b>Model sağlayıcıları</b></td><td>
Google Gemini · Anthropic Claude · Groq · OpenRouter · Ollama (yerel)
</td></tr>
<tr><td><b>Dağıtım</b></td><td>
Vercel (frontend + serverless backend) · Docker Compose · Nginx / Caddy · Oracle Cloud
</td></tr>
</table>

---

## Hızlı başlangıç

### Gereksinimler

- Python **3.12+** ve `venv`
- Node.js **20+** ve npm
- Bir Supabase projesi (Auth + Postgres)
- En az bir model sağlayıcısı anahtarı (veya yerel Ollama)

### 1) Depoyu alın

```bash
git clone https://github.com/shenzy2023-bit/lumina.git
cd lumina
```

### 2) Backend

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cp .env.example .env          # değerleri doldurun
.venv/bin/uvicorn app:app --host 127.0.0.1 --port 8019 --reload
```

Sağlık kontrolü: <http://127.0.0.1:8019/health>

### 3) Veritabanı şeması

Supabase panosunda **SQL Editor**'de sırasıyla çalıştırın:

1. `supabase_setup.sql` — tablolar, indeksler, tetikleyiciler ve RLS politikaları
2. `supabase_migrations/` altındaki dosyalar — sürüm yükseltmeleri

### 4) Frontend

```bash
cd frontend
npm ci
cp .env.example .env.local    # değerleri doldurun
BACKEND_URL=http://127.0.0.1:8019 npm run dev
```

<http://localhost:3000> adresinde açılır.

> **Not:** Yerel port `8000` başka bir servis tarafından kullanılıyorsa backend'i `8019` üzerinde çalıştırın ve `BACKEND_URL` ile eşleştirin.

---

## Ortam değişkenleri

Tüm sırlar **yalnızca** ortam değişkenlerinden okunur; hiçbiri diske yazılmaz.

### Backend (`.env`)

| Değişken | Zorunlu | Açıklama |
|---|:---:|---|
| `GEMINI_API_KEY` | ➖ | Virgülle ayrılmış liste destekler (anahtar havuzu) |
| `ANTHROPIC_API_KEY` | ➖ | Claude modelleri |
| `GROQ_API_KEY` | ➖ | Yüksek hızlı çıkarım + Whisper STT |
| `OPENROUTER_API_KEY` | ➖ | Çoklu model geçidi |
| `OLLAMA_HOST` | ➖ | Yerel modeller için (varsayılan `http://127.0.0.1:11434`) |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase proje adresi |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✅ | Supabase publishable (anon) anahtarı — RLS ile korunur |
| `QDRANT_URL` / `QDRANT_API_KEY` | ➖ | RAG, Mem0 ve semantik önbellek |
| `ADMIN_SECRET_KEY` | ✅* | Yönetici uçları için uzun rastgele değer (*admin paneli kullanılacaksa) |
| `CORS_ORIGINS` | ➖ | Virgülle ayrılmış origin listesi; boşsa CORS başlığı gönderilmez |
| `LOW_MEMORY_MODE` | ➖ | `true` → ağır bileşenler (RAG, tarayıcı, önbellek) devre dışı |
| `ENABLE_CODE_EXECUTION` | ➖ | `true` → kod sandbox ucu açılır (yönetici anahtarı zorunlu) |
| `ANON_DAILY_LIMIT` | ➖ | Anonim kullanıcı için günlük LLM isteği (varsayılan 40) |
| `ANON_DAILY_AUX_LIMIT` | ➖ | Anonim STT/iyileştirme kotası (varsayılan 20) |
| `TRUSTED_PROXY_HOPS` | ➖ | Kaç güvenilir ters proxy var (varsayılan 0 = XFF'e güvenme) |
| `MAX_PDF_PAGES` | ➖ | PDF işlemede sayfa sınırı (varsayılan 300) |

### Frontend (`frontend/.env.local`)

| Değişken | Açıklama |
|---|---|
| `BACKEND_URL` | FastAPI adresi (proxy hedefi) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase proje adresi |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable anahtarı |

> ⚠️ `SUPABASE_SERVICE_ROLE_KEY` bu projede **kullanılmaz**. Yetkilendirme her zaman kullanıcı tokenı + RLS ile yapılır.

---

## API referansı

Tüm uçlar `/api` altındadır. Kimlik, `Authorization: Bearer <supabase_access_token>` başlığıyla taşınır.

### Sohbet ve üretim

| Yöntem | Yol | Açıklama |
|---|---|---|
| `POST` | `/api/chat` | Tek seferlik yanıt |
| `POST` | `/api/chat/stream` | SSE ile akış |
| `POST` | `/api/research/expand` | Derin araştırma raporunu genişletme |
| `POST` | `/api/title` | Oturum başlığı üretimi |
| `POST` | `/api/prompt/enhance` | İstem iyileştirme |
| `POST` | `/api/analyze/pdf` | PDF metin çıkarımı |
| `POST` | `/api/analyze/spreadsheet` | CSV/XLSX özeti |
| `POST` | `/api/stt` · `/api/tts` | Konuşma→metin, metin→konuşma |

### Veri ve çalışma alanı

| Yöntem | Yol | Açıklama |
|---|---|---|
| `GET` | `/api/models` | Kullanılabilir modeller |
| `GET` | `/api/sessions` | Oturum listesi |
| `GET` | `/api/sessions/{id}/runs` | Oturum mesajları |
| `POST` | `/api/sessions/{id}/share` | Paylaşım linki üret |
| `GET` | `/api/sessions/shared/{public_id}` | Paylaşılan oturumu oku (TTL) |
| `GET/POST` | `/api/projects` | Proje listesi / oluşturma |
| `GET/POST` | `/api/projects/{id}/artifacts` | Çıktılar |
| `GET/PUT` | `/api/workspace/memory-settings` | Hafıza tercihleri |
| `POST` | `/api/rag/upload` | Belge yükle (RAG) |

### Yönetim (yalnızca `X-Admin-Key`)

| Yöntem | Yol | Açıklama |
|---|---|---|
| `GET/POST` | `/api/settings` | Yapılandırma |
| `GET` | `/api/admin/metrics` | Sistem metrikleri |
| `GET` | `/api/logs` | Son log satırları |
| `POST/DELETE` | `/api/personas` | Persona yönetimi |
| `POST` | `/api/code/run` | Python sandbox (varsayılan kapalı) |

---

## Güvenlik modeli

Lumina "gizlilik öncelikli" iddiasını kodla destekler:

- **Satır düzeyi güvenlik.** `sessions`, `runs`, `analytics_logs`, proje ve çıktı tabloları RLS ile korunur; anon rolü hiçbirine erişemez.
- **Kimlik asla gövdeden alınmaz.** Kullanıcı kimliği Supabase Auth API'siyle doğrulanmış JWT'den gelir; imzasız payload'a güvenilmez.
- **Sırlar diske yazılmaz.** Sağlayıcı anahtarları yalnızca ortam değişkeninden okunur; `settings.json` sır içermez.
- **XSS savunması.** Markdown `rehype-sanitize` ile temizlenir, mermaid `strict` modda çalışır ve SVG çıktısı DOMPurify'dan geçer, hiçbir yerde kaçışsız `innerHTML` kullanılmaz.
- **SSRF koruması.** Kullanıcı kaynaklı URL'ler DNS çözümlemesiyle doğrulanır; private/loopback/link-local hedefler ve iç ağa yönlendirmeler reddedilir.
- **Kota ve hız sınırı.** Kullanıcı başına ve anonim IP başına günlük kota; auth uçlarında ayrı sıkı limit.
- **Tarayıcı sertleştirme.** CSP, HSTS, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
- **Yönetici anahtarı** yalnızca bellekte tutulur, kalıcı depoya yazılmaz.

Bir güvenlik açığı bulursanız lütfen [SECURITY.md](SECURITY.md) dosyasındaki süreci izleyin.

---

## Test ve kalite

```bash
# Backend testleri (68 test)
PYTHONPATH=. .venv/bin/pytest tests_backend -q

# Lint (CI ile aynı seçim)
ruff check llm_manager/ app.py --select E9,F --ignore F401,F541,F811

# Tip kontrolü + build
cd frontend && npm run typecheck && npm run lint && npm run build
```

CI (GitHub Actions) her push'ta şunları çalıştırır: backend testleri, ruff, bandit, pip-audit, güvenlik regresyon testleri, ESLint, tip kontrolü, build, `npm audit` ve DOM sink koruması.

Uçtan uca testler `tests_e2e/` altındadır (Playwright).

---

## Proje yapısı

```
lumina/
├── app.py                      # FastAPI uygulaması ve HTTP sözleşmesi
├── llm_manager/
│   ├── core/                   # Yönlendirme, hafıza, RAG, araştırma, konsey, güvenlik
│   └── engines/                # Sağlayıcı adaptörleri
├── frontend/                   # Next.js 15 uygulaması
│   └── src/
│       ├── app/                # Sayfalar + API proxy
│       ├── components/         # Sohbet, çalışma alanı, arayüz bileşenleri
│       ├── hooks/  store.ts    # Durum ve akış yönetimi
│       └── lib/                # Yardımcılar (admin oturumu, auth başlıkları)
├── supabase_setup.sql          # Şema + RLS
├── supabase_migrations/        # Sürüm migration'ları
├── tests_backend/              # pytest
├── tests_e2e/                  # Playwright
├── docs/                       # Dağıtım ve mimari notları
└── docker-compose.yml          # Self-host
```

---

## Dağıtım

| Ortam | Yöntem |
|---|---|
| **Vercel** | Frontend ve FastAPI aynı repodan; `api/index.py` serverless giriş noktası |
| **Docker** | `docker compose up --build` (backend + frontend + nginx) |
| **Oracle Cloud** | Ayrıntılı rehber: [docs/DEPLOYMENT_ORACLE.md](docs/DEPLOYMENT_ORACLE.md) |

> Serverless ortamda yerel disk kalıcı değildir. Kalıcı veri Supabase'de, vektörler Qdrant'ta tutulur.

---

## Bilinen sınırlar

- Kod sandbox'ı varsayılan olarak **kapalıdır** ve açıldığında bile yönetici anahtarı ister; üretimde gerçek izolasyon (ayrı container, `--network none`) önerilir.
- Anonim kota süreç içi sayaç kullanır; çok örnekli dağıtımda dağıtık sayaç (Redis/Supabase) gerekir.
- Semantik önbellek yalnızca kullanıcı kapsamında çalışır ve `LOW_MEMORY_MODE=true` iken devre dışıdır.
- Arayüz Türkçe önceliklidir; i18n altyapısı henüz yoktur.

---

## Katkıda bulunma

1. Depoyu fork'layın ve bir dal açın: `git switch -c feat/kisa-aciklama`
2. Değişikliğinizi testlerle birlikte getirin.
3. Commit mesajları için [Conventional Commits](https://www.conventionalcommits.org/) kullanın.
4. `pytest`, `ruff`, `npm run typecheck` ve `npm run build` yeşil olmadan PR açmayın.

---

## Lisans

[MIT](LICENSE) © 2026 Lumina

Arayüz bileşenlerinin bir kısmı MIT lisanslı [Agno](https://github.com/agno-agi/agno) şablonundan uyarlanmıştır; ilgili lisans `frontend/LICENSE` dosyasındadır.

<div align="center">

**[⬆ Başa dön](#-lumina)**

</div>
