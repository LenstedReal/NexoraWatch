# ARCHITECTURE

```
backend/              FastAPI + MongoDB — oda, playback, WS, yükleme, ölçüm (Docker + docker-compose)
apps/mobile/          Expo (React Native, TypeScript) — Android + iOS tek kod tabanı; APK GitHub Actions'ta üretilir
frontend/             React web istemcisi (aynı API); metinler frontend/src/i18n/locales.json (tr, en, de)
deploy/Caddyfile      İsteğe bağlı HTTPS ters vekil
docs/                 PLAYBACK-SYNC, STORAGE, SECURITY, TESTING
```

- Tek backend süreci; WS fan-out süreç içi (`hub.py`). Yatay ölçek için Redis pub/sub veya Mongo change streams gerekir.
- Video verisi asla WS'den geçmez; her cihaz kaynağı kendi bağlantısından oynatır.
- Mobil senkron motoru (`apps/mobile/src/core/sync.ts`) saf TypeScript'tir ve birim testlidir; web istemcisiyle paylaşılmak üzere tasarlandı.
- Web'den video algılama: istemci sayfadaki video adresini bulur, `PUT /api/rooms/{code}/video` gövdesinde `url` + isteğe bağlı `referer` / `title` gönderir; doğrudan/HLS kaynaklarda `video.headers = {"Referer": ...}` döner.
- Eski Emergent depolama sürücüsü kaldırıldı; varsayılan yerel disk (`MEDIA_DIR`), Oracle Object Storage isteğe bağlı.
- Güvenlik değişiklikleri: `/api/media/{id}/stream` imzası tüm sürücülerde zorunlu; `GET /api/rooms/{code}/metrics/summary` katılımcı kimliği (`participant_id` + `token`) ister; rate limit istemci IP'sini uvicorn `--proxy-headers` üzerinden alır (X-Forwarded-For'a doğrudan güvenilmez).
- Uygulamanın kendi sayfa oynatıcısı (`apps/mobile/src/screens/ServicePlayer.tsx` + `src/core/serviceController.ts`): oynatıcısı bir web
  sayfasından yönetilemeyen kaynaklar (Instagram, 1.8.6, beta) her telefonda uygulamanın içinde ayrı bir WebView'da açılır; eklenen betik
  sayfanın `<video>` öğesini kumanda gibi yönetir, odadaki kart (`ServiceCard.jsx`) `usePlaybackSync` için oynatıcı gibi davranır
  (docs/SERVICES.md).
- WebRTC sesli sohbet / P2P **uygulanmadı**.
