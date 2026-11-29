// Pure checks for the page controller helpers. The injected script itself is tested in Chromium against fake pages
// (play / pause / seek / drift / guest lock / Netflix player API / Instagram's embed that builds its video on a tap):
// see docs/SERVICES.md, "Test edilenler".
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONTROLLER_SRC,
  allowedInServicePlayer,
  allowedNavigation,
  commandScript,
  controllerScript,
  instagramCode,
  isServiceId,
  parseServiceCommand,
  parseServiceReport,
  serviceUrlOk,
} from "./serviceController.ts";

test("commands from the room: only known commands with valid values", () => {
  assert.deepEqual(parseServiceCommand({ cmd: "play" }), { cmd: "play" });
  assert.deepEqual(parseServiceCommand({ cmd: "seek", position: -2 }), { cmd: "seek", position: 0 });
  assert.deepEqual(parseServiceCommand({ cmd: "follow", playing: false, position: 7, x: 1 }), { cmd: "follow", playing: false, position: 7 });
  assert.equal(parseServiceCommand({ cmd: "seek", position: NaN }), null);
  assert.equal(parseServiceCommand({ cmd: "role", role: "owner" }), null);
  assert.equal(parseServiceCommand({ cmd: "run", code: "alert(1)" }), null);
  assert.equal(parseServiceCommand(null), null);
});

test("reports from the page: only our fields pass", () => {
  const r = parseServiceReport(JSON.stringify({ source: "nexora-service", type: "state", playing: true, position: 12, duration: 3600, user: true, cookie: "x" }));
  assert.deepEqual(r, { source: "nexora-service", type: "state", playing: true, position: 12, duration: 3600, user: true });
  // 1.8.6: a page without its video yet (Instagram builds it on a tap), and the "tap once" request
  const p = parseServiceReport(JSON.stringify({ source: "nexora-service", type: "page", playing: false, video: false, tap: true, pid: "k3x9a0", html: "<b>" }));
  assert.deepEqual(p, { source: "nexora-service", type: "page", playing: false, video: false, tap: true, pid: "k3x9a0" });
  assert.equal(parseServiceReport(JSON.stringify({ source: "nexora-service", type: "page", video: "no" }))?.video, undefined);
  assert.equal(parseServiceReport(JSON.stringify({ source: "nexora-service", type: "page", pid: "<img src=x>" }))?.pid, undefined);
  assert.equal(parseServiceReport(JSON.stringify({ source: "other", type: "state" })), null);
  assert.equal(parseServiceReport(JSON.stringify({ source: "nexora-service", type: "eval" })), null);
  assert.equal(parseServiceReport("not json"), null);
});

test("scripts are self-contained strings", () => {
  assert.ok(!/`|\$\{/.test(CONTROLLER_SRC));
  const s = controllerScript({ service: "netflix", role: "guest" });
  assert.ok(s.startsWith("(function (cfg) {") && s.includes('{"service":"netflix","role":"guest"}') && s.trim().endsWith("true;"));
  assert.ok(new Function(s)); // parses
  const ig = controllerScript({ service: "instagram", role: "host", code: "C9xYz12AbCd" });
  assert.ok(ig.includes('{"service":"instagram","role":"host","code":"C9xYz12AbCd"}'));
  assert.ok(new Function(ig));
  assert.equal(commandScript({ cmd: "pause" }), 'window.__nxCtl && window.__nxCtl.command({"cmd":"pause"});\ntrue;');
});

test("service ids and navigation", () => {
  assert.ok(isServiceId("disney") && isServiceId("instagram") && !isServiceId("youtube"));
  assert.ok(allowedInServicePlayer("https://www.primevideo.com/ap/signin"));
  assert.ok(!allowedInServicePlayer("intent://open#Intent;scheme=nflx;end"));
  assert.ok(!allowedInServicePlayer("market://details?id=com.netflix.mediaclient"));
  // Instagram's page stays on Instagram (Facebook for signing in); frames inside the page are the page's own business.
  assert.ok(allowedNavigation("instagram", "https://www.instagram.com/reel/C9xYz12AbCd/?utm_source=ig_embed"));
  assert.ok(allowedNavigation("instagram", "https://www.instagram.com/accounts/login/?next=%2Freel%2FC9xYz12AbCd%2F"));
  assert.ok(allowedNavigation("instagram", "https://m.facebook.com/login/"));
  assert.ok(!allowedNavigation("instagram", "https://example.com/shop"));
  assert.ok(!allowedNavigation("instagram", "https://www.instagram.com.evil.example/reel/x/"));
  assert.ok(!allowedNavigation("instagram", "intent://instagram.com/reel/x#Intent;package=com.instagram.android;end"));
  assert.ok(allowedNavigation("instagram", "https://static.example-cdn.com/frame.html", false));
  assert.ok(allowedNavigation("netflix", "https://example.com/anything"));
});

test("serviceUrlOk: only https pages on the service's own host", () => {
  assert.equal(serviceUrlOk("netflix", "https://www.netflix.com/watch/80100172"), true);
  assert.equal(serviceUrlOk("disney", "https://www.disneyplus.com/video/abc123"), true);
  assert.equal(serviceUrlOk("prime", "https://www.amazon.de/gp/video/detail/B0ABCDEFGH"), true);
  assert.equal(serviceUrlOk("max", "https://play.max.com/video/watch/abc123"), true);
  assert.equal(serviceUrlOk("max", "https://play.hbomax.com/movie/abc123"), true);
  assert.equal(serviceUrlOk("netflix", "http://www.netflix.com/watch/80100172"), false);
  assert.equal(serviceUrlOk("netflix", "https://www.netflix.com.evil.example/watch/1"), false);
  assert.equal(serviceUrlOk("netflix", "https://www.disneyplus.com/video/abc123"), false);
  assert.equal(serviceUrlOk("hulu", "https://www.hulu.com/watch/1"), false);
  assert.equal(serviceUrlOk("netflix", 5), false);
});

test("Instagram: exactly the official embed page of one post or reel", () => {
  assert.equal(serviceUrlOk("instagram", "https://www.instagram.com/reel/C9xYz12AbCd/embed/"), true);
  assert.equal(serviceUrlOk("instagram", "https://www.instagram.com/p/C9x-Yz_12/embed"), true);
  assert.equal(instagramCode("https://www.instagram.com/reel/C9xYz12AbCd/embed/"), "C9xYz12AbCd");
  for (const bad of [
    "https://www.instagram.com/reel/C9xYz12AbCd/", // the post page itself: the room opens the embed
    "https://www.instagram.com/reel/C9xYz12AbCd/embed/?x=1",
    "https://www.instagram.com/reel/C9xYz12AbCd/embed/captioned/",
    "http://www.instagram.com/reel/C9xYz12AbCd/embed/",
    "https://instagram.com.evil.example/reel/C9xYz12AbCd/embed/",
    "https://www.instagram.com/someone/",
    "https://www.instagram.com/reel/a%22b/embed/",
  ]) {
    assert.equal(serviceUrlOk("instagram", bad), false, bad);
  }
  assert.equal(serviceUrlOk("netflix", "https://www.instagram.com/reel/C9xYz12AbCd/embed/"), false);
  assert.equal(instagramCode(null), null);
});
