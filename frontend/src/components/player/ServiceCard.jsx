import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n";
import { appInfo, inApp, postNative } from "@/lib/native";
import "@/service.css";

// The mobile app's own page player (beta). Instagram (1.8.6): every phone in the room opens Instagram's official embed
// page of the post in the app's ServicePlayer, and the room drives it like a remote (play / pause / seek); Instagram's
// player cannot be driven inside a web page, so the website shows only this card. Subscription services (Netflix,
// Disney+, Prime Video, HBO Max; off since 1.8.3): each person signs in there with their own account. Nothing of these
// sites is shown here (no iframe): this card is the room's "player", a playerRef adapter over the native bridge.
//   web -> app:  {type: "service_open", service, url, role}, {type: "service_cmd", cmd...}, {type: "service_close"}
//   app -> web:  window.__nexoraService(report)  (report = {type: page|ready|state|lost|reverted|blocked|closed,
//                playing, position, video, tap, pid, ...}; page = the page has no video yet, pid = which page load)
// Hosts' own taps in the page are reported and published by usePlaybackSync; guests get "follow" commands, and the
// page script keeps them on the host's state (guest lock).
export const SERVICE_BRANDS = {
  netflix: { name: "Netflix", color: "#E50914", letter: "N" },
  disney: { name: "Disney+", color: "#113CCF", letter: "D" },
  prime: { name: "Prime Video", color: "#00A8E1", letter: "P" },
  max: { name: "HBO Max", color: "#002BE7", letter: "M" },
  instagram: { name: "Instagram", color: "#D62976", letter: "I" },
};

// What the app has to announce (its "caps") to open each kind of page.
const NEEDS = { instagram: "instagram_player" };
export const canServicePlayer = (service) => inApp() && !!appInfo()?.caps?.includes(NEEDS[service] || "service_player");

export const ServiceCard = ({ video, isHost, playerRef, events }) => {
  const t = useT();
  const ig = video.service === "instagram";
  const brand = SERVICE_BRANDS[video.service] || { name: video.title || "?", color: "#555", letter: "?" };
  const evRef = useRef(events);
  evRef.current = events;
  const hostRef = useRef(isHost);
  hostRef.current = isHost;
  const app = inApp();
  const able = canServicePlayer(video.service);
  // Instagram: its official embed page of this post (the server built the address; the app checks it again).
  const pageUrl = ig ? video.embed_url : video.url;
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null); // null | "page" | "ready" | "lost" | "blocked"
  const [tap, setTap] = useState(false); // Instagram: its video did not start by itself, the person taps play once

  useEffect(() => {
    if (!able) return undefined;
    // Last state the page reported, advanced with the clock between reports. `loading`: the page has no video (yet:
    // Instagram builds it when its play button is tapped; or it went to another page): nothing to compare the room with.
    const st = { position: 0, at: Date.now(), playing: false, buffering: false, duration: 0, loading: true };
    const want = { playing: false, position: 0 };
    let pid = null;
    const now = () => (st.playing && !st.buffering && !st.loading ? st.position + Math.min(2, (Date.now() - st.at) / 1000) : st.position);
    const cmd = (c) => postNative({ type: "service_cmd", ...c });
    const follow = () => cmd({ cmd: "follow", playing: want.playing, position: want.position });
    const adapter = {
      ready: true, supportsRate: false, kind: "service",
      getTime: now,
      getDuration: () => st.duration || undefined,
      isPaused: () => !st.playing,
      isBuffering: () => st.buffering || st.loading,
      play: () => {
        if (hostRef.current) cmd({ cmd: "play" });
        else { want.playing = true; want.position = now(); follow(); }
        return Promise.resolve();
      },
      pause: () => {
        if (hostRef.current) cmd({ cmd: "pause" });
        else { want.playing = false; want.position = now(); follow(); }
      },
      seek: (s) => {
        if (!Number.isFinite(s)) return;
        if (hostRef.current) cmd({ cmd: "seek", position: Math.max(0, s) });
        else { want.position = Math.max(0, s); follow(); }
        st.position = Math.max(0, s);
        st.at = Date.now();
      },
      setRate: () => {},
      setMuted: () => {},
    };
    const setBuffering = (on) => {
      if (st.buffering === on) return;
      st.buffering = on;
      evRef.current.onBuffering?.(on);
    };
    const prev = window.__nexoraService;
    window.__nexoraService = (m) => {
      if (!m || typeof m !== "object") return;
      if (m.type === "closed") {
        setOpen(false);
        setStatus(null);
        setTap(false);
        pid = null;
        setBuffering(false);
        st.loading = true;
        if (playerRef.current === adapter) playerRef.current = null;
        return;
      }
      // A report from a page that has just (re)loaded (opened again, or it went to another address): its script knows
      // nothing of the room yet, so the room's state is given to it as to a player that has just loaded.
      const fresh = typeof m.pid === "string" && m.pid !== pid;
      if (fresh) pid = m.pid;
      // A page loaded after the host changed still has the role it was opened with: it is told the current one.
      const role = hostRef.current ? "host" : "guest";
      if ((m.role === "host" || m.role === "guest") && m.role !== role) cmd({ cmd: "role", role });
      const wasPlaying = st.playing;
      if (m.type === "page" || m.type === "lost") st.loading = true;
      else if (m.type === "ready" || m.type === "state") st.loading = m.video === false; // older apps: always a video
      if ((m.type === "ready" || m.type === "state") && !st.loading) {
        if (typeof m.position === "number" && Number.isFinite(m.position)) { st.position = Math.max(0, m.position); st.at = Date.now(); }
        if (typeof m.duration === "number" && Number.isFinite(m.duration)) st.duration = m.duration;
        if (typeof m.playing === "boolean") st.playing = m.playing;
        if (typeof m.buffering === "boolean") setBuffering(m.buffering);
      } else if (st.loading) {
        setBuffering(false);
      }
      if (typeof m.tap === "boolean") setTap(m.tap);
      if (m.type === "page" || m.type === "ready" || m.type === "lost" || m.type === "blocked") setStatus(m.type);
      if (playerRef.current !== adapter || fresh) {
        if (m.type === "page" || m.type === "ready" || m.type === "state") {
          playerRef.current = adapter;
          evRef.current.onReady?.();
        }
        return;
      }
      if ((m.type !== "ready" && m.type !== "state") || st.loading) return;
      if (st.playing !== wasPlaying) (st.playing ? evRef.current.onPlay : evRef.current.onPause)?.();
      else if (m.reason === "seeked") evRef.current.onSeek?.();
    };
    return () => {
      window.__nexoraService = prev;
      if (playerRef.current === adapter) playerRef.current = null;
      postNative({ type: "service_close" });
    };
  }, [able, playerRef, video.url]);

  // The room's host may change while the page is open: the page script is told its new role.
  useEffect(() => { if (open) postNative({ type: "service_cmd", cmd: "role", role: isHost ? "host" : "guest" }); }, [open, isHost]);

  const openIt = () => {
    if (postNative({ type: "service_open", service: video.service, url: pageUrl, role: hostRef.current ? "host" : "guest", title: brand.name })) setOpen(true);
  };
  // Instagram opens by itself on every phone in the room: the room's video plays there, in sync.
  useEffect(() => {
    if (able && ig && pageUrl) openIt();
  }, [able, ig, pageUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const hint = status === "blocked" ? t("svc_blocked")
    : status === "lost" ? t(ig ? "svc_ig_lost" : "svc_lost")
    : tap ? t("svc_ig_tap") : null;
  return (
    <div className="svc-card" data-testid="service-card" data-service={video.service}>
      <div className="svc-logo" style={{ background: brand.color }} aria-hidden="true">{brand.letter}</div>
      <b className="svc-name">{brand.name} <span className="svc-beta" data-testid="service-beta">{t("svc_beta")}</span></b>
      {/* the website / an older app: the note below says it all for Instagram */}
      {(able || !ig) && <span className="svc-text">{ig ? t("svc_ig_text") : t("svc_own_account", { name: brand.name })}</span>}
      {able ? (
        <>
          <button className="go" onClick={openIt} data-testid="service-open-btn">{t(open ? "svc_reopen" : "svc_open")}</button>
          {/* one note at a time: what to do now comes before who is in control */}
          {hint ? <span className="svc-hint" role="status" data-testid="service-status">{hint}</span>
            : !isHost && <span className="svc-hint" data-testid="service-guest-hint">{t("svc_guest_hint")}</span>}
        </>
      ) : (
        <span className="svc-hint" data-testid="service-web-hint">
          {t(app ? (ig ? "svc_ig_update_app" : "svc_update_app") : (ig ? "svc_ig_app_only" : "svc_app_only"))}
        </span>
      )}
    </div>
  );
};
