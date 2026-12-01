# Güvenlik Politikası

Lumina, kullanıcı verisinin ve sağlayıcı kimlik bilgilerinin korunmasını tasarımın merkezine koyar. Bir güvenlik sorunu bulduğunuzda lütfen aşağıdaki süreci izleyin.

## Bildirim

**Lütfen herkese açık bir issue açmayın.** Bunun yerine:

1. GitHub'ın **private vulnerability reporting** özelliğini kullanın (`Security` sekmesi → *Report a vulnerability*), veya
2. Depo sahibine doğrudan ulaşın.

Bildiriminizde şunlar olursa süreç hızlanır:

- Etkilenen dosya/satır veya uç nokta
- Yeniden üretim adımları (mümkünse en küçük örnek)
- Gözlemlenen etki (hangi sınırın aşıldığı, kimin verisine erişildiği)
- Önerdiğiniz düzeltme (varsa)

## Kapsam

**Kapsam içi**

- Kimlik doğrulama ve yetkilendirme hataları (tenant izolasyonu, RLS baypası)
- Sunucu tarafı kod yürütme, SSRF, şablon/DOM enjeksiyonu
- Sır sızıntısı (anahtarların loglanması, diske yazılması, istemciye gönderilmesi)
- Oturum/paylaşım bağlantılarında yetkisiz erişim

**Kapsam dışı**

- Kullanıcının kendi tarayıcısında kendi verisine eriştiği "self-XSS" senaryoları
- Üçüncü taraf sağlayıcıların (Gemini, Anthropic, Groq, OpenRouter, Supabase, Qdrant) kendi hizmetlerindeki sorunlar
- Sosyal mühendislik ve fiziksel erişim gerektiren senaryolar
- Yalnızca eski sürümlerde bulunan ve `main` dalında düzeltilmiş sorunlar

## Yanıt süreci

| Aşama | Hedef |
|---|---|
| İlk yanıt | 72 saat içinde |
| Değerlendirme | 7 gün içinde (etki + önem) |
| Düzeltme | Öneme göre; kritik bulgularda önce özel yama, sonra duyuru |

Düzeltme yayımlandıktan sonra, isterseniz adınızı teşekkür bölümünde anarız.

## Bu projede uygulanan temel kontroller

- Supabase Row Level Security: tüm kullanıcı verisi satır düzeyinde sahibine bağlı
- JWT doğrulaması Supabase Auth API üzerinden (imzasız payload'a güvenilmez)
- `service_role` anahtarı hiçbir kod yolunda kullanılmaz
- Sırlar yalnızca ortam değişkeninden okunur, diske yazılmaz
- Markdown/Mermaid/SVG çıktısı sanitize edilir; kaçışsız `innerHTML` yoktur
- Kullanıcı kaynaklı URL'lerde SSRF koruması (private/loopback/link-local reddi)
- Anonim kullanım için günlük kota; auth uçlarında sıkı hız sınırı
- CI'da `bandit`, `pip-audit`, `npm audit` ve DOM sink kontrolü
