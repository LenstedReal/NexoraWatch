# Nexora Watch

Arkadaşlarınla aynı videoyu **aynı anda** izlediğin, Rave benzeri birlikte izleme uygulaması. Oda kurarsın, kodu ya da davet bağlantısını paylaşırsın; video herkeste aynı saniyede oynar. Yanında sohbet, emoji tepkileri, katılımcı listesi ve oylamalı video sırası var.

- Web: https://nexora.lenstedreal.info
- Android: GitHub Releases (`latest`), Google Play'e hazırlanıyor
- Kişisel sayfa: https://me.lenstedreal.info · İndirmeler: https://apk.lenstedreal.info

## Desteklenen kaynaklar

| Kaynak | Nasıl | Eşitleme |
|---|---|---|
| YouTube (video, Shorts) | resmî oynatıcı | var |
| TikTok (beta) | resmî gömme oynatıcı. Bağlantı yapıştırılarak eklenir (web ve uygulama); uygulamada TikTok'un kendi uygulamasından Paylaş → Nexora Watch ile de. Uygulamanın tarayıcısı TikTok'un sitesini açmaz: telefonun WebView'unda site sürekli uygulamayı istiyor, videolar takılıyor ve ekrandaki video bulunamıyordu; TikTok kutucuğu yolu anlatır ve TikTok'u telefonun tarayıcısında (Chrome) açar (orada bağlantı kopyalanabiliyor; 1.8.7), adres alanına yapıştırılan TikTok bağlantısı odaya gider. Odadaki TikTok oynatıcısının bağlantıları kişiyi TikTok uygulamasına atıp odadan çıkarmaz (1.8.7). TikTok'un oynatıcısı bazı izleyicilere önce çerez tercihini sorar, bu yüzden beta olarak işaretli (sitelerin listesinde ve odada "Beta"; 1.8.6) | var |
| X | gönderinin video dosyası: sunucu adresi X'in gömme verisinden bulur, video telefonlara X'ten gelir. X'in sunucusu başka sitelerin sayfasından gelen isteği reddedip doğrudan açılışa izin veriyorsa video, Referer göndermeyen bir çerçevede oynar (1.8.4) | var |
| Facebook videoları | resmî oynatıcı (JS SDK). Facebook uygulamasının kopyaladığı paylaşım bağlantıları (fb.watch, facebook.com/share/…) videonun kendi adresine çevrilir (1.8.5) | var |
| Twitch | resmî oynatıcı: kayıtlı yayınlar ve canlı yayınlar; dik ekranda da oynar (oynatıcı 400×300'ün altına inmez, CSS zoom ile küçültülerek çizilir, 1.8.4) | kayıtlarda tam; canlıda herkes canlıyı izler, oynat/durdur eşit |
| Kick | canlı yayın, kayıt, klip: Kick'in kendi oynatıcısının aldığı HLS, kendi oynatıcımızda. Kick sunucumuza kanalı vermezse ya da yayın sunucusu başka sitelere kapalıysa canlı kanal Kick'in resmî gömme oynatıcısında açılır (1.8.4) | kayıtlarda tam; canlıda herkes aynı gecikmeyle canlıda, oynat/durdur eşit (Kick'in gömme oynatıcısında da: oda sahibi durdurunca yayın herkeste durur, oynatınca herkes canlıya döner) |
| Reddit (yalnızca uygulamada, beta) | uygulamanın tarayıcısının sayfada bulduğu Reddit videosu, kendi oynatıcımızda. Reddit sunucumuza gönderi vermediği için web listesinde yok, "yalnızca uygulamada (beta)" olarak anılır (1.8.6) | var |
| Instagram (yalnızca uygulamada, beta) | uygulamanın tarayıcısında açılan gönderi / Reels. Odadaki her telefonda uygulamanın kendi oynatıcısında Instagram'ın resmî gömme sayfası kendiliğinden açılır; oda bu sayfanın videosunu kumanda gibi yönetir (oynat / durdur / sar; Instagram videoyu ancak oynat düğmesine dokunulunca kurduğu için gerekirse o düğmeye bir kez dokunur). Video kopyalanmaz, indirilmez. Web Instagram'ın oynatıcısını yönetemez: webde "yalnızca uygulamada" kartı görünür, yapıştırılan bağlantı "yalnızca uygulamada" yanıtını alır. Yeni uygulama sürümü gerekir (`instagram_player`; 1.8.6) | var (uygulamada) |
| Google Drive | herkese açık dosya içe aktarılır | var |
| MP4 / M3U8 bağlantısı, telefondan yüklenen video | kendi oynatıcımız (kalite, altyazı, sıra) | var |

**Karşılama videosu (1.9.0).** Kimsenin video seçmediği bir oda Nexora Watch'un kendi YouTube videosuyla ("Bu oda bir video bekliyor") açılır. Video kendiliğinden başlamaz; oda sahibi oynatınca herkeste aynı anda oynar (her video gibi eşitli). Biri video seçer seçmez yerini o alır; odanın videosu temizlenirse karşılama videosu geri gelir. Herkese açık oda listesinde başlık olarak görünmez, "yeni video" bildirimi göndermez, uygulamadan seçilen ilk video sıraya değil doğrudan odaya gider. Adres: `backend/config.py` → `WELCOME_VIDEO_YOUTUBE`, şu an `https://www.youtube.com/watch?v=jCga-KdHZOc` (herkese açık ya da liste dışı bir YouTube videosu, paylaşım bağlantısının `?si=` kısmı olmadan; boşsa odalar eskisi gibi videosuz açılır).

**Tek açık oda (1.8.9).** Bir kişinin aynı anda bir açık odası olur. Kişi = cihaz ve onunla bağlı cihazlar: ikinci oda isteği reddedilir, ana sayfa "Zaten açık bir odan var" kutusunu odanın adı ve koduyla gösterir ("Odaya git" ya da "Onu kapat, yenisini kur"). Bağlı olmayan cihazların aynı kişi olduğu bilinemez; aynı ağdan aynı rumuzla açılmış ve sahibi son 30 dakikada orada olan bir oda varken yenisi açılmaz (kod verilmez, başka rumuz seçilebilir). Ağ, adresin kendisi değil anahtarlı bir özetiyle oda kaydında tutulur ve odayla silinir.

**Davet bağlantısı uygulamada, bağlı cihazlar (1.8.8).** Uygulama yüklü bir Android telefonda davet bağlantısı (`nexora.lenstedreal.info/room/KOD`) tarayıcıda değil doğrudan uygulamada açılır (Android App Links: site, `/.well-known/assetlinks.json` ile uygulamanın imza sertifikasını tanıtır; dosya dağıtımda GitHub secret'ındaki anahtardan üretilir, `docs/DEPLOY.md`). Bağlantı yine de telefonun tarayıcısında açılırsa odaya katılma ekranında "Uygulama yüklüyse uygulamada aç" düğmesi vardır. "Birlikte izlediklerin" listesi uygulamada ve sitede aynı olabilir: ana sayfada "Cihazlarını bağla" → bir cihazda "Kod al", diğerinde "Kod gir" (10 dakika geçerli, tek kullanımlık kod; hesap yok, sunucu yalnızca cihazların birbirine bağlı olduğunu not eder; en çok 5 cihaz; `docs/PUSH.md`). Aynı telefonda sitedeki "Bu telefondaki uygulamada aç" düğmesi kodu uygulamaya taşır, kişi "Bağla" ile onaylar.

**Dikey videolar (1.8.6).** TikTok, YouTube Shorts, Facebook Reels ve dikey dosyalar dik tutulan telefonda daha uzun bir resimde oynar (16:9'luk şeridin ortasında küçücük kalmaz, oynatıcı da daha iyi kalite seçer). Resim, altındaki sohbet görünür kalacak kadar büyür: ekranın yaklaşık 430 pikseli üst çubuk, oynatıcı çubuğu, sekmeler ve sohbet için kalır (ilk 1.8.6'daki 3:4 resim sohbeti kapatıyordu). Facebook'un oynatıcısı artık kesilmez: resme sığdırılıp ortalanır (önce yalnızca üst kısmı büyütülmüş görünüyordu). Yatay telefon, tam ekran ve geniş ekranlar eskisi gibi.

**Uygulamanın tarayıcısı (1.8.6).** Sitenin Paylaş → Bağlantıyı kopyala düğmesi videoyu listeye ekler (TikTok kısa bağlantıları dahil); "Geçiş engellendi" uyarısı hangi siteye gidilmek istendiğini yazar; TikTok'un giriş ve güvenlik doğrulama sayfalarına izin var. Oynatıcı hata verirse hata kutusunun altında oynatıcının kendi teknik açıklaması (ör. `hls fragLoadError 403`) küçük yazıyla görünür.

**Art arda video ekleme (1.8.5).** Gezinirken bulunan videolar sırayla odaya gider: oda boşsa ilki hemen oynar, sonrakiler sıraya girer ve biri bitince sıradaki kendiliğinden başlar; oda sahibi sıradakini "Şimdi oynat" ile hemen açabilir. Bağlantı kutusundaki "Ayarla" bu kuralın dışındadır, her zaman hemen oynatır.
- Uygulamanın tarayıcısı video seçilince kapanmaz; her satır "Odaya eklendi", "Sıraya eklendi" ya da hatayı gösterir. Tarayıcı kapatılınca sayfa arkada (sessiz, durdurulmuş) 10 dakika açık kalır, yeniden açınca kaldığı yerden sürer. Sitelere uygulama içi tarayıcı olarak değil, telefonun Chrome'u olarak görünür.
- **Paylaş → Nexora Watch** (Android): TikTok, YouTube, X, Reddit, Facebook, Kick, Twitch uygulamalarında Paylaş menüsünden Nexora Watch seçilince video açık odaya gider, telefon kısa bir yazıyla sonucu söyler ve paylaşılan uygulamaya geri dönülür. Açık oda yoksa ana sayfa bunu söyler; video açılan ilk odaya eklenir.
- Webde "Sitelerde gez" video gelince açık kalır, kopyalanan bir sonraki bağlantıyı da aynı şekilde alır.
- Oda sahibi video aramak için başka uygulamaya geçtiğinde telefonun kendiliğinden durdurduğu video odayı durdurmaz; geri dönünce oynatıcı odanın olduğu yere gelir, oda sahibinin kendi dokunuşu yine herkese geçer.

**Cihazdan yükleme (1.8.5).** Uzun videoların yüklemesi yarıda kalmıyor: dosya 8 MB'lık parçalarla gider ve uzun dosyalarda her 20 parçalık grubun ilk parçası, sıradaki bütün parçalar bitene kadar yükleme adresini alamıyordu; denemeleri bitince yükleme duruyor, öbür parçalar ilerleme çubuğunu oynatmaya devam ettiği için ekranda %87 gibi bir yerde takılı kalıyordu. Duran bir parça 30 saniye sonra yeniden gönderilir, bağlantı gidip gelirse bekleyip kaldığı yerden sürer; webde yükleme sürerken ekran kapanmaz.

Liste sitede ve uygulamada birebir aynıdır. Uygulamanın tarayıcısı videoyu kendisi bulur (Kick'te yalnızca kanalın, kaydın, klibin yayını; ana sayfanın 10 saniyelik önizlemeleri listelenmez; Reddit'te her video tek satır, gönderinin başlığıyla). Webde "Sitelerde gez" siteyi yanında açar; videonun bağlantısını kopyalayıp geri dönünce Nexora bağlantıyı kendisi alır ve odaya getirir (tarayıcı panoyu okumaya izin verdiyse; izin yoksa tek dokunuş). Kick ve Reddit bağlantılarını sunucu çözer; bu iki site sunucumuzu engellerse (Kick'in bot denetimi, Reddit'in sunucu kısıtı) video uygulamanın tarayıcısıyla eklenir ve eklenince sitedekiler de izler. Reddit API anahtarı artık alınamıyor (Reddit yeni başvuruları 31 Ekim 2026'da kapattı), sunucu gönderinin herkese açık verisini anahtarsız okur; ayrıntılar `docs/BEKLEYENLER.md`. Reddit'te canlı yayın yok (Reddit Kasım 2022'de kapattı). Yoklar: Instagram (oynatıcısı kontrol edilemiyor, dosyaları yalnızca instagram.com'da açılıyor; videoyu sunucudan geçirmek Instagram kurallarına aykırı), DRM/abonelik platformları (Netflix, Disney+, Prime Video, HBO Max: 1.8.3'ten beri kapalı, `SERVICES_ENABLED`). Dailymotion yok: resmî oynatıcısının istediği Player ID yalnızca ücretli Edge paketinde (`docs/BEKLEYENLER.md`). Vimeo, Internet Archive ve Dropbox bağlantıları yapıştırılınca çalışır, listede gösterilmez. Resmî oynatıcıların üstüne hiçbir şey çizilmez; başlık ve düğmeler oynatıcının altındaki çubuktadır.

## Repo yapısı

| Klasör | İçerik |
|---|---|
| `backend/` | FastAPI + MongoDB: odalar, WebSocket eşitleme, sohbet, sıra, altyazı, yükleme, Drive içe aktarma, moderasyon |
| `frontend/` | React web uygulaması: hem web sitesinin hem mobil uygulamanın arayüzü (tek kod) |
| `apps/mobile/` | Expo kabuğu: arayüzü WebView'da açar; yerel özellikler (sitelerde video bulma, abonelik servisleri, yatay ekran, derin bağlantı, InMobi reklam modülü) |
| `site/personal/`, `site/apk/` | me.lenstedreal.info ve apk.lenstedreal.info |
| `deploy/` | Caddy (HTTPS, üç alan adı) + web derleme |
| `docs/` | Kurulum, yayın, mimari, eşitleme, reklamlar, abonelik servisleri |

## Alan adları (Caddy)

| Değişken | Varsayılan | Ne sunar |
|---|---|---|
| `DOMAIN` | — | web uygulaması + `/api` (WebSocket dahil) |
| `PERSONAL_DOMAIN` | `me.lenstedreal.info` | kişisel sayfa |
| `APK_DOMAIN` | `apk.lenstedreal.info` | indirme sayfası + dokunma sayacı (`/api/track`) |

## Otomasyon (GitHub Actions)

- **Deploy** (`deploy.yml`): `main`'e push → imajlar derlenir, sunucu indirip yeniden başlar. Canlı sürüm: `/version.txt`. Bkz. `docs/DEPLOY.md`.
- **Android** (`android.yml`): `apps/mobile/` değişince imzalı APK + AAB üretir; APK Releases'e (`latest`) konur, AAB işin "Artifacts" bölümündedir. InMobi kimlikleri depo değişkenlerinden okunur (`docs/ADS.md`).
- **Backend** (`backend.yml`): API testleri + Docker derleme.

Arayüz web'de olduğu için web'deki düzeltmeler uygulamaya yeni APK gerekmeden yansır; yalnızca `apps/mobile/` değişiklikleri yeni APK ister.

## Çalıştırma

```bash
cp .env.example .env              # MEDIA_SIGNING_SECRET: openssl rand -hex 32
docker compose up -d              # API: http://<sunucu>:8001/api/
DOMAIN=nexora.alanadin.com docker compose --profile tls up -d   # HTTPS
```

Yüklenen videolar `media-data` volume'unda tutulur ve en geç 7 günde silinir. Oracle Object Storage isteğe bağlıdır (`docs/STORAGE.md`).

## Testler

```bash
cd backend && pip install -r requirements-dev.txt
MEDIA_SIGNING_SECRET=dev uvicorn server:app --port 8001 &
NEXORA_API_URL=http://localhost:8001 pytest -q
cd apps/mobile && npm test        # eşitleme ve reklam kuralları (Node 22+)
```

## Belgeler

- `docs/DEPLOY.md`: sunucu, güncelleme, DNS, yedek
- `docs/RELEASE.md`: imzalı APK/AAB, Google Play kontrol listesi
- `docs/PLAYBACK-SYNC.md`: eşitleme protokolü
- `docs/ADS.md`: InMobi kurulumu (odada reklam yok)
- `docs/SERVICES.md`: Netflix, Disney+, Prime Video, HBO Max (beta)
- `docs/BEKLEYENLER.md`: bekleyen ve bırakılan işler (Dailymotion neden yok; InMobi'nin Play sonrası adımları)
- `docs/SECURITY.md`, `docs/STORAGE.md`, `docs/TESTING.md`, `docs/ARCHITECTURE.md`
