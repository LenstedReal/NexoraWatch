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
import server  # noqa: E402
from db import db  # noqa: E402

sent = []


async def fake_push(token, title, body, data):
    sent.append((token, title, body, data))
    return True, None


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro) if False else asyncio.run(coro)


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
    asyncio.run(_flow())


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
    asyncio.run(_links())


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
    asyncio.run(_one_room())
