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

class PersonaManager:
    @staticmethod
    def _load_personas() -> List[Dict]:
        if not os.path.exists(PERSONAS_FILE):
            return []
        try:
            with open(PERSONAS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []

    @staticmethod
    def _save_personas(personas: List[Dict]):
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
