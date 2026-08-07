import logging
import sys
from llm_manager.config import Config
from llm_manager.core.model_registry import ModelRegistry
from llm_manager.core.router import Router

# Log ayarları
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)

logger = logging.getLogger(__name__)

def main():
    print("="*50)
    print(" LLM Yöneticisine Hoş Geldiniz! ")
    print("="*50)
    logger.info("Sistem başlatılıyor...")
    
    # 1. Modelleri Tara ve Kaydet
    registry = ModelRegistry()
    registry.scan_models()
    
    models = registry.list_models()
    if not models:
        print(f"\n[HATA] Belirtilen dizinde ({Config.MODELS_DIR}) hiçbir model bulunamadı.")
        print("Lütfen config üzerinden dizini güncelleyin veya model indirin.")
        return
        
    # 2. Model Seçimi
    print("\n[+] Kullanılabilir Modeller:")
    for idx, m in enumerate(models):
        print(f"  {idx + 1}. {m['name']} ({m['size_gb']:.2f} GB) - Motor: {m['recommended_engine']}")
        
    while True:
        try:
            secim = int(input(f"\nLütfen kullanmak istediğiniz modelin numarasını seçin (1-{len(models)}): "))
            if 1 <= secim <= len(models):
                secilen_model = models[secim - 1]['name']
                break
            else:
                print("Geçersiz seçim. Lütfen listedeki numaralardan birini girin.")
        except ValueError:
            print("Lütfen geçerli bir sayı girin.")

    # 3. Router'ı Başlat
    router = Router(registry)
    print(f"\n[!] '{secilen_model}' modeli seçildi. Model belleğe yükleniyor, lütfen bekleyin...")
    
    # 4. İnteraktif Sohbet Döngüsü
    print("\n" + "="*50)
    print("Sohbet Başladı!")
    print(" - Çıkmak için: 'exit', 'quit' veya 'q'")
    print(" - Model değiştirmek için: '/switch <numara>' (örn: /switch 2)")
    print(" - Sohbet geçmişini silmek için: '/clear'")
    print("=" * 50)
    
    conversation_history = []
    
    while True:
        user_input = input("\nSiz: ").strip()
        
        # Çıkış kontrolü
        if user_input.lower() in ['exit', 'quit', 'çıkış', 'q']:
            print("\nÇıkış yapılıyor. Bellek temizleniyor...")
            break
            
        if not user_input:
            continue
            
        # Komut kontrolleri
        if user_input.lower() == '/clear':
            conversation_history.clear()
            print("[!] Sohbet geçmişi temizlendi.")
            continue
            
        if user_input.lower().startswith('/switch'):
            parts = user_input.split()
            if len(parts) == 2 and parts[1].isdigit():
                hedef_id = int(parts[1])
                if 1 <= hedef_id <= len(models):
                    secilen_model = models[hedef_id - 1]['name']
                    print(f"\n[!] Geçiş yapılıyor: '{secilen_model}'... Lütfen bekleyin.")
                    # Modeli hemen yüklemek için router'ı tetikliyoruz
                    # Geçmiş sohbeti de yeni modelle devam ettireceğiz
                else:
                    print(f"[HATA] Geçersiz model numarası. Lütfen 1-{len(models)} arası bir sayı girin.")
            else:
                print("[HATA] Kullanım: /switch <numara> (Örn: /switch 2)")
                print("Mevcut Modeller:")
                for idx, m in enumerate(models):
                    print(f"  {idx + 1}. {m['name']}")
            continue
            
        # Normal sohbet akışı
        conversation_history.append({"role": "user", "content": user_input})
            
        print(f"Model ({secilen_model}): (Yanıt üretiliyor...)")
        try:
            # İstenirse max_new_tokens kullanıcıdan alınabilir, şimdilik varsayılan 512
            response = router.generate(messages=conversation_history, model_name=secilen_model, max_new_tokens=512)
            print(f"\n[Yanıt]:\n{response}")
            
            # Asistan yanıtını geçmişe ekle
            conversation_history.append({"role": "assistant", "content": response})
            
        except Exception as e:
            print(f"\n[Hata oluştu]: {e}")
            # Hata olursa user mesajını geri alalım ki tekrar deneyebilsin
            conversation_history.pop()
            
    # Belleği temizle (Program sonlanırken)
    router.unload_active()
    print("Sistem güvenle kapatıldı. İyi günler!")

if __name__ == "__main__":
    main()
