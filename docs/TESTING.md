# TESTING

## Otomatik (bu ortamda çalıştırıldı)
- `frontend/src/lib/syncPolicy.test.js` (`cd frontend && npx craco test --watchAll=false syncPolicy`) — yavaş telefonda
  misafirin atla → yüklen → geride kal → yine atla döngüsü (1.8.0 öncesi kural) ve yeni kuralın birkaç atlamada oturması.
- `tests/upload_smoke.py <API> tests/sample.mp4` — multipart yükleme, Range 206, bayt eşleşmesi, yetkisiz silme/yükleme 403, kota 413, format 415.
- Backend smoke (oda/rejoin/host-only/stale seq/WS hello-pong-push/kötü token/oda kalıcılığı) — sonuçlar `test_reports/`.

## 1.9.0 (2–4 Aralık 2026): karşılama videosu

- **Video:** `backend/config.py` → `WELCOME_VIDEO_YOUTUBE = "https://www.youtube.com/watch?v=jCga-KdHZOc"` (paylaşım
  bağlantısının `?si=` kısmı alınmadı). `DEFAULT_ROOM_VIDEO_URL` ortam değişkeni yalnızca testlerde onun yerine geçer
  (boş: kapalı); sunucunun `.env` dosyası bu ayarı arka uca geçirmez.
- **Sunucu:** yeni oda bu videoyla, duraklatılmış ve başında açılır (`video.default = true`, kendi `media_id`'siyle).
  Oynatma her videodaki gibi oda sahibinde; seçilen video yerini alır; temizlenince geri gelir; herkese açık listede
  başlık olarak görünmez. Odaya her zaman düz izleme adresi yazılır (`watch?v=KİMLİK`): paylaşım bağlantısı verilse de
  `si=` odaya geçmez. Adres YouTube değilse yok sayılır, oda yine açılır.
- **Site / uygulama:** misafirde "Oda sahibi başlatınca herkeste birlikte oynar"; oda sahibinde resmin altında
  "Video ekle"; video panelinde "Video ekle" başlığı ve karşılama satırı. Karşılama videosu "seçilmiş video" sayılmaz:
  uygulamadan ya da video panelinden gelen ilk seçim doğrudan oynar (sıraya girmez), "oda sahibi videoyu değiştirdi"
  bildirimi gitmez. Karşılama videosu bitince sırada video varsa sıradaki başlar. Odada oynayan yüklenmiş bir dosyanın
  süresi dolunca da (saklama süresi) oda videosuz kalmaz, karşılama videosu geri gelir.
- **Testler:** web karşılama videosu 19 (YouTube'un IFrame API'si yerine kayıt tutan bir taklit: video kendiliğinden
  başlatılmıyor, misafir / sahip görünümü, yan duran telefon, panel, uygulamadan seçim); diğer 15 web takımı da yeniden
  koştu, toplam 423 kontrolün hepsi geçti. Uygulama: 54 birim testi, tip denetimi, arayüz 20, API istemcisi geçti.
  Sunucu: `test_welcome_video` (oda açılışı, oynatma, misafirin başlatamaması, herkese açık liste, seçilen video,
  temizleme, paylaşım bağlantısı, adres yok / yanlış), `test_expired_upload_brings_back_the_welcome_video` (eski
  kodda kırılıyor, yenisinde geçiyor) ve `test_welcome_video_address` (`config.py`'deki adres düz bir YouTube izleme
  adresi). Yerel tam sunucu koşusu GitHub'daki gibi (ortam değişkeni yok, yani gerçek karşılama videosu
  açık): 168 testin 157'si geçti; 5'i internet ister, 6'sı burada atlanır (4 WebSocket, 1 yönetici anahtarı, 1 kapalı
  abonelik özelliği), bunlar GitHub'da koşar. O 11 testin kodu okundu: hiçbiri videosuz oda varsaymıyor (mp4 testi
  videoyu değiştiriyor, WebSocket testleri videoya bakmıyor). Karşılama videosu kapalıyken de sonuç aynı. Yerel
  sunucuda açılan bir odanın videosu `jCga-KdHZOc`, duraklatılmış, 0. saniyede.
- **Denenemeyen:** YouTube bu oturumdan açılamadığı için videonun sitede gerçekten oynadığı (yerleştirme izni) ve iki
  telefonda eşitli oynatma; `docs/BEKLEYENLER.md`.

## 1.8.9 düzeltmesi (1 Aralık 2026): GitHub'daki sunucu testleri

- **CI'daki hata:** `test_device_links` "Event loop is closed" ile düştü. Uygulama hatası değil, test düzeni hatası:
  `tests/test_devices.py` her testte `asyncio.run` ile yeni bir olay döngüsü açıp kapatıyordu; veritabanı istemcisi
  (Motor) ilk kullanıldığı döngüye bağlı kaldığı için ikinci test (ve 1.8.9'da üçüncüsü) kapanmış döngüye çarptı.
  Düzeltme: dosyadaki bütün testler tek, açık kalan bir döngüde.
- **1.8.9 kuralıyla çakışan test:** kuyruk testlerinin `_fresh_room()` yardımcısı aynı rumuzla (`TEST_q_host`) ikinci
  odayı açıyordu; "aynı ağdan aynı rumuzla tek açık oda" kuralı bunu doğru olarak reddeder. Artık her odanın rumuzu ayrı.
- **Yerel tam sunucu testi (yeni):** sunucu gerçek uvicorn + Starlette ile ayağa kaldırılıp bütün `backend/tests` HTTP
  üzerinden koşturuldu (FastAPI ve MongoDB burada kurulamadığı için FastAPI'nin yerine Starlette üstünde ince bir
  yönlendirici, MongoDB'nin yerine bellek içi bir veritabanı; bu veritabanı Motor gibi ilk olay döngüsüne bağlanır ve
  benzersiz indeksleri uygular). Eski `test_devices.py` burada da CI'daki hatayı aynen verdi; düzeltilmişi 3/3 geçti.
  Toplam 165 sunucu testi: 154 geçti, 5'i internet ister (MP4 indirme ve ona bağlı 3 oynatma testi, Kick), 6'sı
  WebSocket istemcisi ya da yönetici anahtarı ister; bu 11'i GitHub Actions'ta koşar (1.8.8 koşusunda geçmişlerdi).
- **Diğer testler yeniden:** uygulama 54/54, `tsc` temiz, yardımcılar, algılayıcı, paket, site tarayıcısı ekranı 20/20;
  web 17 grup (tek açık oda 17, cihaz bağlama 56, Instagram 25 + 37, TikTok 40, altyazı 22, kontroller 38, kick 15,
  dikey 43, 1.8.6 5, 1.8.5 51, 1.8.4 38, Drive 6, Reddit 8, sürüm 3), `api.js` 9; github.io politika metinleri
  uygulamadakilerle 12/12 aynı.

## 1.8.9 (30 Kasım 2026): tek açık oda, metinler, commit geçmişi

- **Tek açık oda:** `POST /api/rooms` bir kişinin (cihaz + bağlı cihazları) açık odası varsa 409 `room_exists` ve o
  odanın kodu/adıyla döner; `replace: true` eski odayı herkes için kapatıp yenisini açar. Bağlı olmayan cihazlar için:
  aynı rumuz + aynı ağ (IP'nin anahtarlı özeti, odayla silinir) ve sahibi son 30 dakikada oradaysa 409
  `room_exists_here` (kod verilmez). Ana sayfa "Zaten açık bir odan var" kutusu: "Odaya git" / "Onu kapat, yenisini kur".
- **Metinler:** uygulamada TikTok kutusundaki iç açıklama kaldırıldı (kullanıcıya yalnızca ne yapacağı yazılır);
  tarayıcı ve TikTok metinleri kısaldı; sitede Kick / Reddit / TikTok hata metinleri sunucu ayrıntısı içermiyor.
- **Sunucu:** `deploy/server-update.sh` GitHub'daki geçmiş aynı içerikle yeniden yazılınca (commit mesajları
  temizlendi) kopyayı yeni geçmişe taşır; içerik farklıysa ya da yerel değişiklik çakışırsa eskisi gibi durur.
- **Politika metinleri:** lenstedreal.github.io sayfaları uygulamadaki metinlerle karşılaştırıldı (Chromium'da çizilen
  Legal.jsx/LegalEn.jsx ile 6 sayfa × 2 dil): 1.8.8 itibarıyla içerik aynıydı, yalnızca telif ve çocuk güvenliği
  sayfalarının tarihi farklıydı (13 → 30 Kasım). 1.8.9 ile ağ özeti cümlesi iki yere de eklendi; karşılaştırma 12/12 aynı.
- **Testler (burada):** uygulama `npm test` 54/54, `tsc` temiz, yardımcılar, algılayıcı, paket, site tarayıcısı ekranı
  20/20 (yeni: kutuda iç açıklama yok). Web: tek açık oda 17 (yeni), cihaz bağlama 56, `api.js` 9, Instagram 25 + 37,
  TikTok 40, altyazı 22, kontroller 38, kick 15, dikey 43, 1.8.6 hızlı 5, 1.8.5 51, 1.8.4 38, Drive 6, Reddit 8, sürüm 3.
  Sunucu 113; oda yardımcıları sahte Mongo ile 15 (yeni); bağlama 35; `server-update.sh` 6 durum (normal ileri sarma,
  yeniden yazılmış geçmiş: uçta / geride, sunucuda kendi commit'i, çakışan yerel değişiklik, çakışmayan yerel değişiklik).
  `test_one_open_room_per_person` (gerçek FastAPI + MongoDB) GitHub Actions'ta koşar.
- **Denenmeyenler:** gerçek telefon; canlı sunucuda geçmişin taşınması (ilk deploy kaydında görülecek).

## 1.8.8 (30 Kasım 2026): davet bağlantısı uygulamada, uygulama ve sitede aynı "Birlikte izlediklerin"

- **Davet bağlantısı uygulamada:** `app.json`'daki `/room/` (ve yeni `/bagla/`) bağlantı filtresi `autoVerify: true`.
  Deploy, web imajından önce `frontend/public/.well-known/assetlinks.json` dosyasını yazar (paket adı + imza
  sertifikasının SHA-256'sı; keystore secret'ından `keytool -storepass:env` ile, şifre komut satırına ve loga girmez;
  isteğe bağlı `ANDROID_APP_SIGNING_SHA256` değişkeni Play'in sertifikası için). Caddy `/.well-known/*` altında yalnızca
  dosya verir (yoksa 404, uygulama sayfası değil). Bağlantı telefonun tarayıcısında açılırsa katılma ekranında
  "Uygulama yüklüyse uygulamada aç" (`intent://…;package=…`, uygulama yoksa sayfa olduğu gibi kalır).
- **Bağlı cihazlar:** sunucu `devices.py` (kod al / kodla bağla / bağlantıyı kaldır, kişi başına tek satır liste, unutma
  ve davet bütün bağlı cihazlarda; ayrıntılar `docs/PUSH.md`). Ana sayfada "Birlikte izlediklerin" artık boşken de
  görünür ve altında "Cihazlarını bağla" var; `/bagla/KOD` kodu doldurur, onay bir dokunuş. Ayarlar → Verilerimi sil
  önce cihazın bağlantısını kaldırır. Sunucunun 90 gün sonra sildiği bir cihaz kaydı artık kendiliğinden yeniden
  kaydolur (önce 403 alıp hep öyle kalıyordu).
- **Sürüm:** uygulama 1.8.8 (app.json, package.json).
- **Testler (hepsi burada yeniden koşturuldu):** uygulama `npm test` 54/54 (yeni: açılan bağlantının adresi), `tsc`
  (strict) temiz, tarayıcı yardımcıları ve algılayıcı geçti, App.tsx paketleniyor, site tarayıcısı ekranı 19/19. Web:
  cihaz bağlama 56 (yeni: ilk ziyaret, kod gösterme ve süre, diğer cihaz bağlanınca, kod girme, hatalar, `/bagla`,
  uygulamaya dönünce yenileme, Android'de uygulamada aç, 340 px, İngilizce/Almanca, katılma ekranı), gerçek `api.js`'in
  cihaz istekleri 9 (yeni), Instagram odası 25, Instagram kontrol 37, TikTok 40, altyazı 22, kontroller 38, kick 15,
  dikey 43, 1.8.6 hızlı 5, 1.8.5 51, 1.8.4 38, Drive 6, Reddit 8, alt bilgideki sürüm 3. Sunucu 113; bağlama akışı
  sahte FastAPI/Mongo ile 35 kontrol; `test_device_links` (gerçek FastAPI + MongoDB) GitHub Actions'ta koşar.
  assetlinks adımı burada üretilen geçici bir keystore ile 5 durumda denendi (secret yok, keystore, keystore + Play
  değişkeni, yanlış şifre, yalnızca değişken); şifre hiçbir çıktıda yok.
- **Denenmeyenler:** gerçek telefon (Android'in bağlantıyı doğrulaması, Chrome'un `intent://` ile uygulamayı açması),
  canlı sunucuda dosyanın yayımlanması. Bkz. BEKLEYENLER.

## 1.8.7 (30 Kasım 2026): TikTok telefonun tarayıcısında, odadan TikTok'a atılma yok, sürüm görünür

- **Neden:** 1.8.6 APK'sında TikTok'un sitesi uygulamanın içinde açılıyordu; orada bağlantı bile kopyalanamıyordu.
- **Uygulama:** site listesinde TikTok kutucuğu artık siteyi uygulamada açmaz; kutudaki "TikTok'u tarayıcıda aç" TikTok'u
  Chrome'da açar (`googlechrome://navigate`; Chrome yoksa telefonun TikTok adresi için seçtiği uygulama). Orada Paylaş →
  Bağlantıyı kopyala, odada yapıştır. TikTok uygulamasından Paylaş → Nexora Watch da çalışır; kısa bağlantı
  (vm.tiktok.com) önce telefonda videonun kendi adresine çevrilir.
- **Oda:** odadaki sayfadan TikTok'a giden bir bağlantı (TikTok oynatıcısının logosu, "TikTok'ta izle", TikTok uygulamasının
  kendi adresleri) izlenmez: kişi TikTok uygulamasına atılıp odadan çıkmaz, kısa bir yazı çıkar (`src/core/links.ts`).
- **Sürüm:** uygulama 1.8.7 (app.json, package.json; APK'nın adı `nexora-watch-1.8.7-<build>.apk`). Hangi APK'nın kurulu
  olduğu uygulamanın içinde görünür: sitenin altında "Uygulama 1.8.7", site listesinin altında "Sürüm 1.8.7".
- **Testler (hepsi burada yeniden koşturuldu):** uygulama `npm test` 52/52 (yeni: oda bağlantıları), `tsc` (strict) temiz,
  tarayıcı yardımcıları ve algılayıcı geçti, App.tsx paketleniyor; site tarayıcısı ekranı Chromium'da (React Native'i
  DOM'a çizen taklit) 19/19. Web: Instagram odası 25, Instagram kontrol betiği 37, TikTok 40, altyazı 22, kontroller 38,
  kick 15, dikey 43, 1.8.6 hızlı 5, 1.8.5 51, 1.8.4 38, Drive 6, Reddit 8, alt bilgideki sürüm 3. Sunucu 113.
- **Denenmeyenler:** gerçek telefon, gerçek TikTok ve Chrome'un davranışı (Chrome'un TikTok'u kendi içinde açması, TikTok
  uygulamasının paylaşma listesi). Bkz. BEKLEYENLER.

## 1.8.6 düzeltmesi (29–30 Kasım 2026): TikTok senkronu, altyazı, senkronlu Instagram (beta), beta işaretleri, depo temizliği
- **TikTok** (gerçek telefonda görülen): TikTok'un oynatıcısı her izleyiciye önce kendi çerez kutusunu gösteriyor. Misafirin
  üstünde odanın kilidi olduğu için kutuya dokunulamıyordu; TikTok başlamıyor, senkron hiç kurulmuyordu (20 sn sonra hata).
  Şimdi TikTok'un üstünde kilit yok; misafir videoya dokunup durdurursa oda senkronu onu birkaç saniyede geri oynatır,
  misafir odaya hiçbir şey göndermez. TikTok hazır olmazsa ya da odanın istediği oynatma 4 sn içinde başlamazsa resmin
  altında "TikTok çerez tercihini soruyorsa seçimini oynatıcıdaki kutudan yap…" notu çıkar (seçimi kişi yapar). Hata kutusu
  90 sn bekler. TikTok oynatıcısını çerçevede yeniden yüklerse (seçimden sonra) odanın konumu ve oynat / durdur yeni oynatıcıya
  yeniden verilir. TikTok'un mesajları her `https://*.tiktok.com` sayfasından ve çerçevenin içindeki bir çerçeveden alınır;
  komutlar çerçevede o an açık sayfaya gider; "hazır" demeyen oynatıcıda ilk gerçek olay hazır sayılır; durum mesajı
  göndermeden başlayan oynatma, zamanın ilerlemesinden anlaşılır.
- **Altyazı:** Türkçe .srt dosyaları çoğu zaman Windows-1254 ya da UTF-16: dosya artık baytlarına bakılarak okunuyor
  (önce yalnızca UTF-8 okunuyordu: ş, ğ, ı, İ "�" oluyordu). .srt satır satır WebVTT'ye çevriliyor: eksik boş satırlar,
  "1:2:3,45" gibi kısa zamanlar, konum kodları, {\an8} / <font> kodları, "<3", "-->", <br>, boş satırlar. Satırı olmayan
  dosya reddediliyor. Telefonda dosya seçici filtrelenmiyor (Android .srt'yi tanımayınca gri gösteriyordu), adı sonra
  denetleniyor. Odanın altyazısı geldiğinde herkeste açık; kapatan kapalı kalır; oda sahibi yeni dosya eklerse yine açık.
- **Instagram (yalnızca uygulamada, beta, senkronlu):** uygulamanın tarayıcısında açılan gönderi / Reels. Instagram'ın
  oynatıcısı bir web sayfasının içinden yönetilemediği için odadaki her telefonda uygulamanın kendi sayfa oynatıcısında
  Instagram'ın resmî gömme sayfası kendiliğinden açılır ve oda onu kumanda gibi yönetir (oynat / durdur / sar; Instagram
  videoyu oynat düğmesine dokununca kurduğu için gerekirse o düğmeye bir kez dokunulur; çerez kutusu açıksa dokunulmaz,
  kişiden bir kez dokunması istenir). Ayrıntı: docs/SERVICES.md. Webde kart "yalnızca uygulamada" der; yeni APK gerekir
  (`instagram_player`). Gizlilik ve kullanım koşulları (TR/EN, uygulama içi ve GitHub Pages kopyası) buna göre.
- **Beta işaretleri:** TikTok (web ve uygulama), Reddit ve Instagram (yalnızca uygulama) beta: site listelerinde (ana
  sayfa, web'in site seçimi, uygulamanın tarayıcısı) ve odada videonun altındaki çubukta "Beta" (`BETA_SITES`,
  videoda `beta: true`). Kullanım koşullarındaki beta maddesi üçünü sayar.
- **Depo temizliği:** kullanılmayan 46 shadcn şablon bileşeni (`components/ui`), `use-toast`, `lib/utils`, şablonun
  `components.json`'ı ve Create React App'in README'si; Emergent döneminden kalan, bugünkü API'ye uymayan deneme betikleri
  (`tests/*_chrome.py`, `stream_*.py`, `ws_emoji_probe.py`); kullanılmayan eski çeviri kopyası (`packages/localization`) ve
  onu `/app/` yoluna kopyalayan betik. Uygulamanın giriş noktasından ulaşılabilen her dosya yerinde (68/68).
- Web (Playwright, Chromium, ağ taklit): TikTok 40/40 (TikTok'un belgelediği postMessage API'sini konuşan taklit oynatıcı:
  her şeyi durdurup seçimden sonra yeniden yüklenen kutu, çalışan oynatıcının üstündeki kutu, kutusuz; başka TikTok
  sunucusu, çerçeve içinde çerçeve, "hazır" demeyen, durum mesajsız oynayan, iki kez "hazır" diyen oynatıcı; misafir,
  oda sahibi, misafirin dokunuşu, oda durunca; YouTube misafirinde kilit duruyor). Aynı test şu anki canlı kodda kilit ve
  not kontrollerinde düşüyor. Altyazı 22/22 (yedi kodlama, .srt kusurları, oda sahibinin paneli uçtan uca, telefon ve
  bilgisayarda seçici) + oynatıcıda 10 kontrol (normal ve X çerçevesi: dokunmadan açık, satır 0:01'de ekranda, kapatınca
  kapalı, yeni dosya yine açık ve satırı ekranda). Eski testler geçti: kick 15, dikey 43, 1.8.5 51, 1.8.6 hızlı 5,
  kontroller 38, Drive 6, 1.8.4 38, Reddit 8.
- Instagram (30 Kasım): kontrol betiği Chromium'da Instagram'ı taklit eden sayfalarda 37/37; iki telefonla uçtan uca oda
  25/25 (gerçek oda sayfası + App.tsx / ServicePlayer taklidi; oda sahibinin oynat / durdur / sar'ı misafirde, misafir
  kilidi, video ortasında kapatıp yeniden açma, web ve eski uygulama kartı, TikTok'un beta işareti odada / ana sayfada /
  site seçiminde). Eski web testleri yeniden geçti: TikTok 40, altyazı 22, kontroller 38, kick 15, dikey 43, 1.8.6 hızlı 5,
  1.8.5 51, 1.8.4 38, Drive 6, Reddit 8 (`idle.test` reddedilen boş oda sahnesinin testi; o özellik kodda yok).
- **TikTok uygulamada paylaş / yapıştır ile (30 Kasım):** uygulamanın tarayıcısı TikTok'un sitesini açmaz (telefonun
  WebView'unda site sürekli uygulamayı istiyor, videolar takılıyor, ekrandaki video bulunamıyordu: "Video aranıyor").
  TikTok kutucuğu yolu anlatır (TikTok'ta Paylaş → Nexora Watch, ya da Bağlantıyı kopyala → odaya yapıştır) ve TikTok'u
  açar; adres alanına yapıştırılan TikTok bağlantısı (video sayfası ya da vm.tiktok.com) doğrudan odaya gider; başka bir
  sitedeki TikTok bağlantısı açılmaz, videosu listede sunulur. Paylaşılan ya da adres alanına yapıştırılan TikTok kısa
  bağlantısı (vm.tiktok.com) önce telefonda açılır ve videonun kendi adresiyle odaya gider (Facebook'taki gibi; olmazsa
  sunucu TikTok'un oEmbed'ine sorar). Tarayıcı ekranı Chromium'da React Native'i DOM'a çizen bir taklitle tıklanarak
  denendi: 17/17; paylaşım yardımcıları birim testli (`npm test` 49/49), yardımcılar ve uygulama `tsc` temiz.
- Sunucu: `pytest -q tests/test_resolver_sources.py tests/test_services.py` → 113 geçti. Uygulama: `tsc` (strict) temiz,
  `npm test` 48/48, tarayıcı yardımcıları (Instagram gönderi / Reels / kopyalanan bağlantı) ve algılayıcı geçti.
- Denenmeyenler: gerçek TikTok ve Instagram (bu ortamdan açılamıyor; Instagram'ın gerçek gömme sayfasının videoyu sayfada
  oynatıp oynatmadığı da bilinmiyor), gerçek telefon ve Android WebView, hls.js ile oynayan akışta oda altyazısının
  kendiliğinden açılması (kod okundu, burada hls.js yok). Bkz. BEKLEYENLER.

## 1.8.6 düzeltmesi (26 Kasım 2026): dikey videonun resmi sohbeti kapatmasın
- Gerçek telefonda görülen: 3:4 resim sohbeti ekranın altına itiyordu. Resim artık `clamp(16:9, ekran - 430px, 4:5)`
  yüksekliğinde. Web (Playwright): 390x844'te 414 px (3:4 520'ydi), 360x640'ta 210 px, 412x915'te 485 px; üç boyutta da
  altında sohbet mesajlarına en az 140 px kalıyor; reel yine kesilmeden ve ortada. Dikey video testi 44/44, eski testler geçti.

## 1.8.6 (26 Kasım 2026): bu ortamda çalıştırılanlar
- Sunucu: `cd backend && pytest -q tests/test_resolver_sources.py tests/test_services.py` → 111 geçti (ağ kapalı). Yeni:
  site listesinde Reddit `app_only` + `beta`. Instagram eklenmedi: oynatıcısı dışarıdan kontrol edilemiyor, dosyaları yalnızca
  instagram.com'da açılıyor; senkron olmadan kaynak eklenmiyor (bağlantı `no_sync_source` alır).
- Web (Playwright, Chromium, ağ taklit): dikey videolar 39 kontrol (reel 3:4 resimde kesilmeden ve ortada, /watch arkasındaki
  dikey video Facebook'un çerçevesinden anlaşılır, masaüstünde 16:9 kalır, kendi oynatıcımızda dosyanın şekli, sonraki video
  öncekinin şeklini almaz, yatay telefon, TikTok/Shorts/normal YouTube); hata kutusunda oynatıcının kendi sözü; web listesinde
  Reddit yok, "Reddit: yalnızca mobil uygulamada (beta)" notu var. Eski testler (kick, kontroller, 1.8.4, 1.8.5 51/51, Drive) geçti.
- Uygulama: dedektör (TikTok Paylaş → Bağlantıyı kopyala: clipboard API, gizli metin + execCommand, seçim, clipboardData,
  paylaşım sayfası; sarmalayıcının özniteliğindeki video kimliği), yardımcılar (kopyalanan bağlantı, TikTok kısa bağlantıları,
  Shorts adresi, Instagram'ın teklif edilmemesi, yardımcı alan adları), App.tsx paketlenir, `tsc` temiz, 47/47 birim testi.
- Gerçek telefonda denenmedi (bkz. BEKLEYENLER).

## 1.8.5 (26 Kasım 2026): bu ortamda çalıştırılanlar
- Sunucu: `cd backend && pytest -q tests/test_resolver_sources.py tests/test_services.py` (ağ kapalı; Facebook'un yanıtları
  taklit). Yeni: Facebook paylaşım bağlantıları (fb.watch, /share/v|r|p/) yönlendirmeden, giriş sayfasının `next=`
  değerinden, sayfanın og:url / canonical adresinden videonun adresine çevrilir; Facebook bir şey söylemezse `fb_short`,
  başka bir siteye yönlendirirse ya da 5 adımda bitmezse hiçbir şey. `test_nexora_api.py`'ye: sıraya eklenen bağlantının
  `item_id`'si, aynı yüklemenin iki kez aynı anda tamamlanması (GitHub Actions'ta canlı sunucuyla çalışır).
- Web (Chrome, Playwright, taklit sunucu): oynat ya da sıraya ekle kuralı (oda boşsa ilki oynar, sonrakiler sıraya,
  "Şimdi oynat"), uygulamayla protokol v2 (seçim numarası, sıra, yeniden yüklenince ikinci kez eklenmemesi, sonuç
  mesajları, eski uygulama), webde "Sitelerde gez"in art arda iki bağlantı alması, Reddit'i tarayıcının okuması (Node'da
  taklit fetch ile: gönderi, paylaşım bağlantısı, crosspost, CORS reddi), ana sayfanın `?shared=1` notu: 51 + 8 kontrol.
  Oda sahibi başka uygulamadayken: telefonun durdurduğu video odaya yayınlanmaz, dönünce oynatıcı odanın olduğu yere
  gelir, otomatik oynatma reddedilirse oda sahibinin kendi dokunuşu yine yayınlanır: 10 kontrol. Eski web, oynatıcı
  düğmeleri, Kick ve eşitleme testleri yeniden geçti.
- Yükleme (Node, taklit sunucu ve XHR): 60 parçalı dosyada eski kod hata verip ilerleme çubuğunu oynatmaya devam ediyor
  ve hiç bitmiyor (sorun yeniden üretildi), yeni kod bitiriyor; duran bir parça yeniden gönderiliyor; tamamlama isteği
  bağlantı yüzünden iki kez kaybolursa üçüncüde bitiyor; sunucu bir parçayı kesin reddederse öbür parçalar da duruyor ve
  ekran bir daha "yükleniyor"a dönmüyor; iptal "iptal" olarak bitiyor.
- Uygulama: `npm test` (47 test: seçimlerin bekletilmesi ve sonuçları, paylaşılan metinden bağlantı, Facebook paylaşım
  bağlantısı, tarayıcı kimliği, MainActivity.kt değişikliği), algılayıcı ve tarayıcı yardımcıları (Chromium'da taklit
  sayfalar), App.tsx'in esbuild ile paketlenmesi. `tsc --noEmit` burada React Native tipleri olmadığı için ancak React
  Native taklit edilerek çalıştı (uygulamanın kendi kodu temiz); gerçek tip denetimi GitHub Actions'ta.
- Burada yapılamayanlar: Kotlin ve `expo prebuild` (Android SDK yok; yalnızca GitHub Actions'taki derleme derler),
  gerçek telefon, canlı TikTok / Facebook / Reddit. Bkz. `docs/BEKLEYENLER.md` (1.8.5).

## 1.8.4 (26 Kasım 2026): bu ortamda çalıştırılanlar
- Sunucu: `cd backend && pytest -q tests/test_resolver_sources.py tests/test_services.py` (ağ kapalı; X, TikTok,
  Kick, Reddit yanıtları taklit). Yeni: X dosyası Referer ile 403 / Referer'sız 200 → `referrer_policy`; ikisi de
  403 → `source_locked`; TikTok oEmbed 400 → `tiktok_unavailable`; fotoğraf gönderisi → `tiktok_photo`.
  `test_nexora_api.py`, `test_client_errors.py`, `test_devices.py` canlı sunucu + MongoDB ister: GitHub Actions'ta çalışır.
- Web (Chrome 153, Playwright, taklit sunucular): Referer'ı reddeden video sunucusu (çerçeveyle oynar, ikinci deneme,
  tek hata, altyazı çerçevede), Twitch dik ekran (360×203 alanda Twitch'in sayfası ≥400×300), web "Sitelerde gez"
  (kopyalanan bağlantı dönünce kendiliğinden gelir, izin yoksa düğme gösterilir), hata yalnızca bir kez (kutunun
  altında; kutu ekranda değilse bildirim). Eski eşitleme, bağlantı ve oda testleri de yeniden geçti.
- Oynatıcı düğmeleri, hem normal hem X'in Referer'sız çerçevesinde (Chrome 153, dokunmatik): oynat / durdur, +10 / −10 sn,
  ilerleme çubuğuna dokunma, ses, sessiz, hız 1.5×, altyazı (odanın dosyası listede ve açılıyor), sağ tarafa çift
  dokunma +10 sn. HLS: ağ kesilince yükleme 3 kez yeniden başlar (1, 2, 3 sn arayla), dördüncüde hata.
- Kick: kanal sunucumuza verilmezse ya da yayın başka sitelere kapalıysa canlı kanal Kick'in resmî oynatıcısında açılır
  ve oda onu yine yönetir (sunucu testi + odada test: oda sahibi "Yayını herkese başlat" ile açar, alttaki düğmeyle
  durdurur ve yeniden başlatır, oda her seferinde oynat / durdur'u duyar; misafir düğme görmez, odanın oynat / durdur'una
  uyar; oynatıcının üstüne bir şey çizilmez).
- Uygulama: `tsc --noEmit` (strict), `npm test` (31 test), tarayıcı yardımcıları ve enjekte edilen algılayıcı
  (Chromium'da taklit TikTok / X / Kick / Reddit / YouTube sayfaları).
- Gerçek telefonda ve canlı sitelerde denenmedi: bkz. `docs/BEKLEYENLER.md` (1.8.4).

## İki fiziksel telefon prosedürü (YAPILMADI — kullanıcı yapmalı)
1. Telefon A: oda kur, MP4 bağlantısı ayarla. Telefon B: davet bağlantısıyla katıl.
2. Sync panelini (Activity simgesi) iki cihazda aç.
3. Play → 30 sn bekle → Pause → ileri sar 60 sn → geri sar → video değiştir.
4. B'nin Wi-Fi'ını 20 sn kapat/aç; uygulamayı arka plana alıp 30 sn sonra dön.
5. B ağ hızını düşür (geliştirici ayarı / hücresel).
6. "Ölçüm raporu" → `avg/max/>2s/latency` değerlerini kaydet; ham veri `GET /api/rooms/{code}/metrics/summary`.

Kabul: oda ve playback state'i her adımdan sonra korunmalı; >2 sn olaylar raporlanmalı.

## Platform build'leri
- Android: `cd apps/android && ./gradlew assembleDebug testDebugUnitTest -PnexoraApi=https://...` (bu ortamda **çalıştırılamadı**).
- iOS: `cd apps/ios && xcodegen && xcodebuild -scheme NexoraWatch -destination 'platform=iOS Simulator,name=iPhone 15' test` (**çalıştırılamadı**).
