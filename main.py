"""Lumina Application Entrypoint.

Starts the Lumina FastAPI server using Uvicorn.
"""
import os
import uvicorn

if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    host = os.getenv("HOST", "0.0.0.0")
    reload = os.getenv("RELOAD", "false").lower() in {"1", "true", "yes"}
    uvicorn.run("app:app", host=host, port=port, reload=reload)
