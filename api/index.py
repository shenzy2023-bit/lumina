"""Vercel ASGI entrypoint — FastAPI uygulamasını serverless olarak sunar."""
import os
import sys

# Uygulamanın kök dizinini import yoluna ekle
_APP_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _APP_ROOT not in sys.path:
    sys.path.insert(0, _APP_ROOT)

# LOW_MEMORY_MODE her zaman açık (ağır bileşenler yüklenmesin)
os.environ.setdefault("LOW_MEMORY_MODE", "true")
os.environ.setdefault("MAX_ACTIVE_VOICE_BOTS", "0")

from app import app  # noqa: E402

# Vercel Python, `handler` adlı ASGI uygulamasını bekler
handler = app
