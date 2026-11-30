# Bildirimler (davet push'u) — kurulum

Nexora Watch hesap istemez. Uygulama/site rastgele bir cihaz kimliği tutar (`nx:dev`). İki cihaz aynı odada
en az 2 dakika birlikte kalınca sunucu bunu "birlikte izlediniz" olarak kaydeder (yalnızca iki cihaz görür,
90 gün sonra silinir). Odadan "Davet et" ile bu kişilere bildirim gönderilebilir. Bildirimler Firebase Cloud
Messaging (FCM HTTP v1) ile gider. Firebase kurulmadan her şey çalışır; yalnızca bildirim gitmez
(API `{"sent": false, "reason": "push_not_configured"}` döner).

## 1. Firebase projesi
1. https://console.firebase.google.com → **Proje ekle** (Analytics gerekmez).
2. **Android uygulaması ekle** → paket adı: `com.lenstedreal.nexorawatch`.
3. `google-services.json` dosyasını indir.

## 2. Uygulama (GitHub Actions)
1. Dosyayı base64 yap: `base64 -w0 google-services.json`
2. GitHub → Settings → Secrets and variables → Actions → **New repository secret**:
   ad `GOOGLE_SERVICES_JSON`, değer: base64 çıktısı.
3. `android.yml` bu secret varsa dosyayı `apps/mobile/google-services.json` olarak yazar; `app.config.js`
   dosya varsa `android.googleServicesFile` ekler. Secret yoksa uygulama yine derlenir, bildirim kapalı olur.
   Dosyayı depoya koyma (`.gitignore`'da).

## 3. Sunucu
1. Firebase → Proje ayarları → **Hizmet hesapları** → **Yeni özel anahtar oluştur** (JSON iner).
2. Sunucudaki `~/Nexora-Watch/.env` dosyasına, JSON dosyasının base64 hâli tek satır olarak girer:
   `FCM_SERVICE_ACCOUNT_B64=<base64>` (Termux'tan ssh ile; anahtar sohbete ya da depoya yazılmaz).
   Alternatif: `FCM_SERVICE_ACCOUNT_JSON=<dosya yolu>`.
3. Bir sonraki dağıtım (main'e push) backend'i bu ayarla yeniden başlatır. `PyJWT[crypto]` gerekli (RS256 imza).

## API
- `POST /api/devices {device_id, secret}` — cihazı kaydet (sonraki isteklerde `X-Nexora-Device` / `X-Nexora-Key`).
- `POST /api/devices/me/push {token, platform}` — FCM cihaz anahtarı (`getDevicePushTokenAsync`).
- `GET /api/devices/me/people` — en çok 30 kişi; `DELETE /api/devices/me/people/{id}` ya da hepsi.
- `POST /api/rooms/{kod}/invite {participant_id, token, to}` — saatte en çok 10 davet; yalnızca birlikte izlenen kişiye.
  Bildirim: başlık "Nexora Watch", metin "<takma ad> seni odasına çağırıyor", veri `{room, url: nexora://room/KOD}`.

## Bağlı cihazlar (1.8.8)
Aynı kişinin uygulaması ve sitesi (ya da iki telefonu) "Birlikte izlediklerin" listesini ortak görsün diye cihazlar tek
kullanımlık bir kodla bağlanır. Hesap yok: sunucu yalnızca bağlanan cihaz kayıtlarına aynı `group` değerini yazar.
- `GET /api/devices/me/link` → `{linked, devices}`.
- `POST /api/devices/me/link-code` → `{code, expires_in: 600}`: 6 karakter (I, O, 0, 1 yok), 10 dakika geçerli, tek
  kullanımlık; cihaz başına tek canlı kod (yenisi eskisini siler); cihaz başına saatte en çok 10 kod.
- `POST /api/devices/me/link {code}` → bu cihaz (ve zaten bağlı olduğu cihazlar) kodu üreten cihazın grubuna katılır;
  en çok 5 cihaz. Hatalar: `link_code_invalid` (404), `link_self` (400, kendi kodu), `link_full` (409). Deneme sınırı:
  cihaz başına saatte 10, IP başına saatte 30.
- `DELETE /api/devices/me/link` → bu cihaz gruptan çıkar; grupta tek cihaz kalırsa onun grubu da silinir.
- `GET /api/devices/me/people` bağlı cihazların hepsinin birlikte izlediklerini kişi başına tek satır verir (karşı
  tarafın bağlı cihazları da tek satır); kişinin kendi cihazları listede çıkmaz. "Unut" ve "Hepsini unut" bağlı
  cihazların hepsinde geçerli. Davet, kişinin bildirim anahtarı olan cihazlarından en son görülenine gider.
- Arayüz: ana sayfada "Birlikte izlediklerin" altında "Cihazlarını bağla" (Kod al / Kod gir). Kod gösteren cihaz 3
  saniyede bir ve sayfaya dönülünce durumu sorar. `/bagla/KOD` adresi kodu doldurur, kişi "Bağla" ile onaylar (yalnızca
  kendi kodu için: başkasının koduyla listeler ortak olur, sayfa bunu yazar). Android'in tarayıcısında "Bu telefondaki
  uygulamada aç" aynı adresi uygulamada açar (`intent://…;package=com.lenstedreal.nexorawatch`). Ayarlar → Verilerimi
  sil önce cihazın bağlantısını kaldırır.

## Henüz doğrulanmadı
- Gerçek FCM gönderimi burada denenemedi (ağ ve Firebase projesi yok); testler sahte gönderici kullanır.
