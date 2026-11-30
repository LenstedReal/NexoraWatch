import { test } from "node:test";
import assert from "node:assert/strict";
import { roomLink } from "./links.ts";

const OWN = "nexora.lenstedreal.info";

test("our own site and page-internal addresses stay in the room", () => {
  assert.equal(roomLink("https://nexora.lenstedreal.info/room/ABC234", OWN), "stay");
  assert.equal(roomLink("about:blank", OWN), "stay");
  assert.equal(roomLink("blob:https://nexora.lenstedreal.info/x", OWN), "stay");
});

test("TikTok's links never take the person out of the room (1.8.7)", () => {
  for (const u of ["https://www.tiktok.com/@a/video/7300000000000000001", "https://tiktok.com/", "https://vm.tiktok.com/ZMabc12/",
    "https://m.tiktok.com/v/7300000000000000001.html", "snssdk1233://aweme/detail/7300000000000000001",
    "intent://aweme/detail/7300000000000000001#Intent;scheme=snssdk1233;package=com.zhiliaoapp.musically;end",
    "intent://www.tiktok.com/@a#Intent;scheme=https;end"])
    assert.equal(roomLink(u, OWN), "tiktok", u);
});

test("everything else opens outside; what is not an address is not followed", () => {
  for (const u of ["https://play.google.com/store/apps/details?id=x", "https://github.com/LenstedReal", "mailto:a@b.c",
    "https://www.youtube.com/watch?v=aqz-KE-bpKQ", "https://tiktok.com.evil.example/x", "https://nexora.lenstedreal.info.evil.example/"])
    assert.equal(roomLink(u, OWN), "outside", u);
  assert.equal(roomLink("not a url", OWN), null);
  assert.equal(roomLink("", OWN), null);
});
