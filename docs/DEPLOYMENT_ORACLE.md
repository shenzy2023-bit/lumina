# Oracle Cloud / Docker dağıtım rehberi

> Bu doküman ayrıntılı self-host kurulum adımlarını içerir. Hızlı başlangıç için ana [README](../README.md) dosyasına bakın.

## Oracle Always Free dağıtım özeti

Oracle’ın Always Free kotası, home region içinde toplam 2 OCPU ve 12 GB belleğe kadar Ampere A1 kaynakları ile toplam 200 GB blok depolama sunar. Bu, Lumina RAG’i test etmek için kullanılabilir bir başlangıç alanıdır. Ücretsiz A1 kapasitesi bazı availability domain’lerde geçici olarak bulunmayabilir; ücretli bir şekil seçerek sorunu aşmaya çalışmayın. [1]

| Karar | Öneri | Neden |
|---|---|---|
| İşletim sistemi | Ubuntu ARM64 LTS | Docker Engine arm64 destekler. [3] |
| VM şekli | `VM.Standard.A1.Flex` ve **Always Free Eligible** etiketi | Ücretsiz ARM kotası içinde kalır. [1] |
| Başlangıç kaynağı | 1 OCPU, 6 GB RAM | RAG kabulü için temkinli başlangıçtır; yalnız metrik sonrasında ücretsiz toplam kota içinde değiştirilir. |
| Boot volume | 50 GB veya gereksinime uygun Always Free sınırında | RAG ve container imajı için çalışma alanı sağlar. |
| RAG veri yolu | Hostta `/srv/lumina/rag_vectorstore`, containerda `/app/rag_vectorstore` | İndeksin container ömründen bağımsız kalmasını sağlar. |
| Dış erişim | Alan adı + HTTPS ters vekili | Mobil istemciye ham `8019` portunu açmadan güvenli erişim sağlar. |

Oracle hesabı, kartla kimlik doğrulaması ister. Bu kayıt sırasında **Pay As You Go** moduna geçmeyin. Always Free hesabının 30 gün boyunca boş kalan VM’leri geri alma ölçütleri vardır; düzenli sağlık izlemesi ve gerçek kullanım gözlemi yapılmalıdır. [1] [2]

## Oracle VM oluşturma

Oracle Cloud Console’da **Compute → Instances → Create instance** yolunu açın. Ücretli bir kaynak oluşturmadan önce her seçimde `Always Free Eligible` etiketini kontrol edin.

1. Home region’da bir VCN oluşturun veya **Create VCN with Internet Connectivity** akışını kullanın.
2. İmaj olarak **Ubuntu** ARM64 seçin.
3. Shape altında **Ampere → VM.Standard.A1.Flex** seçin. Bu şeklin Always Free etiketi görünmüyorsa VM oluşturmayın; başka bir availability domain deneyin veya daha sonra tekrar deneyin.
4. Başlangıç için 1 OCPU ve 6 GB RAM seçin. Bu, toplam ücretsiz ARM kotasının içindedir; gerçek bellek metrikleri doğrulanmadan büyütmeyin.
5. SSH anahtarı oluşturun veya mevcut OpenSSH biçimindeki public key’i ekleyin. Private key yalnız sizin cihazınızda kalmalıdır.
6. Public IPv4 adresini etkinleştirin. Bu adrese yalnız SSH ve daha sonra HTTPS için kontrollü güvenlik kuralları açılacaktır.
7. Boot volume’u Always Free sınırında bırakın. Ek blok depolama oluşturursanız toplam 200 GB sınırının dışına çıkmadığını doğrulayın.

Oracle, VM oluştururken public IP ve SSH erişimi için bir VCN/subnet yapılandırması gerektirir. Ağ güvenlik kuralları VM oluşturulduktan sonra Network Security Group (NSG) ile daraltılmalıdır. Oracle, NSG kullanımını security list’lere tercih eder. [2] [4]

## Ubuntu ve Docker hazırlığı

VM çalıştıktan sonra kendi bilgisayarınızdan SSH ile bağlanın. Aşağıdaki kullanıcı adı Oracle’ın Ubuntu imajı için tipiktir; Console tarafından farklı kullanıcı adı belirtilirse onu kullanın.

```bash
ssh -i ~/.ssh/lumina-oracle.key ubuntu@SUNUCU_PUBLIC_IP
```

İlk bağlantıda mimariyi ve disk alanını kaydedin:

```bash
uname -m
free -h
df -h /
```

`uname -m` çıktısının ARM64 ortamında `aarch64` olması beklenir. Docker Engine’in resmi Ubuntu kurulumu arm64 mimarisini destekler. Önce işletim sistemini güncelleyin, sonra Docker’ın resmi APT deposunu kullanın. [3]

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y ca-certificates curl git

sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | sudo gpg --dearmor -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo \"${UBUNTU_CODENAME:-$VERSION_CODENAME}\") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker run --rm hello-world
```

Docker’ın iptables davranışı, yalnız host firewall kuralına güvenildiğinde beklenmeyen açık portlar oluşturabilir. Bu rehberde backend portu hostta yalnız `127.0.0.1` adresine bağlanır; dış erişim Caddy üzerinden 443 portuyla sağlanır. [3]

## RAG kalıcılığı ve backend başlatma

Önce kaynak kodu ve container dışındaki kalıcı dizinleri oluşturun:

```bash
sudo mkdir -p /srv/lumina/rag_vectorstore
sudo mkdir -p /srv/lumina/mem0_db
sudo chown -R "$USER":"$USER" /srv/lumina

cd ~
git clone https://github.com/shenzy2023-bit/lumina.git
cd lumina
```

Backend imajını VM üzerinde oluşturun. Böylece ARM64 container, hedef mimaride gerçek olarak derlenir.

```bash
sudo docker build --pull -t lumina-backend:oracle .
```

Container başlatılmadan önce `.env` dosyasını oluşturun ve güvenli değişkenleri girin. Sonra backend’i yalnız yerel loopback portunda yayınlayın:

```bash
cp .env.example .env
chmod 600 .env
nano .env

sudo docker run -d \
  --name lumina-backend \
  --restart unless-stopped \
  --env-file .env \
  --mount type=bind,src=/srv/lumina/rag_vectorstore,dst=/app/rag_vectorstore \
  --mount type=bind,src=/srv/lumina/mem0_db,dst=/app/mem0_db \
  -p 127.0.0.1:8019:8019 \
  lumina-backend:oracle

sudo docker ps
sudo docker logs --tail 100 lumina-backend
```

Bu yöntem Docker’ın `--restart unless-stopped` politikasıyla VM yeniden başlasa da backendin geri gelmesini sağlar. Kalıcı mount’lar, RAG ve yerel Mem0 dizinlerinin yeni container oluşturulduğunda kaybolmasını engeller.

Containerı güncellemek için önce yeni imajı derleyin, sonra containerı kontrollü değiştirin. RAG dizinine dokunmayın.

```bash
cd ~/lumina
git pull --ff-only origin main
sudo docker build --pull -t lumina-backend:oracle .
sudo docker rm -f lumina-backend

# Önceki docker run komutunu aynı mount ve --env-file değerleriyle tekrar çalıştırın.
```

## Gizli yapılandırma

`.env.example` yalnız adları ve örnekleri gösterir. Gerçek anahtarları hiçbiriyle birlikte GitHub’a, issue’lara, terminal ekran görüntülerine veya sohbet mesajlarına koymayın.

| Değişken | Oracle başlangıç yaklaşımı | Açıklama |
|---|---|---|
| `HOST` | `0.0.0.0` | Uvicorn container içinde dinler; Docker port eşlemesi yine localhost ile sınırlıdır. |
| `PORT` | `8019` | Container içi API portu. |
| `LOW_MEMORY_MODE` | `false` | RAG yöneticisini etkinleştirir; canlı doğrulama zorunludur. |
| `MAX_ACTIVE_VOICE_BOTS` | `0` | İlk RAG kabulünde ses worker bellek tüketimini kapalı tutar. |
| `RAG_CHUNK_SIZE`, `RAG_CHUNK_OVERLAP`, `RAG_TOP_K` | Mevcut varsayılanları koruyun | Taşıma sırasında retrieval davranışını değiştirmeyin. |
| `QDRANT_URL`, `QDRANT_API_KEY` | Varsa mevcut merkezi değerleri girin | Merkezi Mem0/Qdrant bağlantısı için. |
| Model sağlayıcı anahtarları | Yalnız kullanılanları girin | `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY` gibi değerlerdir. |
| `ADMIN_SECRET_KEY` | Yeni, uzun rastgele değer | Örnek değeri kullanmayın. |
| `ENABLE_CODE_EXECUTION` | `false` | Güvenli varsayılanı korur. `true` yalnızca ağdan izole, kaynak limitli bir çalışma ortamı hazırlandıktan sonra kullanılmalıdır; uygulama içindeki subprocess tek başına güvenli sandbox değildir. |
| `MODELS_DIR` | Yerel model kullanmayacaksanız boş bırakın veya VM’deki açık bir yola ayarlayın | Yerel model dosyası yoksa bulut model sağlayıcıları kullanılabilir. |

## Ağ, HTTPS ve erişim güvenliği

### Oracle NSG kuralları

Oracle Console’da VM’e bağlı ayrı bir NSG oluşturun. Stateful ingress kurallarını aşağıdaki gibi daraltın.

| Protokol | Port | Kaynak | Amaç |
|---|---:|---|---|
| TCP | 22 | Yalnız kendi sabit public IP/CIDR bloğunuz | SSH yönetimi |
| TCP | 80 | `0.0.0.0/0` | HTTP → HTTPS yönlendirme ve sertifika alma |
| TCP | 443 | `0.0.0.0/0` | Mobil istemci ve UptimeRobot sağlık erişimi |
| TCP | 8019 | **Hiçbiri** | Backend yalnız `127.0.0.1` üzerinden Caddy’ye açıktır |

Varsayılan SSH kuralını tüm internete açık bırakmayın; mümkünse kendi IP’nize daraltın. Oracle security list ve NSG’leri paket seviyesinde sanal firewall gibi çalışır; erişim birden çok kuraldan izin alabileceği için subnetin varsayılan security list’ini de kontrol edin. [4]

### HTTPS ters vekili

Mobil istemciyi yeni backend adresine geçirmeden önce public bir alan adı gereklidir. Alan adının A/AAAA kaydını VM’in public IP’sine yönlendirin; sonra 80 ve 443 portlarını NSG’de açık bırakın. Caddy, alan adı DNS’i ve bu portlar erişilebilir olduğunda sertifikayı alıp HTTP’yi HTTPS’e yönlendirebilir. [5]

Ubuntu için Caddy’nin resmi kurulum yönergesini uygulayın. Sonra `/etc/caddy/Caddyfile` içine, **kendi alan adınızı** kullanarak aşağıdakini yazın:

```caddyfile
api.ornek-alan-adiniz.com {
    reverse_proxy 127.0.0.1:8019
}
```

Yapılandırmayı test edip hizmeti yeniden yükleyin:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

> Alan adınız olmadan HTTPS’i kalıcı üretim erişimi için kurmayın ve mobil uygulamanın URL’sini ham public IP veya düz HTTP’ye çevirmeyin. Caddy’nin otomatik HTTPS’i public DNS adı, açık 80/443 portları ve yazılabilir/persistent sertifika depolaması gerektirir. [5]

## Canlı kabul kontrolleri

Mobil istemcinin backend URL’sini değiştirmeden önce aşağıdaki kontrollerin tamamı başarılı olmalıdır. Bu komutlar VM üzerinden çalıştırılır; public HTTPS kontrolünde `API_BASE` alan adınızla değiştirilir.

```bash
curl -fsS http://127.0.0.1:8019/health
curl -fsS http://127.0.0.1:8019/api/health
curl -fsS http://127.0.0.1:8019/api/rag/status

export API_BASE="https://api.ornek-alan-adiniz.com"
curl -fsS "$API_BASE/api/health"
curl -fsS "$API_BASE/api/rag/status"
```

| Kontrol | Beklenen durum | Başarısızsa |
|---|---|---|
| Container health | `docker ps` içinde `healthy` | `docker logs` ile uygulama açılış hatasını inceleyin. |
| `/api/health` | `status: "ok"`, `components.rag: true`, `components.low_memory_mode: false` | Bellek, `.env` ve startup loglarını inceleyin; mobil URL’yi değiştirmeyin. |
| `/api/rag/status` | `enabled: true`, `state: "ready"`, `citations_supported: true` | RAG yöneticisi başlatılamadı; vektör dizini izinlerini ve RAM’i kontrol edin. |
| Public HTTPS | Aynı sağlık yanıtı ve geçerli sertifika | DNS, NSG, Caddy logu ve 80/443 erişimini kontrol edin. |

RAG yükleme/listeme/silme döngüsü için küçük ve gizli olmayan bir test dosyası kullanın:

```bash
printf 'Lumina RAG kabul belgesi. Bu içerik test içindir.' > /tmp/lumina-rag-acceptance.txt

curl -fsS -X POST "$API_BASE/api/rag/upload" \
  -F "file=@/tmp/lumina-rag-acceptance.txt"

curl -fsS "$API_BASE/api/rag/documents"
```

Yükleme yanıtındaki `doc_id` kaydedilir. Aynı belgeyle RAG açık sohbeti test ederken `model_name` alanına önce `GET /api/models` ile doğruladığınız gerçek sağlayıcı model kimliğini girin; model adı uydurmayın.

```bash
curl -fsS "$API_BASE/api/models"

curl -N -X POST "$API_BASE/api/chat/stream" \
  -H "Content-Type: application/json" \
  -d '{
    "model_name": "DOGRULANMIS_MODEL_KIMLIGI",
    "session_id": "oracle-rag-acceptance",
    "messages": [{"role": "user", "content": "Yüklenen kabul belgesini kısa özetle."}],
    "use_rag": true
  }'
```

Akışın son olayında RAG durum nesnesi ile `citations` dizisi dönmelidir. Alıntıda belge kimliği, dosya adı, parça sıra numarası, skor ve güvenli kısa alıntı bulunur. Test sonunda belgeyi silin:

```bash
curl -fsS -X DELETE "$API_BASE/api/rag/documents/DOC_ID"
```

## UptimeRobot sağlık izlemesi

UptimeRobot, sunucuyu düzenli olarak **izlemek** için kullanılır; RAM sağlamaz, RAG vektörlerini saklamaz ve Oracle’ın kapasite veya hesap kurallarının yerine geçmez.

1. HTTPS alan adı ve `/api/health` kabulü tamamlandıktan sonra UptimeRobot’ta bir HTTP(S) monitor oluşturun.
2. URL olarak `https://api.ornek-alan-adiniz.com/api/health` kullanın.
3. Beklenen HTTP durumunu `200` olarak ayarlayın.
4. Uyarı e-postasını etkinleştirin; böylece sağlık denetimi başarısız olduğunda müdahale edebilirsiniz.
5. İzleyicinin RAG açık durumunu kanıtlamadığını unutmayın; düzenli olarak `/api/rag/status` ve container bellek metriklerini ayrıca kontrol edin.

## Veri yedekleme, geri dönüş ve mobil geçiş

### Yedekleme

RAG verisi kullanıcı belgeleri içerebileceği için arşivi yalnız şifreli ve erişimi sınırlı depoda tutun. GitHub deposuna, herkese açık object storage’a veya issue ekine yüklemeyin.

```bash
sudo mkdir -p /srv/lumina/backups
sudo tar -C /srv/lumina -czf "/srv/lumina/backups/rag-$(date +%F).tar.gz" rag_vectorstore mem0_db
sudo ls -lh /srv/lumina/backups
```

Oracle’ın Always Free blok depolama kotası toplam 200 GB ve sınırlı sayıda volume yedeği içerir. VM snapshotı faydalı olsa da RAG belge verisinin tek kopyası olmamalıdır. [1]

### Geri dönüş

Yeni Oracle URL’sini mobil uygulamaya yazmadan önce eski Render endpointini kapatmayın. Oracle kabul testlerinden biri başarısız olursa aşağıdaki geri dönüş uygulanır:

1. Mobil istemcinin mevcut backend URL’si değiştirilmez veya önceki doğrulanmış URL’ye geri döndürülür.
2. Oracle container durdurulmadan loglar ve `/api/rag/status` çıktısı kaydedilir.
3. RAG hacmi silinmez; yeni denemeden önce yedek alınır.
4. Sorun çözüldükten sonra aynı kabul listesinin tamamı yeniden çalıştırılır.

### Mobil endpoint geçişi

Mobil depoda eski Render URL’sini yeni Oracle HTTPS URL’siyle değiştirmek ayrı bir değişikliktir. Bu değişiklik yalnız public HTTPS, RAG sağlık, belge döngüsü ve SSE alıntı kabulü geçtikten sonra test-önce yapılır. Endpoint değişikliğinden sonra Expo testleri, TypeScript, lint, Android Hermes export ve gerçek Android Studio/AVD kabulü tekrar çalıştırılmalıdır.

