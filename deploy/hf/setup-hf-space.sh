#!/usr/bin/env bash
# Lumina → Hugging Face Spaces hazırlama scripti
# Kullanım:
#   1. HF'de yeni Space oluştur (Docker SDK, private)
#   2. Space'in git repo'sunu clone et:  git clone https://huggingface.co/spaces/USER/Lumina
#   3. Bu scripti çalıştır:  bash deploy/hf/setup-hf-space.sh /path/to/hf-space-repo
#   4. Repo'ya push et:  cd /path/to/hf-space-repo && git add . && git commit -m "init" && git push

set -euo pipefail

DEST="${1:-.}"
SRC="$(cd "$(dirname "$0")/../.." && pwd)"

echo "Kaynak: $SRC"
echo "Hedef : $DEST"

# 1. Uygulama dosyalarını kopyala
cp "$SRC/app.py" "$DEST/app.py"
cp "$SRC/main.py" "$DEST/main.py"
cp -r "$SRC/llm_manager" "$DEST/llm_manager"

# 2. HF'e özel Dockerfile + requirements + README
cp "$(dirname "$0")/Dockerfile.hf" "$DEST/Dockerfile"
cp "$(dirname "$0")/requirements-hf.txt" "$DEST/requirements.txt"
cp "$(dirname "$0")/README.md" "$DEST/README.md"

# 3. .env şablonu
if [ ! -f "$DEST/.env" ]; then
  cp "$(dirname "$0")/.env.example" "$DEST/.env"
  echo "⚠️  $DEST/.env oluşturuldu — İÇİNE GERÇEK ANAHTARLARI GİR."
else
  echo "✓ $DEST/.env zaten var, korundu."
fi

# 4. Gerekli dizinler
mkdir -p "$DEST/mem0_db" "$DEST/rag_vectorstore" "$DEST/logs"

cat << 'DONE'

✅ HF Space repo'su hazır!

Sonraki adımlar:
  1. .env dosyasını düzenle (gerçek API anahtarlarını gir)
  2. HF Space'te varsa "Repository secrets" yoksa .env'i commit ETME — HF Spaces
     repository secrets özelliği için .env'i ayrıca ekleyebilirsin.
  3. git add . && git commit -m "Lumina backend" && git push
  4. Space build olur, URL: https://huggingface.co/spaces/USER/NAME

Güvenlik: .env dosyasını .gitignore'a eklemeyi unutma:
  echo ".env" >> "$DEST/.gitignore"
DONE
