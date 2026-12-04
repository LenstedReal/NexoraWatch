"""Devices / watched-together / invite rules (devices.py), in process with a fake push sender.
Needs the backend deps and a MongoDB (MONGO_URL), or the local in-memory stand-ins (PYTHONPATH=<shim dir>)."""
import asyncio
import os
import sys
import uuid
from datetime import timedelta

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("DB_NAME", "nexora_test_devices_" + uuid.uuid4().hex[:6])
httpx = pytest.importorskip("httpx")
import devices as D  # noqa: E402
import rooms as R  # noqa: E402
import server  # noqa: E402
from db import db  # noqa: E402

sent = []


async def fake_push(token, title, body, data):
    sent.append((token, title, body, data))
    return True, None


# One event loop for every test in this file. The database client (Motor) binds to the loop it is first used in;
# asyncio.run() closes its loop when it returns, so a second asyncio.run() met a client tied to a closed loop
# ("RuntimeError: Event loop is closed": the 1.8.8 / 1.8.9 CI failure of test_device_links).
_LOOP = asyncio.new_event_loop()


def run(coro):
    return _LOOP.run_until_complete(coro)


@pytest.fixture(scope="module", autouse=True)
def _close_loop():
    yield
    _LOOP.close()


async def _flow():
    D.push_sender = fake_push
    D.invite_limiter.hits.clear()
    D.register_limiter.hits.clear()
    t = httpx.ASGITransport(app=server.app)
    async with httpx.AsyncClient(transport=t, base_url="http://t") as c:
        devs = []
        for _ in range(3):
            d = {"device_id": uuid.uuid4().hex, "secret": uuid.uuid4().hex}
            r = await c.post("/api/devices", json=d)
            assert r.status_code == 200, r.text
            devs.append(d)
        h = [{"X-Nexora-Device": d["device_id"], "X-Nexora-Key": d["secret"]} for d in devs]
        # same id, wrong secret -> refused
        r = await c.post("/api/devices", json={"device_id": devs[0]["device_id"], "secret": "x" * 20})
        assert r.status_code == 409
        r = await c.get("/api/devices/me/people", headers={"X-Nexora-Device": devs[0]["device_id"], "X-Nexora-Key": "bad" * 8})
        assert r.status_code == 403
        # test notification to your own phone: needs a push token, then it is sent to that token only
        D.test_limiter.hits.clear()
        r = await c.post("/api/devices/me/test-push", headers=h[2])
        assert r.json() == {"ok": True, "sent": False, "reason": "no_push_token"}
        assert (await c.post("/api/devices/me/test-push")).status_code == 401
        await c.post("/api/devices/me/push", json={"token": "tok-self-123456", "platform": "android"}, headers=h[2])
        n0 = len(sent)
        r = await c.post("/api/devices/me/test-push", headers=h[2])
        assert r.json()["sent"] is True and sent[n0][0] == "tok-self-123456" and sent[n0][3] == {"test": "1"}
        for _ in range(4):
            await c.post("/api/devices/me/test-push", headers=h[2])
        assert (await c.post("/api/devices/me/test-push", headers=h[2])).status_code == 429
        await c.post("/api/devices/me/push", json={"token": None}, headers=h[2])
        del sent[n0:]
        # A hosts, B joins with device, C joins without device (old client)
        r = await c.post("/api/rooms", json={"nickname": "Ayşe"}, headers=h[0])
        host = r.json()
        code = host["room"]["code"]
        r = await c.post(f"/api/rooms/{code}/join", json={"nickname": "Bora"}, headers=h[1])
        guest = r.json()
        r = await c.post(f"/api/rooms/{code}/join", json={"nickname": "Can"})
        assert r.status_code == 200
        ids = [host["participant"]["id"], guest["participant"]["id"]]
        # not yet 2 minutes together -> nothing
        await D.record_room_pairs(code, ids)
        assert (await c.get("/api/devices/me/people", headers=h[0])).json()["people"] == []
        later = D._now() + timedelta(seconds=D.TOGETHER_S + 1)
        await D.record_room_pairs(code, ids, now=later)
        people = (await c.get("/api/devices/me/people", headers=h[0])).json()["people"]
        assert [p["nickname"] for p in people] == ["Bora"] and people[0]["can_invite"] is False
        assert [p["nickname"] for p in (await c.get("/api/devices/me/people", headers=h[1])).json()["people"]] == ["Ayşe"]
        assert (await c.get("/api/devices/me/people", headers=h[2])).json()["people"] == []
        auth = {"participant_id": host["participant"]["id"], "token": host["token"]}
        # invite before B has a push token: recorded, not sent
        r = await c.post(f"/api/rooms/{code}/invite", json={**auth, "to": devs[1]["device_id"]}, headers=h[0])
        assert r.json() == {"ok": True, "sent": False, "reason": "no_push_token"}
        r = await c.post("/api/devices/me/push", json={"token": "fcm-token-bbbbbbbb", "platform": "android"}, headers=h[1])
        assert r.json()["push"] is True
        r = await c.post(f"/api/rooms/{code}/invite", json={**auth, "to": devs[1]["device_id"]}, headers=h[0])
        assert r.json()["sent"] is True
        assert sent[-1][0] == "fcm-token-bbbbbbbb" and sent[-1][2] == "Ayşe seni odasına çağırıyor" and sent[-1][3]["room"] == code
        # C was never watched with -> refused; no device header -> 401; not in room -> 403
        r = await c.post(f"/api/rooms/{code}/invite", json={**auth, "to": devs[2]["device_id"]}, headers=h[0])
        assert r.status_code == 403 and r.json()["code"] == "not_watched_together"
        r = await c.post(f"/api/rooms/{code}/invite", json={**auth, "to": devs[1]["device_id"]})
        assert r.status_code == 401
        r = await c.post(f"/api/rooms/{code}/invite", json={"participant_id": "x", "token": "y", "to": devs[1]["device_id"]}, headers=h[0])
        assert r.status_code == 403
        # rate limit: 10 per hour per device (2 used)
        codes = [(await c.post(f"/api/rooms/{code}/invite", json={**auth, "to": devs[1]["device_id"]}, headers=h[0])).status_code
                 for _ in range(9)]
        assert codes == [200] * 8 + [429]
        # without a configured sender: push_not_configured
        D.push_sender = D.fcm_send
        D.invite_limiter.hits.clear()
        os.environ.pop("FCM_SERVICE_ACCOUNT_JSON", None)
        r = await c.post(f"/api/rooms/{code}/invite", json={**auth, "to": devs[1]["device_id"]}, headers=h[0])
        assert r.json()["reason"] == "push_not_configured"
        # forget one (only for me), then forget all
        r = await c.delete(f"/api/devices/me/people/{devs[1]['device_id']}", headers=h[0])
        assert (await c.get("/api/devices/me/people", headers=h[0])).json()["people"] == []
        assert len((await c.get("/api/devices/me/people", headers=h[1])).json()["people"]) == 1
        await c.delete("/api/devices/me/people", headers=h[1])
        assert (await c.get("/api/devices/me/people", headers=h[1])).json()["people"] == []
        # TTL 90 days
        await D.cleanup(D._now() + timedelta(days=91))
        assert await db.watched_pairs.count_documents({}) == 0


def test_devices_people_invite():
    run(_flow())


async def _links():
    """1.8.8: linked devices share one "watched together" list (devices.py)."""
    D.push_sender = fake_push
    for lim in (D.register_limiter, D.invite_limiter, D.link_code_limiter, D.link_try_limiter, D.link_ip_limiter):
        lim.hits.clear()
    t = httpx.ASGITransport(app=server.app)
    async with httpx.AsyncClient(transport=t, base_url="http://t") as c:
        async def device():
            d = {"device_id": uuid.uuid4().hex, "secret": uuid.uuid4().hex}
            assert (await c.post("/api/devices", json=d)).status_code == 200
            return {"X-Nexora-Device": d["device_id"], "X-Nexora-Key": d["secret"]}, d["device_id"]
        (app_h, _), (web_h, web_id), (fw_h, _), (fa_h, fa_id) = [await device() for _ in range(4)]

        async def names(h):
            return [p["nickname"] for p in (await c.get("/api/devices/me/people", headers=h)).json()["people"]]

        # Aylin's app watched with Fatih's website
        host = (await c.post("/api/rooms", json={"nickname": "Aylin"}, headers=app_h)).json()
        code = host["room"]["code"]
        guest = (await c.post(f"/api/rooms/{code}/join", json={"nickname": "Fatih"}, headers=fw_h)).json()
        ids = [host["participant"]["id"], guest["participant"]["id"]]
        await D.record_room_pairs(code, ids, now=D._now() + timedelta(seconds=D.TOGETHER_S + 1))
        assert await names(app_h) == ["Fatih"] and await names(web_h) == []
        assert (await c.get("/api/devices/me/link", headers=web_h)).json() == {"linked": False, "devices": 1}
        # her website shows a code, her app types it: one list on both
        r = (await c.post("/api/devices/me/link-code", headers=web_h)).json()
        lc = r["code"]
        assert len(lc) == 6 and r["expires_in"] == 600
        r = await c.post("/api/devices/me/link", json={"code": lc}, headers=web_h)
        assert r.status_code == 400 and r.json()["code"] == "link_self"
        r = await c.post("/api/devices/me/link", json={"code": "ZZZZZZ"}, headers=app_h)
        assert r.status_code == 404 and r.json()["code"] == "link_code_invalid"
        r = await c.post("/api/devices/me/link", json={"code": lc.lower()}, headers=app_h)
        assert r.json() == {"ok": True, "linked": True, "devices": 2}
        assert (await c.post("/api/devices/me/link", json={"code": lc}, headers=fa_h)).status_code == 404  # used once
        for h in (app_h, web_h):
            assert await names(h) == ["Fatih"]
            assert (await c.get("/api/devices/me/link", headers=h)).json() == {"linked": True, "devices": 2}
        # Fatih links his app (notifications on) with his website: one row, an invite reaches his app
        await c.post("/api/devices/me/push", json={"token": "fcm-f-app-123456", "platform": "android"}, headers=fa_h)
        fc = (await c.post("/api/devices/me/link-code", headers=fw_h)).json()["code"]
        assert (await c.post("/api/devices/me/link", json={"code": fc}, headers=fa_h)).json()["devices"] == 2
        rows = (await c.get("/api/devices/me/people", headers=web_h)).json()["people"]
        assert [p["nickname"] for p in rows] == ["Fatih"] and rows[0]["can_invite"] is True
        assert set(rows[0]) == {"device_id", "nickname", "last", "can_invite"}
        auth = {"participant_id": host["participant"]["id"], "token": host["token"]}
        n0 = len(sent)
        r = await c.post(f"/api/rooms/{code}/invite", json={**auth, "to": rows[0]["device_id"]}, headers=app_h)
        assert r.json()["sent"] is True and sent[n0][0] == "fcm-f-app-123456"
        # forgetting him on the website forgets him on the app too
        await c.delete(f"/api/devices/me/people/{rows[0]['device_id']}", headers=web_h)
        assert await names(app_h) == [] and await names(fw_h) == ["Aylin"]
        # unlinking: each device on its own again
        assert (await c.delete("/api/devices/me/link", headers=web_h)).json()["linked"] is False
        assert (await c.get("/api/devices/me/link", headers=app_h)).json() == {"linked": False, "devices": 1}
        # an expired code; guessing is limited
        lc2 = (await c.post("/api/devices/me/link-code", headers=web_h)).json()["code"]
        await db.device_links.update_one({"code": lc2}, {"$set": {"expires": D._now() - timedelta(seconds=1)}})
        assert (await c.post("/api/devices/me/link", json={"code": lc2}, headers=app_h)).status_code == 404
        D.link_try_limiter.hits.clear()
        codes = [(await c.post("/api/devices/me/link", json={"code": "QQQQQQ"}, headers=fw_h)).status_code for _ in range(11)]
        assert codes == [404] * 10 + [429]
        assert (await c.post("/api/devices/me/link-code")).status_code == 401
        assert web_id and fa_id


def test_device_links():
    run(_links())


async def _one_room():
    """1.8.9: one open room per person (this device and the devices linked with it), and per nickname + network."""
    for lim in (D.register_limiter, D.link_code_limiter, D.link_try_limiter, D.link_ip_limiter):
        lim.hits.clear()
    t = httpx.ASGITransport(app=server.app)
    async with httpx.AsyncClient(transport=t, base_url="http://t") as c:
        async def device():
            d = {"device_id": uuid.uuid4().hex, "secret": uuid.uuid4().hex}
            assert (await c.post("/api/devices", json=d)).status_code == 200
            return {"X-Nexora-Device": d["device_id"], "X-Nexora-Key": d["secret"]}
        a, b, linked = await device(), await device(), await device()
        first = (await c.post("/api/rooms", json={"nickname": "Kerem", "name": "Film"}, headers=a)).json()
        code = first["room"]["code"]
        # the same device again: refused, with its open room
        r = await c.post("/api/rooms", json={"nickname": "Kerem"}, headers=a)
        assert r.status_code == 409 and r.json()["code"] == "room_exists"
        assert r.json()["room"] == {"code": code, "name": "Film"}
        # a linked device: the same person
        lc = (await c.post("/api/devices/me/link-code", headers=a)).json()["code"]
        assert (await c.post("/api/devices/me/link", json={"code": lc}, headers=linked)).json()["devices"] == 2
        r = await c.post("/api/rooms", json={"nickname": "Kerem K"}, headers=linked)
        assert r.status_code == 409 and r.json()["room"]["code"] == code
        # "close it and open a new one": the old room is closed for everyone
        r = await c.post("/api/rooms", json={"nickname": "Kerem", "replace": True}, headers=linked)
        assert r.status_code == 200 and r.json()["room"]["code"] != code
        new_code = r.json()["room"]["code"]
        assert (await c.get(f"/api/rooms/{code}")).json()["code"] == "room_closed"
        # an unlinked device with the same nickname from the same network: refused, the code is not given out
        r = await c.post("/api/rooms", json={"nickname": " kerem "}, headers=b)
        assert r.status_code == 409 and r.json()["code"] == "room_exists_here" and "room" not in r.json()
        r = await c.post("/api/rooms", json={"nickname": "Kerem", "replace": True}, headers=b)
        assert r.status_code == 409 and r.json()["code"] == "room_exists_here"  # replace needs a linked device
        # another nickname: fine
        other = await c.post("/api/rooms", json={"nickname": "Selin"}, headers=b)
        assert other.status_code == 200
        # no device at all: nickname + network still count; once that room is closed, it works
        assert (await c.post("/api/rooms", json={"nickname": "Selin"})).json()["code"] == "room_exists_here"
        o = other.json()
        assert (await c.post(f"/api/rooms/{o['room']['code']}/close",
                             json={"participant_id": o["participant"]["id"], "token": o["token"]})).status_code == 200
        r = await c.post("/api/rooms", json={"nickname": "Selin"})
        assert r.status_code == 200
        # rooms whose host has not been around for a while do not block the nickname
        await db.room_participants.update_many({"room_code": r.json()["room"]["code"]},
                                               {"$set": {"last_seen_at": D._now() - timedelta(hours=2)}})
        assert (await c.post("/api/rooms", json={"nickname": "Selin"})).status_code == 200
        # the person's own room is still found after a transfer back and forth? only the host's device counts:
        n = await c.post("/api/rooms", json={"nickname": "Kerem"}, headers=a)
        assert n.status_code == 409 and n.json()["room"]["code"] == new_code


def test_one_open_room_per_person():
    run(_one_room())


async def _welcome():
    """1.9.0: a room nobody has chosen a video for starts with the welcome video (DEFAULT_ROOM_VIDEO_URL): paused until
    the host starts it, then synced like any video; a chosen video replaces it; clearing brings it back."""
    old = R.DEFAULT_ROOM_VIDEO_URL
    R.DEFAULT_ROOM_VIDEO_URL = "https://www.youtube.com/watch?v=AbCdEfGhIjK"
    try:
        t = httpx.ASGITransport(app=server.app)
        async with httpx.AsyncClient(transport=t, base_url="http://t") as c:
            h = (await c.post("/api/rooms", json={"nickname": "Nur"})).json()
            code, v, pb = h["room"]["code"], h["room"]["video"], h["room"]["playback"]
            cred = {"participant_id": h["participant"]["id"], "token": h["token"]}
            assert v["default"] is True and v["kind"] == "youtube" and v["video_id"] == "AbCdEfGhIjK"
            assert v["title"] == "Nexora Watch" and v["capabilities"]["sync"] is True
            assert v["url"] == "https://www.youtube.com/watch?v=AbCdEfGhIjK"
            assert pb["playing"] is False and pb["position"] == 0 and pb["media_id"] == v["media_id"]  # waits for a press
            # the host starts it: the room plays it like any video
            r = await c.put(f"/api/rooms/{code}/playback", json={**cred, "playing": True, "position": 0, "media_id": v["media_id"]})
            assert r.status_code == 200 and r.json()["applied"] and r.json()["playing"] is True
            # a guest cannot start it for the room (the host controls playback, as with every video)
            g = (await c.post(f"/api/rooms/{code}/join", json={"nickname": "Can"})).json()
            r = await c.put(f"/api/rooms/{code}/playback", json={"participant_id": g["participant"]["id"], "token": g["token"],
                                                                 "playing": False, "position": 1, "media_id": v["media_id"]})
            assert r.status_code == 403
            # listed publicly without a title (it is not a video someone chose)
            assert (await c.put(f"/api/rooms/{code}/public", json={**cred, "public": True})).status_code == 200
            listed = [x for x in (await c.get("/api/rooms/public")).json()["rooms"] if x["code"] == code]
            assert listed and listed[0]["video_title"] is None
            # a chosen video replaces it, paused at its start
            r = await c.put(f"/api/rooms/{code}/video", json={**cred, "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Seçilen"})
            assert r.status_code == 200, r.text
            nv, npb = r.json()["video"], r.json()["playback"]
            assert nv["video_id"] == "dQw4w9WgXcQ" and not nv.get("default") and npb["playing"] is False and npb["media_id"] == nv["media_id"]
            listed = [x for x in (await c.get("/api/rooms/public")).json()["rooms"] if x["code"] == code]
            assert listed[0]["video_title"] == nv["title"]
            # cleared: the room waits again, with the welcome video (a new media id, paused)
            r = await c.put(f"/api/rooms/{code}/video", json={**cred, "url": "", "clear": True})
            w, wpb = r.json()["video"], r.json()["playback"]
            assert w["default"] is True and w["media_id"] not in (v["media_id"], nv["media_id"])
            assert wpb["playing"] is False and wpb["position"] == 0 and wpb["media_id"] == w["media_id"]
        # a share link from the YouTube app: the room gets the plain watch address, not the link's tracking part
        R.DEFAULT_ROOM_VIDEO_URL = "https://youtu.be/AbCdEfGhIjK?si=PaylasimIzi"
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://t") as c:
            sv = (await c.post("/api/rooms", json={"nickname": "Nur1"})).json()["room"]["video"]
            assert sv["default"] is True and sv["video_id"] == "AbCdEfGhIjK"
            assert sv["url"] == "https://www.youtube.com/watch?v=AbCdEfGhIjK" and "si=" not in str(sv)
        # not configured: rooms start without a video (as before 1.9.0)
        R.DEFAULT_ROOM_VIDEO_URL = ""
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://t") as c:
            r = (await c.post("/api/rooms", json={"nickname": "Nur2"})).json()
            assert r["room"]["video"] is None and r["room"]["playback"]["media_id"] is None
        # a wrong address (not YouTube) is ignored, never breaks room creation
        R.DEFAULT_ROOM_VIDEO_URL = "https://example.com/video.mp4"
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://t") as c:
            r = await c.post("/api/rooms", json={"nickname": "Nur3"})
            assert r.status_code == 200 and r.json()["room"]["video"] is None
    finally:
        R.DEFAULT_ROOM_VIDEO_URL = old


def test_welcome_video():
    run(_welcome())


async def _expired_upload():
    """1.9.0: a stored video that expires while it is the room's video gives way to the welcome video, as when the host
    clears the video (paused at the start); without a welcome video the room is left without a video, as before."""
    import storage as S
    from models import Media
    old = R.DEFAULT_ROOM_VIDEO_URL
    try:
        for url in ("https://www.youtube.com/watch?v=AbCdEfGhIjK", ""):
            R.DEFAULT_ROOM_VIDEO_URL = url
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://t") as c:
                code = (await c.post("/api/rooms", json={"nickname": "Ece" + uuid.uuid4().hex[:4]})).json()["room"]["code"]
            mid = str(uuid.uuid4())
            await db.rooms.update_one({"code": code}, {"$set": {"video": {"kind": "upload", "media_id": mid, "title": "dosya"}}})
            await db.room_playback.update_one({"room_code": code}, {"$set": {"media_id": mid, "is_playing": True, "position": 42.0}})
            m = Media(media_id=mid, room_code=code, owner_id="x", filename="dosya.webm", size=1, mime="video/webm",
                      object_key=f"test-expire/{mid}.webm", driver="local", status="completed", part_size=1, part_count=1,
                      created_at=R.utcnow())
            await S._expire_media(m, "retention")
            room, pb = await R.get_room(code), await R.get_playback(code)
            if url:
                assert room.video["default"] is True and room.video["video_id"] == "AbCdEfGhIjK"
                assert pb.media_id == room.video["media_id"] != mid
            else:
                assert room.video is None and pb.media_id is None
            assert pb.is_playing is False and pb.position == 0
    finally:
        R.DEFAULT_ROOM_VIDEO_URL = old


def test_expired_upload_brings_back_the_welcome_video():
    run(_expired_upload())


def test_welcome_video_address():
    """1.9.0: the welcome video's address in config.py is a plain YouTube watch address (no share-link tracking part,
    nothing else after the id), so every room gets exactly this video."""
    import config
    from resolver import _youtube
    url = config.WELCOME_VIDEO_YOUTUBE
    if not url:
        pytest.skip("karşılama videosu kapalı")
    v = _youtube(url)
    assert v and len(v["video_id"]) == 11, url
    assert url == f"https://www.youtube.com/watch?v={v['video_id']}", url
