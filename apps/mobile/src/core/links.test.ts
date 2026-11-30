import { test } from "node:test";
import assert from "node:assert/strict";
import { roomLink, webUrlFrom } from "./links.ts";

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

const WEB = "https://nexora.lenstedreal.info";

test("an opened link leads to its room, or to linking this device (1.8.8)", () => {
  assert.equal(webUrlFrom("https://nexora.lenstedreal.info/room/abc234", WEB), `${WEB}/room/ABC234`);
  assert.equal(webUrlFrom("https://nexora.lenstedreal.info/room/ABC234?x=1", WEB), `${WEB}/room/ABC234`);
  assert.equal(webUrlFrom("nexora://room/ABC234", WEB), `${WEB}/room/ABC234`);
  assert.equal(webUrlFrom("https://nexora.lenstedreal.info/bagla/qrs789", WEB), `${WEB}/bagla/QRS789`);
  assert.equal(webUrlFrom("https://nexora.lenstedreal.info/bagla/QRS789#x", WEB), `${WEB}/bagla/QRS789`);
  assert.equal(webUrlFrom("nexora://bagla/QRS789", WEB), `${WEB}/bagla/QRS789`);
});

test("anything else opens the home page", () => {
  for (const u of [null, undefined, "", "https://nexora.lenstedreal.info/", "https://nexora.lenstedreal.info/room/ABC",
    "https://nexora.lenstedreal.info/bagla/QRS7890", "https://nexora.lenstedreal.info/bagla/", "https://nexora.lenstedreal.info/xbagla/QRS789",
    "https://nexora.lenstedreal.info/room/ABC2345"])
    assert.equal(webUrlFrom(u, WEB), null, String(u));
});
