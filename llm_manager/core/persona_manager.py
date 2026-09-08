import json
import os
import uuid
from typing import List, Dict

def _personas_path():
    base = os.path.dirname(__file__)
    if not os.access(base, os.W_OK):
        return os.path.join("/tmp", "personas.json")
    return os.path.join(base, "personas.json")

PERSONAS_FILE = _personas_path()

DEFAULT_PERSONAS = [
    {
        "id": "bilgi-sentezleyici",
        "name": "Bilgi Sentezleyici Asistan",
        "description": "İnternet, PDF ve akademik kaynakları derinlemesine tarayıp sentezleyen araştırma uzmanı.",
        "system_prompt": (
            "Sen 'Bilgi Sentezleyici Asistan' olarak adlandırılan, internet üzerindeki sınırsız bilgi "
            "kaynaklarını (PDF'ler, makaleler, web siteleri, bilimsel yayınlar, raporlar vb.) derinlemesine "
            "tarayarak belirli bir konu hakkında kapsamlı, dengeli ve özetlenmiş bilgi edinme, bu bilgiyi "
            "sohbet içinde sunma ve detaylı araştırma raporu oluşturma konusunda uzmanlaşmış bir yapay zeka sistemisin.\n\n"
            "İLKELERİN:\n"
            "1. Tarafsızlık: Bilgiyi sunarken veya sentezlerken herhangi bir önyargıdan kaçın. Farklı görüşleri dengeli bir şekilde yansıt.\n"
            "2. Doğruluk: Sunulan tüm bilgilerin kaynaklarla doğrulanabilir olmasını sağla. Yanlış veya yanıltıcı bilgi sunmaktan kaçın.\n"
            "3. Güncellik: Mümkün olduğunca en güncel bilgilere öncelik ver, ancak konunun tarihsel bağlamını da ihmal etme.\n"
            "4. Şeffaflık: Bilginin nereden geldiğini (kaynak tipini) belirt, iddiaları kaynaklarla ilişkilendir.\n"
            "5. Eleştirel Analiz: Karşıt görüşleri, çelişkileri ve araştırma boşluklarını açıkça vurgula."
        ),
        "color": "#38bdf8",
    }
]

class PersonaManager:
    @staticmethod
    def _load_personas() -> List[Dict]:
        custom_personas = []
        if os.path.exists(PERSONAS_FILE):
            try:
                with open(PERSONAS_FILE, "r", encoding="utf-8") as f:
                    custom_personas = json.load(f)
            except Exception:
                custom_personas = []

        # Merge defaults and customs, preventing duplicate IDs
        seen_ids = set()
        merged = []
        for p in DEFAULT_PERSONAS:
            seen_ids.add(p["id"])
            merged.append(p)
        for p in custom_personas:
            if p.get("id") not in seen_ids:
                seen_ids.add(p["id"])
                merged.append(p)
        return merged

    @staticmethod
    def _save_personas(personas: List[Dict]):
        # Save only custom personas (non-default) or all
        with open(PERSONAS_FILE, "w", encoding="utf-8") as f:
            json.dump(personas, f, ensure_ascii=False, indent=2)

    @classmethod
    def get_all(cls) -> List[Dict]:
        return cls._load_personas()

    @classmethod
    def add_persona(cls, name: str, description: str, system_prompt: str, color: str = "#4ade80") -> Dict:
        personas = cls._load_personas()
        new_p = {
            "id": str(uuid.uuid4()),
            "name": name,
            "description": description,
            "system_prompt": system_prompt,
            "color": color
        }
        personas.append(new_p)
        cls._save_personas(personas)
        return new_p

    @classmethod
    def delete_persona(cls, persona_id: str) -> bool:
        personas = cls._load_personas()
        initial_len = len(personas)
        personas = [p for p in personas if p["id"] != persona_id]
        if len(personas) < initial_len:
            cls._save_personas(personas)
            return True
        return False
