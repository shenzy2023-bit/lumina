# ─── Build Stage ──────────────────────────────────────────────────────────────
FROM python:3.11-slim AS backend-build

WORKDIR /app

# System deps for audio/ML
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    git \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# ─── Runtime Stage ────────────────────────────────────────────────────────────
FROM python:3.11-slim AS runtime

WORKDIR /app

# Runtime system deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy installed packages from build stage
COPY --from=backend-build /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages
COPY --from=backend-build /usr/local/bin /usr/local/bin

# Copy application source
COPY llm_manager/ ./llm_manager/
COPY app.py main.py ./
# COPY static/ ./static/

# Create required directories
RUN mkdir -p static rag_vectorstore mem0_db logs

# Default environment (override with docker-compose or -e flags)
ENV HOST=0.0.0.0
ENV PORT=8019
ENV PYTHONIOENCODING=utf-8
ENV PYTHONUTF8=1

EXPOSE 8019

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:8019/health || exit 1

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8019", "--workers", "4"]
