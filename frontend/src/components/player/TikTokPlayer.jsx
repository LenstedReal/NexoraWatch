import { useEffect, useRef } from "react";

// TikTok videos play in TikTok's official Embed Player (https://developers.tiktok.com/doc/embed-player): an iframe of
// www.tiktok.com/player/v1/<id>, driven with postMessage. Messages both ways are {"x-tiktok-player": true, type, value}:
// we send play / pause / seekTo / mute / unMute, it reports onPlayerReady, onStateChange (-1 init, 0 ended, 1 playing,
// 2 paused, 3 buffering), onCurrentTime {currentTime, duration}, onMute and onPlayerError {errorCode, errorType}.
const ORIGIN = "https://www.tiktok.com";
// TikTok may answer from another tiktok.com host (a regional or consent page) or from a frame inside its page: messages
// are taken from any https://*.tiktok.com page inside our frame, and commands go to whatever page the frame shows now.
const TIKTOK_ORIGIN = /^https:\/\/(?:[a-z0-9-]+\.)*tiktok\.com$/i;
const ERRORS = { 1001: "tiktok_notfound", 2001: "network" }; // 3001 playback / 3002 autoplay are handled as blocked play
// TikTok's player may first show its own cookie box (EU / Türkiye rules) and then does nothing for the room until the
// person chooses there, guests included. Nothing of ours covers TikTok's frame (no guest lock, Stage.jsx), and while
// the player has not started on this device the room says to choose in TikTok's box (onConsent); it never chooses for
// them. Choosing may load TikTok's player again inside the frame: the room's state is then put on the new one.
const HINT_MS = 4000;
// Without onPlayerReady nothing can be synced (the guests would sit on a still picture while the host watches). The
// wait is long enough for a person to read TikTok's box and choose; after it the room says so and offers a retry.
const READY_TIMEOUT_MS = 90000;

export const TikTokPlayer = ({ video, isHost, playerRef, events, onFatal, onConsent }) => {
  const frameRef = useRef(null);
  const evRef = useRef(events);
  evRef.current = events;
  const askRef = useRef(onConsent);
  askRef.current = onConsent;
  const id = video.video_id;
  // Only the host gets TikTok's own controls; guests watch what the host plays (and the room's lock covers the player).
  const params = new URLSearchParams({
    controls: isHost ? "1" : "0", autoplay: "0", loop: "0", rel: "0", music_info: "0", description: "0", native_context_menu: "0",
  });
  const src = `${ORIGIN}/player/v1/${encodeURIComponent(id)}?${params}`;

  useEffect(() => {
    let cancelled = false;
    // Events arrive as plain values; the last reported position is advanced with the clock between two of them.
    const st = { base: 0, at: Date.now(), paused: true, buffering: false, duration: 0, waiters: [], ready: false };
    const now = () => (st.paused || st.buffering ? st.base : st.base + Math.min(2, (Date.now() - st.at) / 1000));
    const send = (type, value) => {
      try { frameRef.current?.contentWindow?.postMessage({ "x-tiktok-player": true, type, value }, "*"); } catch { /* frame gone */ }
    };
    const settle = (ok) => { const w = st.waiters; st.waiters = []; w.forEach((f) => f(ok)); };
    // "Choose in TikTok's box": shown while TikTok is not ready, or a play the room asked for has not started.
    let asked = false;
    let hintTimer = 0;
    const ask = (on) => { if (asked !== on) { asked = on; askRef.current?.(on); } };
    const watch = (stuck) => { clearTimeout(hintTimer); hintTimer = setTimeout(() => { if (!cancelled && stuck()) ask(true); }, HINT_MS); };
    watch(() => !st.ready);

    const setBuffering = (on) => {
      if (st.buffering === on) return;
      if (on) st.base = now();
      else st.at = Date.now();
      st.buffering = on;
      evRef.current.onBuffering?.(on);
    };
    // TikTok loaded its player again inside the frame: start from its fresh state, not from the old one's.
    const reset = () => {
      st.base = 0;
      st.at = Date.now();
      st.paused = true;
      setBuffering(false);
      settle(false);
    };
    const readyTimer = setTimeout(() => {
      if (cancelled || playerRef.current?.kind === "tiktok") return;
      evRef.current.onError?.();
      onFatal("tiktok_noapi");
    }, READY_TIMEOUT_MS);
    const ready = () => {
      clearTimeout(readyTimer);
      st.ready = true;
      if (st.paused) { clearTimeout(hintTimer); ask(false); } // a play the room asks for watches again (play below)
      if (playerRef.current?.kind === "tiktok") {
        // A second "ready" (after TikTok's cookie box): the room's position and play / pause go on the new player.
        reset();
        evRef.current.onReady?.();
        return;
      }
      playerRef.current = {
        ready: true, supportsRate: false, kind: "tiktok",
        getTime: now,
        getDuration: () => st.duration || undefined,
        isPaused: () => st.paused,
        isBuffering: () => st.buffering,
        play: () => {
          if (!st.paused) return Promise.resolve();
          send("play");
          st.playAt = Date.now();
          watch(() => st.paused && !st.buffering);
          // Blocked autoplay must be reported: an AUTOPLAY_ERROR, or playback that simply never starts.
          return new Promise((resolve, reject) => {
            let done = false;
            const finish = (ok) => {
              if (done) return;
              done = true;
              clearTimeout(timer);
              if (ok) resolve();
              else reject(new Error("blocked"));
            };
            const timer = setTimeout(() => finish(!st.paused || st.buffering), 1500);
            st.waiters.push(finish);
          });
        },
        pause: () => send("pause"),
        seek: (s) => {
          if (!Number.isFinite(s)) return;
          st.base = Math.max(0, s);
          st.at = Date.now();
          st.seekedAt = Date.now();
          send("seekTo", Math.max(0, s));
        },
        setRate: () => {},
        setMuted: (m) => send(m ? "mute" : "unMute"),
      };
      evRef.current.onReady?.();
    };
    // Our frame, or a frame inside it (cross-origin windows still list their frames).
    const fromFrame = (src) => {
      const w = frameRef.current?.contentWindow;
      if (!w || !src) return false;
      if (src === w) return true;
      try { for (let i = 0; i < w.frames.length; i += 1) if (w.frames[i] === src) return true; } catch { /* gone */ }
      return false;
    };
    const onMessage = (e) => {
      if (cancelled || !TIKTOK_ORIGIN.test(e.origin || "") || !fromFrame(e.source)) return;
      let d = e.data;
      if (typeof d === "string") {
        try { d = JSON.parse(d); } catch { return; }
      }
      if (!d || d["x-tiktok-player"] !== true || typeof d.type !== "string") return;
      const v = d.value;
      // Some players report state or time without a separate "ready": the first real event counts as ready.
      if (!st.ready && (d.type === "onCurrentTime" || (d.type === "onStateChange" && v !== -1))) ready();
      switch (d.type) {
        case "onPlayerReady":
          ready();
          break;
        case "onCurrentTime": {
          const t = Number(v?.currentTime ?? v);
          if (!Number.isFinite(t)) return;
          if (Number.isFinite(Number(v?.duration))) st.duration = Number(v.duration);
          // A jump the host made with TikTok's own progress bar (there is no "seeked" event).
          const jumped = !st.paused && !st.buffering && Math.abs(t - now()) > 1.5 && Date.now() - (st.seekedAt || 0) > 1500;
          // A play the room asked for may start without a state message: the time moving on right after it means it plays.
          const moving = st.paused && !st.buffering && Date.now() - (st.playAt || 0) < 4000 && t > st.base + 0.05;
          st.base = Math.max(0, t);
          st.at = Date.now();
          if (moving) {
            st.paused = false;
            clearTimeout(hintTimer);
            ask(false);
            settle(true);
          }
          if (jumped) evRef.current.onSeek?.();
          break;
        }
        case "onStateChange":
          if (v === -1) {
            // A fresh player inside the frame (TikTok reloaded it): nothing plays until the room says so again.
            if (playerRef.current?.kind === "tiktok") reset();
          } else if (v === 1) {
            const was = st.paused;
            clearTimeout(hintTimer);
            ask(false);
            st.paused = false;
            setBuffering(false);
            st.at = Date.now();
            settle(true);
            if (was) evRef.current.onPlay?.();
          } else if (v === 2 || v === 0) {
            st.base = now();
            const was = !st.paused;
            st.paused = true;
            setBuffering(false);
            if (was) evRef.current.onPause?.();
          } else if (v === 3) {
            setBuffering(true);
          }
          break;
        case "onPlayerError": {
          const code = Number(v?.errorCode ?? v);
          if (code === 3002 || code === 3001) { settle(false); return; }
          if (ERRORS[code]) {
            evRef.current.onError?.();
            onFatal(ERRORS[code]);
          }
          break;
        }
        default:
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      clearTimeout(readyTimer);
      clearTimeout(hintTimer);
      if (asked) askRef.current?.(false);
      window.removeEventListener("message", onMessage);
      settle(false);
      if (playerRef.current?.kind === "tiktok") playerRef.current = null;
    };
  }, [id, isHost, playerRef, onFatal]);

  return (
    <iframe
      ref={frameRef}
      key={src}
      title="TikTok"
      src={src}
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      allowFullScreen
      data-testid="tiktok-player"
    />
  );
};
