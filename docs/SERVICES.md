# Uygulamanın kendi sayfa oynatıcısı: Instagram (beta, 1.8.6) ve abonelik servisleri (1.8.3'ten beri kapalı)

Bazı kaynakların oynatıcısı bir web sayfasının içinden (iframe) yönetilemez. Bunlar **yalnızca mobil uygulamada**, her
telefonda uygulamanın içindeki ayrı bir WebView'da (`apps/mobile/src/screens/ServicePlayer.tsx`) kaynağın kendi sayfası
olarak açılır. Sayfaya eklenen kontrol betiği (`apps/mobile/src/core/serviceController.ts`, `CONTROLLER_SRC`) sayfanın
`<video>` öğesini kumanda gibi yönetir: oynat / durdur / sar. Odadaki kart (`frontend/src/components/player/ServiceCard.jsx`)
`usePlaybackSync` için normal bir oynatıcı gibi davranır. Görüntüye ve sese dokunulmaz; hiçbir şey kopyalanmaz,
kaydedilmez, indirilmez, proxy'lenmez.

## Instagram (beta, 1.8.6)

1. Instagram yalnızca uygulamanın tarayıcısından eklenir (referer instagram.com). `backend/resolver.py`
   `_instagram_app` şu videoyu döner: `kind: "service"`, `service: "instagram"`, `url` = gönderinin adresi,
   `embed_url` = Instagram'ın resmî gömme sayfası (`https://www.instagram.com/{reel|p}/<kod>/embed/`),
   `capabilities {seek, sync, app_only}`, `beta: true`. Webde yapıştırılan bağlantı `app_only` yanıtını alır.
   Instagram'a sunucudan hiçbir istek atılmaz.
2. Odadaki her telefonun uygulaması (`caps` içinde `instagram_player`) kartı gösterir ve gömme sayfasını
   **kendiliğinden** açar (`service_open`); kimsenin bir düğmeye basması gerekmez. `App.tsx` yalnızca tam olarak bir
   gönderinin gömme sayfasını kabul eder (`serviceUrlOk`). Sayfa telefonun kendi Chrome kimliğiyle açılır (uygulamanın
   tarayıcısı gibi); üst sayfa yalnızca Instagram'da (ve Facebook ile girişte) kalır, başka siteye giden bağlantı açılmaz.
3. Instagram videoyu ancak oynat düğmesine dokunulunca kurar. Kontrol betiği bu yüzden:
   - sayfa yüklenince `page` bildirir (`video: false`, henüz video yok);
   - oda oynarken sayfada video yoksa (ya da videonun üstünde Instagram'ın resmi duruyorsa) Instagram'ın oynat
     düğmesine, o yoksa resmin ortasındaki, resmin kendi parçası olan öğeye dokunur; en fazla 3 kez, 3 sn arayla.
     Dokunulan yer bir bağlantıysa yalnızca aynı gönderiye gidiyorsa dokunur (gönderinin kendi sayfası açılırsa video
     orada da aynı şekilde yönetilir);
   - sayfada bir kutu açıksa (çerez tercihi, giriş) hiçbir şeye dokunmaz ve kişiden Instagram'ın oynat düğmesine bir
     kez dokunmasını ister (`tap: true`: uygulama sayfanın üstünde, kart odada yazar). Çerez tercihini her zaman kişi yapar;
   - videoyu yalnızca izlenen gönderinin sayfalarında arar: profildeki ya da akıştaki videolar odanın videosu değildir,
     onlara dokunulmaz (kart "bu videoya geri dön" der);
   - oda sahibinin video oluşmadan gelen yeri (sayfa video ortasında yeniden açıldı) video oluşunca uygulanır; oda
     sahibinin kendi dokunuşu hiçbir zaman geri alınmaz (durdurulmaz);
   - kendi kendine başa dönen (loop) reels'te misafirin uzaklığı döngü üzerinden ölçülür (başa dönüşte ileri geri
     sarma olmaz);
   - gömme sayfasının kendi viewport'u yoksa telefon genişliği eklenir (sayfa bir çerçeve için yapılmış).
4. Her bildirim sayfanın kimliğini (`pid`) taşır. Kart yeni bir kimlik görünce (sayfa yeniden açıldı ya da başka bir
   adrese gitti) odanın durumunu o sayfaya yeniden verir (`onReady`) ve rolünü düzeltir. Sayfada video yokken kart
   "yükleniyor" sayılır: oda sahibinin telefonu bu sırada odaya hiçbir şey yayınlamaz (oda başa sarılmaz).
5. Uygulamada sayfa tam ekran açılır; **Odaya dön** onu köşede dik bir kutuya alır (oynamaya devam eder), kutuya
   dokununca büyür. Çarpı ya da geri tuşu kapatır; kartta **Tekrar aç** vardır.
6. Web sitesinde kart "Instagram videoları yalnızca Nexora uygulamasında, odayla senkron izlenir" der; uygulamanın eski
   sürümünde (`instagram_player` yok) "uygulamanın yeni sürümü gerekiyor" der. İkisinde de bir şey açılmaz.

### Instagram'da bilinen riskler

- **Gerçek sayfa denenemedi:** Instagram'ın gerçek gömme sayfası bu ortamdan açılamadı. Testler davranışı taklit eden
  sayfalarla yapıldı (oynat düğmesine dokununca video kuran, resmi yalnızca bir bağlantı olan, videoyu resmin altında
  tutan, çerez kutusu açan sayfalar). Instagram sayfasını değiştirirse dokunma işe yaramayabilir; o zaman kişiden bir
  kez dokunması istenir, eşitleme yine çalışır.
- **Meta'nın kuralları:** betik yalnızca kişinin kendi telefonunda, kişinin açtığı gömme sayfasında oynat / durdur / sar
  yapar; veri çekmez. Hukuki değerlendirme yapılmadı.
- Her telefon Instagram'ın sayfasını kendisi yükler: Meta, IP adresi ve çerezler gibi verileri kendi politikasıyla
  işleyebilir (gizlilik metninde yazıyor).

## Abonelik servisleri (1.8.3'ten beri kapalı)

> **Durum (25 Kasım 2026, 1.8.3):** Nexora DRM korumalı / abonelikli platform sunmuyor. `SERVICES_ENABLED`
> varsayılanı `0`: Netflix, Disney+, Prime Video ve HBO Max bağlantıları diğer abonelik platformları gibi
> `drm_not_allowed` ile reddedilir; uygulama ve sitede bu servisler hiçbir yerde görünmez. Aşağıdaki anlatım kodun
> nasıl çalıştığını kayıt için tutar; açmak için sunucuda `SERVICES_ENABLED=1` gerekir (önerilmez).

Netflix, Disney+, Prime Video ve HBO Max (Max) **yalnızca Nexora mobil uygulamasında**, herkesin **kendi hesabıyla**
izlenir. Nexora görüntüye dokunmaz; sadece oynat / durdur / sar komutlarını odadaki kişiler arasında eşitler
(kumanda gibi). Web sitesinde bu bağlantılar için "Bu servis yalnızca uygulamada" kartı görünür.

### Nasıl çalışır

1. Oda sahibi servisin izleme bağlantısını yapıştırır (ör. `https://www.netflix.com/watch/80100172`).
   `backend/services.py` bağlantıyı tanır ve `kind: "service"` döner: `service` (`netflix` / `disney` / `prime` / `max`),
   düzgün `url`, başlık olarak servisin adı ve `capabilities {sync: true, app_only: true}`.
   Servisin sitesine hiçbir istek atılmaz (sayfa okunmaz, başlık çekilmez).
2. Web uygulaması oynatıcı yerine `ServiceCard` gösterir (`frontend/src/components/player/ServiceCard.jsx`):
   servis harfi ve rengi, "Beta" etiketi, "Bu içerik yalnızca Nexora uygulamasında, kendi … hesabınla izlenir."
   Bu sitelerin hiçbiri iframe içinde açılmaz.
3. Uygulamada (`caps` içinde `service_player` varsa) **Uygulamada aç** düğmesi `service_open` mesajı gönderir.
   `App.tsx` yalnızca o servisin kendi https adresini kabul eder (`serviceUrlOk`) ve `ServicePlayer` açılır
   (`apps/mobile/src/screens/ServicePlayer.tsx`): servisin kendi sayfası bir WebView'da, uygulamanın ortak çerez
   deposuyla (kişi bir kez giriş yapar, sonra girişli kalır), masaüstü tarayıcı kimliğiyle (servisler telefon
   tarayıcısını kendi uygulamalarına yönlendiriyor).
4. Sayfaya bir kontrol betiği eklenir (`apps/mobile/src/core/serviceController.ts`, `CONTROLLER_SRC`):
   - sayfanın ana `<video>` öğesini bulur (MutationObserver, servisler oynatıcıyı sonradan kurar),
   - `{playing, position, duration}` bilgisini play / pause / seeked anında ve timeupdate ile en çok saniyede bir bildirir,
   - odadan gelen `play`, `pause`, `seek(t)` komutlarını uygular,
   - misafirde sapma düzeltmesi: fark 1,5 sn'den büyükse sarar, küçükse dokunmaz,
   - misafir kilidi: misafirin sayfada kendi bastığı oynat/durdur/sar geri alınır, oda sahibinin durumuna dönülür,
   - Netflix: `video.currentTime` ile sarmak Netflix oynatıcısını bozar; bu yüzden sayfanın kendi oynatıcı API'si
     kullanılır (`netflix.appContext.state.playerApp.getAPI().videoPlayer` → oturum → `seek(ms)` / `play()` / `pause()`).
     Diğer servislerde video öğesi kullanılır.
5. Bildirimler `window.__nexoraService(...)` ile odaya (ServiceCard) gider. ServiceCard, `usePlaybackSync` için normal
   bir oynatıcı gibi davranır: oda sahibinin hareketleri odaya yayınlanır, misafirler `follow` komutlarıyla takip eder.
6. Oda sohbetine dönmek için **Odaya dön** düğmesi sayfayı köşede küçük bir kutuya alır (oynamaya devam eder);
   kutuya dokununca tekrar büyür. Çarpı ya da Android geri tuşu servis sayfasını kapatır.

### Ne yapılmaz

- Akışa erişilmez: görüntü/ses okunmaz, kopyalanmaz, kaydedilmez, indirilmez, proxy'lenmez, adresi çıkarılmaz.
- DRM'e dokunulmaz; DRM'li oynatmayı servisin sayfası ve telefonun WebView'u kendisi yapar.
- Kimsenin hesabı paylaşılmaz; Nexora şifre ya da çerez görmez, sunucuya göndermez.
- Web sitesinde bu servisler oynatılmaz.

### Bilinen riskler

- **Servis kuralları:** servislerin kullanım şartları otomasyonu ve kendi uygulamaları dışındaki oynatmayı kısıtlayabilir.
  Hukuki değerlendirme yapılmadı.
- **Google Play incelemesi:** başka servislerin sayfasını uygulama içinde açıp kontrol etmek inceleme ya da marka
  şikâyeti sebebi olabilir. Servis adları ve renkleri yalnızca tanıtım için; resmî logo kullanılmıyor.
- **Sayfa değişiklikleri:** servisler sayfalarını ya da Netflix'in oynatıcı API'sini değiştirirse eşitleme bozulabilir
  ("video bulunamadı" uyarısı çıkar).
- **DRM / cihaz:** bazı servisler WebView'da oynatmayı ya da yüksek kaliteyi engelleyebilir (Widevine seviyesi,
  tarayıcı kimliği kontrolü).

## Test edilenler ve edilemeyenler

- Instagram (1.8.6), test edildi: kontrol betiği Chromium'da, Instagram'ı taklit eden sayfalarda (37 kontrol: video
  ancak oynat düğmesine dokununca kurulur / resim yalnızca gönderiye bağlantı / video resmin altında / çerez kutusu;
  misafir ve oda sahibi; profil sayfası; geri dönüş; loop). İki telefonla uçtan uca oda (25 kontrol): gerçek oda sayfası
  (Stage → ServiceCard, gerçek `usePlaybackSync`), App.tsx + ServicePlayer'ın yaptığını yapan bir uygulama taklidi
  (`service_open` denetimi, her yüklemede betik, komut ve bildirim aktarımı); oda sahibinin oynat / durdur / sar'ı
  misafirde, misafir kilidi, oda sahibinin sayfayı kapatıp video ortasında yeniden açması; web ve eski uygulama kartı.
  Sunucu testleri, uygulamanın `tsc` ve birim testleri.
- Abonelik servisleri, test edildi: bağlantı tanıma (`backend/tests/test_services.py`), kontrol betiği (Node birim
  testleri ve Chromium'da sahte bir video sayfası ile sahte bir "netflix" API'si: oynat/durdur/sar/sapma/kilit/bildirim),
  ServiceCard (web ve sahte uygulama köprüsüyle uçtan uca), mobil dosyaların derlenmesi.
- Test edilemedi: gerçek Instagram (gerçek gömme sayfası, video sayfada mı oynuyor, giriş / çerez soruları), gerçek
  servisler (giriş, DRM, gerçek sayfalar), gerçek telefonlar ve Android WebView, Play incelemesi.

## Kapatma

- Instagram: sunucunun `.env` dosyasında `ALLOWED_SITES` listesi `instagram.com` olmadan yazılırsa Instagram hiçbir yerde
  sunulmaz. Uygulama: `App.tsx` `caps` listesinden `"instagram_player"` çıkarılırsa kart "yeni sürüm gerekiyor" der.
- Servisler, sunucu: `SERVICES_ENABLED=0` (`backend/config.py`). Bu servislerin bağlantıları yine diğer abonelik
  platformları gibi engellenir (`drm_not_allowed`); `/api/config` içinde `services_enabled: false` döner. Odada o an
  açık olan bir servis videosu kartta kalır; oda sahibi başka video seçince kalkar.
- Servisler, uygulama: `App.tsx` içindeki `caps` listesinden `"service_player"` çıkarılırsa web kartı "uygulamanın yeni
  sürümü gerekiyor" der ve servis sayfası açılmaz. Uygulamanın `FALLBACK_CONFIG`'i (sunucuya ulaşılamazken) bu özelliği
  açmaz; servis videosu zaten yalnızca sunucu izin verdiğinde odaya eklenebilir.
