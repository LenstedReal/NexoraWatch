# Sunucu kurulumu ve güncelleme (Oracle VM)

Mevcut kurulum: Oracle Cloud **zeppelin** (Ubuntu 24.04, 1 GB RAM + 2 GB swap), Docker Compose.

| Adres | Ne sunar |
|---|---|
| `https://nexora.lenstedreal.info` | Web uygulaması (tanıtım + web'de izleme + yasal sayfalar) ve `/api` (backend + WebSocket) |
| `https://me.lenstedreal.info` | Kişisel site (`site/personal/index.html`) |
| `https://apk.lenstedreal.info` | İndirme sayfası (`site/apk/index.html`) ve dokunma sayacı (`/api/track`) |

## Güncelleme (her yeni sürümde)

`main` dalına push yeterli. Sunucuda komut çalıştırmak gerekmez:

1. GitHub Actions (`.github/workflows/deploy.yml`) iki imajı derler ve GHCR'a yükler:
   API (`nexora-watch-backend`) ve web + Caddy + kişisel site + indirme sayfası (`nexora-watch-web`).
2. Sunucu yalnızca bu imajları indirir ve servisleri yeniden başlatır (`deploy/server-update.sh`).
   1 GB'lık makinede artık derleme yapılmaz.
3. Yeni sürüm cevap vermezse iş kırmızıya döner ve sebebi GitHub'daki çalışma sayfasında yazar.

Canlıdaki sürüm: <https://nexora.lenstedreal.info/version.txt> (`<uygulama sürümü> <commit>`).

### Yeni sürüm kullanıcıya nasıl ulaşır?
- Üç sitede de sayfalar tarayıcının önbelleğinden sunucuya sorulmadan açılmaz (`Cache-Control: no-cache`). Yalnızca
  uygulamanın, adı her derlemede değişen dosyaları (`/static/...`) kalıcı olarak önbelleğe alınır. Kurallar
  `deploy/Caddyfile` içindedir.
- Açık kalmış bir sekme ya da arka planda bekleyen mobil uygulama, `/version.txt` dosyasına bakarak yeni sürümü
  kendisi fark eder ve sayfayı yeniler (`frontend/src/lib/update.js`). Oda içindeyken ya da yazı yazılırken
  yenilemez; odadan çıkılınca yeniler. Her yeni sürüm için en fazla bir kez dener.
- Eski bir sayfa, sunucuda artık bulunmayan bir uygulama dosyasını isterse kendini bir kez yeniler; yine
  olmazsa "yüklenemedi" mesajı ve "Yeniden dene" düğmesi çıkar (`frontend/public/index.html`).
- `deploy/Caddyfile` imaj derlenirken denetlenir (`deploy/web.Dockerfile`). Hatalıysa derleme durur, sunucuya
  dokunulmaz ve canlı site eski sürümle çalışmaya devam eder.

**Sunucuda `--build` çalıştırma.** Elle yeniden başlatmak gerekirse (imajlar zaten sunucudadır):
```bash
cd ~/Nexora-Watch
sudo docker compose --profile tls up -d --no-build
sudo docker compose ps
```

### Sorun giderme
| GitHub'daki hata | Ne yapmalı |
|---|---|
| Sunucuya SSH ile bağlanılamadı | `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` secret'larını kontrol et; sunucu açık mı? |
| Sunucudaki kopya ileri sarılamıyor | Sunucuda `cd ~/Nexora-Watch && git status`: değişmiş dosya varsa `git stash` ile kenara al, sonra işi GitHub'dan yeniden çalıştır. `.env` ve `docker-compose.override.yml` izlenmeyen dosyalardır, etkilenmez. |
| İmajlar derlenemedi, hata `caddy validate` adımında | `deploy/Caddyfile` içinde yazım hatası var; satırı derleme çıktısında yazar. Sunucu eski sürümle çalışmaya devam eder. |
| İmaj indirilemedi | Disk dolu olabilir: `df -h /` ve `sudo docker system df` |
| Yeni sürüm cevap vermiyor | Hata satırının üstündeki `docker compose logs` çıktısına bak; `.env` eksik ya da hatalı olabilir |
| Başka bir güncelleme hâlâ çalışıyor | Bitmesini bekle, sonra işi yeniden çalıştır |

## .env (sunucuda `~/Nexora-Watch/.env`)
```
MEDIA_SIGNING_SECRET=<64 karakter, bir kez üretildi — DEĞİŞTİRME>
CORS_ORIGINS=*
DOMAIN=nexora.lenstedreal.info
PERSONAL_DOMAIN=me.lenstedreal.info
```
Diğer ayarlar için kök dizindeki `.env.example` dosyasına bak.

Karşılama videosunun adresi `.env`'de değil, `backend/config.py` içindeki `WELCOME_VIDEO_YOUTUBE` satırındadır
(docker-compose bu ayarı sunucunun `.env` dosyasından geçirmez); değişikliği her sürüm gibi GitHub'a gönderilir.

`APK_DOMAIN` yazılmazsa `apk.lenstedreal.info` kullanılır; `.env` dosyasına eklemek gerekmez. İndirme sayfasında
sayılacak uygulamalar için `TRACK_APPS` (varsayılan `velvet,zeppelin`) yalnızca yeni bir uygulama eklenince yazılır.

## 1 GB RAM ayarı (`docker-compose.override.yml`, sadece sunucuda)
```yaml
services:
  mongo:
    command: ["--wiredTigerCacheSizeGB", "0.25"]
    mem_limit: 450m
  backend:
    mem_limit: 300m
    ports: !reset []
```

## DNS (Cloudflare → lenstedreal.info → DNS)
| Tür | Ad | Değer | Proxy |
|---|---|---|---|
| A | `nexora` | 158.101.173.231 | **DNS only (gri)** |
| A | `me` | 158.101.173.231 | **DNS only (gri)** |
| A | `apk` | 158.101.173.231 | **DNS only (gri)** |

`api`, `app`, `stream`, `backend` kayıtları başka projeye ait — dokunma.

## Oracle güvenlik
- Security List: TCP 80 ve 443 açık (WireGuard 51820/UDP ve 51821/TCP kuralları korunuyor).
- Sunucu içi iptables: 80/443 kuralları `netfilter-persistent save` ile kalıcı.

## İndirme sayfası (apk.lenstedreal.info)

Tek dosya: `site/apk/index.html`. Uygulamalar, görev hesapları ve bekleme süresi dosyanın en altındaki kodun
başında, **AYARLAR** bölümündedir (`APPS`, `TASKS`, `MIN_SECONDS`). Yeni sürümde yalnızca ilgili uygulamanın
`link` ve `version` değeri değişir; `link` boş bırakılırsa kart "İndirme geçici olarak kapalı" yazar.
Kişisel sitedeki "APK indirmeler" kartı bu adrese `site/personal/index.html` içindeki `APK_SITE` ile bağlanır.

Sertifika: Caddy, DNS kaydı sunucuyu gösterdiği anda sertifikayı kendisi alır. Kayıt yoksa ya da henüz
yayılmadıysa yalnızca bu adres açılmaz; diğer iki site etkilenmez ve Caddy aralıklarla yeniden dener.

### Dokunma sayacı
Sayfa, indirme düğmelerine her dokunuşta `/api/track` adresine küçük bir bildirim gönderir. Sunucu yalnızca
gün + uygulama + adım başına bir sayı tutar (`clicks` koleksiyonu); IP adresi, tarayıcı bilgisi ya da ziyaretçiyle
ilgili başka hiçbir şey kaydedilmez. Günler UTC'ye göredir. Aynı adresten saatte en fazla 60 dokunuş sayılır.

Adımlar: `open` (karttaki İndir), `age_ok` (18+ onayı), `task_done` (bir hesap ziyareti tamamlandı), `download`
(son İndir düğmesi).

```bash
cd ~/Nexora-Watch
# Toplamlar (uygulama ve adım başına):
sudo docker compose exec mongo mongosh nexora --quiet --eval 'db.clicks.aggregate([{$group:{_id:{app:"$app",event:"$event"},n:{$sum:"$n"}}},{$sort:{"_id.app":1,"_id.event":1}}]).forEach(d=>print(d._id.app, d._id.event, d.n))'
# Son günler, gün gün:
sudo docker compose exec mongo mongosh nexora --quiet --eval 'db.clicks.find({},{_id:0}).sort({day:-1,app:1,event:1}).limit(40).forEach(d=>print(d.day, d.app, d.event, d.n))'
```

## Moderasyon: şikâyetleri okumak
```bash
cd ~/Nexora-Watch
sudo docker compose exec mongo mongosh nexora --quiet --eval 'db.reports.find({status:"open"}).sort({created_at:-1}).limit(20).forEach(printjson)'
# İncelendi olarak işaretle:
sudo docker compose exec mongo mongosh nexora --quiet --eval 'db.reports.updateMany({status:"open"},{$set:{status:"reviewed"}})'
# Bir odayı acilen kapatmak:
sudo docker compose exec mongo mongosh nexora --quiet --eval 'db.rooms.updateOne({code:"ABC234"},{$set:{status:"closed",closed_at:new Date()}})'
```

## Otomatik silme (backend her 10 dakikada çalıştırır)
- Kapanan/süresi dolan odaların videoları ~1 saat sonra, tüm videolar en geç 7 gün içinde silinir.
- Oda mesajları oda bittikten 24 saat sonra, şikâyetler 180 gün, işlem kayıtları 90 gün sonra silinir.
- Docker logları servis başına en fazla 30 MB tutulur.

## Disk ve yedek
```bash
df -h /                                  # disk
sudo docker system df                    # docker kullanımı
sudo docker compose exec mongo mongodump --db nexora --archive > ~/nexora-$(date +%F).archive   # veritabanı yedeği
```

## Yedekleme (her gece, 7 gün saklanır)

`deploy/backup.sh`, `mongo` konteynerinin içinde `mongodump` çalıştırır (compose ağının içinde; dışarıya port
açılmaz) ve sıkıştırılmış arşivi `/srv/backups/nexora-YYYYMMDD.gz` olarak yazar. 7 günden eski arşivleri siler.
Döküm başarısız olursa eski yedek bozulmaz (önce `.part` dosyasına yazılır).

Sunucuda bir kez `sudo crontab -e` ile şu satırı ekle (her gece 03:17):
```
17 3 * * * NEXORA_DIR=/home/ubuntu/Nexora-Watch /home/ubuntu/Nexora-Watch/deploy/backup.sh >> /var/log/nexora-backup.log 2>&1
```
Kontrol: `ls -lh /srv/backups` ve `tail /var/log/nexora-backup.log`. Ayarlar (gerekirse satırın başına):
`BACKUP_DIR` (varsayılan `/srv/backups`), `KEEP_DAYS` (varsayılan 7).

Geri yükleme (mevcut veriyi yedektekiyle değiştirir):
```bash
cd ~/Nexora-Watch
gunzip -c /srv/backups/nexora-20261113.gz | sudo docker compose exec -T mongo mongorestore --archive --drop
```
Not: yedek aynı diskte durur; disk kaybına karşı ara sıra bir kopyayı başka yere (ör. telefona `scp`) al.

## ARM (Ampere A1) sunucuya geçiş

Kodda değişiklik gerekmez: `deploy.yml` iki imajı da `linux/amd64,linux/arm64` için derleyip GHCR'a koyar
(QEMU + buildx). Taban imajların hepsi ARM destekler: `python:3.12-slim`, `caddy:2`, `mongo:7`
(web derlemesi `node:20-alpine` GitHub makinesinin kendi mimarisinde çalışır, çıktısı mimariden bağımsızdır).
Sunucu `docker compose pull` yaptığında kendi mimarisine uyan imajı otomatik alır. Backend paketleri (fastapi,
uvicorn, motor, pymongo, boto3…) ARM için hazır wheel olarak gelir. Not: `mongo:7` ARM'da ARMv8.2 ister; Ampere A1
bunu karşılar (Raspberry Pi 4 gibi eski ARM'lar karşılamaz).

Adımlar (eski sunucu, yenisi hazır olana kadar çalışmaya devam eder):
1. Oracle Cloud → Compute → Instance oluştur: şekil `VM.Standard.A1.Flex` (ücretsiz katman: toplam 4 OCPU / 24 GB),
   imaj Ubuntu 24.04 **aarch64**. Ağ: aynı VCN; güvenlik listesinde 80 ve 443 açık olsun (bkz. "Oracle güvenlik").
2. Yeni sunucuya Docker ve compose eklentisini kur (Docker'ın resmî Ubuntu kurulumu ARM'ı da destekler), sonra
   depoyu `~/Nexora-Watch` olarak klonla.
3. Eski sunucudan `.env` dosyasını kopyala. `docker-compose.override.yml` içindeki 1 GB ayarları ARM'da gerekmez;
   istersen `mem_limit` değerlerini yükselt ya da dosyayı hiç koyma.
4. Veriyi taşı: eski sunucuda `deploy/backup.sh` çalıştır, `/srv/backups/nexora-YYYYMMDD.gz` dosyasını yenisine
   `scp` ile kopyala; yenisinde önce yalnız mongo'yu başlat (`sudo docker compose up -d --no-build mongo`), sonra
   "Yedekleme" bölümündeki geri yükleme komutunu çalıştır. Yüklenen videolar (S3/yerel klasör) kullanılıyorsa onları da kopyala.
5. Yenisinde `sudo docker compose --profile tls up -d --no-build` (imajlar GHCR'dan çekilir, sunucuda derleme yok).
6. Cloudflare DNS'te `nexora`, `me` ve `apk` kayıtlarını yeni sunucunun genel IP'sine çevir. Caddy sertifikaları
   kendisi alır (ilk istek birkaç saniye sürebilir).
7. GitHub → Settings → Secrets: `DEPLOY_HOST` değerini yeni IP ile değiştir; `DEPLOY_SSH_KEY`'in açık anahtarını
   yeni sunucunun `~/.ssh/authorized_keys` dosyasına ekle. Bir sonraki push yeni sunucuya gider.
8. Kontrol: `https://nexora.lenstedreal.info/api/health` ve `/version.txt`. Nightly yedek için crontab satırını yeni
   sunucuya da ekle. Her şey birkaç gün sorunsuz çalışınca eski VM'i kapat.

Bu adımlar burada denenmedi (gerçek bir ARM sunucusu yok); yalnızca imaj ve paket uyumluluğu kontrol edildi.

## Otomatik deploy: tek seferlik kurulum

Akış yukarıda ("Güncelleme"). GHCR için ayar gerekmez: sunucu, işin kendi geçici anahtarıyla giriş yapar ve
iş bitince çıkış yapar. Gereken tek şey sunucuya SSH erişimi için üç secret:

```bash
# 1) Sunucuda (ubuntu@zeppelin): sadece deploy için ayrı bir anahtar
ssh-keygen -t ed25519 -N "" -C nexora-deploy -f ~/.ssh/nexora_deploy
cat ~/.ssh/nexora_deploy.pub >> ~/.ssh/authorized_keys

# 2) Termux'ta: anahtarı GitHub secret olarak kaydet (dosya telefona kopyalanmaz)
ssh -i ~/.ssh/oracle ubuntu@158.101.173.231 'cat ~/.ssh/nexora_deploy' | gh secret set DEPLOY_SSH_KEY -R LenstedReal/nexora-watch
gh secret set DEPLOY_HOST -R LenstedReal/nexora-watch -b 158.101.173.231
gh secret set DEPLOY_USER -R LenstedReal/nexora-watch -b ubuntu
```

Secret'lar yoksa imajlar yine derlenir, sunucu adımı uyarı verip atlanır.

Kurallar: sunucudaki kopya yalnızca ileri sarılır (`git merge --ff-only`); `git reset --hard` kullanılmaz. `.env`,
`docker-compose.override.yml` ve veri birimlerine dokunulmaz. GitHub'daki geçmiş aynı içerikle yeniden yazıldıysa
(1.8.9: commit mesajlarından satır silindi) sunucudaki commit yeni geçmişte başka bir kimlikle durur; betik bunu ağaç
özetinden tanır ve kopyayı `git reset --keep` ile yeni geçmişe taşır (yerel değişiklik varsa dokunmaz, çakışırsa durur).
İçerik farklıysa eskisi gibi durur.

## Android App Links (1.8.8): davet bağlantısı uygulamada açılır

Uygulama `https://nexora.lenstedreal.info/room/…` ve `/bagla/…` bağlantılarını `autoVerify` ile ister. Android bunu
uygulama kurulurken (ve güncellenirken) siteden `/.well-known/assetlinks.json` dosyasını okuyarak doğrular; dosyada
paket adı ve uygulamayı imzalayan sertifikanın SHA-256 parmak izi olmalı.
- Dosyayı deploy iş akışı yazar (web imajından hemen önce): parmak izi `ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` secret'larından `keytool` ile okunur. Anahtar ve şifre yazdırılmaz;
  dosyaya yalnızca herkese açık parmak izi girer (her APK'nın içindeki sertifikada da görünen değer).
- Google Play'den kurulan uygulamayı Google'ın anahtarı imzalar (Play App Signing). Play'e çıkınca Play Console →
  Test and release → App integrity → App signing sayfasındaki uygulama imzalama sertifikasının SHA-256 değeri GitHub → Settings →
  Secrets and variables → Actions → **Variables** → `ANDROID_APP_SIGNING_SHA256` olarak girilir (birden çoksa virgülle).
- Kontrol: https://nexora.lenstedreal.info/.well-known/assetlinks.json (yoksa 404; o zaman bağlantılar tarayıcıda açılır,
  başka hiçbir şey etkilenmez). Yeni APK sunucu güncellendikten sonra kurulmalı; önce kurulduysa telefonda Ayarlar →
  Uygulamalar → Nexora Watch → Varsayılan olarak aç → "Desteklenen bağlantılar" açılıp adres işaretlenebilir.

## Mobil uygulama mimarisi

Android/iOS uygulaması, web uygulamasının (`frontend/`) kendisini WebView içinde gösterir; ekranlar ve akış
web ile birebir aynıdır ve web güncellendiğinde uygulama da yeni APK gerekmeden güncellenir. Uygulamaya özel
parçalar (`apps/mobile/App.tsx`): sitelerde gezip video algılama (`BrowserModal`), yatay ekran, oda açıkken ekranın
kapanmaması, `/room/KOD` ve `/bagla/KOD` bağlantıları, Android geri tuşu, açılış animasyonu ve bağlantı hatası ekranı.
Web tarafında köprü: `frontend/src/lib/native.js`.
