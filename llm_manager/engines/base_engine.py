from abc import ABC, abstractmethod
from typing import Any

class BaseEngine(ABC):
    """
    Tüm dil modeli motorlarının (HF, AirLLM vs.) türemesi gereken soyut taban sınıf.
    Polimorfizm sağlayarak Router'ın motorlardan bağımsız çalışabilmesini sağlar.
    """
    
    def __init__(self, model_path: str):
        self.model_path = model_path
        self.model = None
        self.tokenizer = None
        
    @abstractmethod
    def load_model(self) -> None:
        """
        Modeli ve tokenizer'ı yükler.
        """
        pass
        
    @abstractmethod
    def generate(self, messages: list, max_new_tokens: int = 256, **kwargs) -> str:
        """
        Verilen sohbet geçmişi (messages) için yeni bir metin (asistan yanıtı) üretir.
        messages formatı: [{"role": "user", "content": "..."}, {"role": "assistant", "content": "..."}]
        """
        pass
        
    @abstractmethod
    def unload(self) -> None:
        """
        Modeli bellekten tamamen siler.
        """
        pass
