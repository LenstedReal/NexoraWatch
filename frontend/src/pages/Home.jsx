import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Zap, Youtube, Film, Upload, Sparkles, ArrowRight, Loader2, Globe, History, ChevronRight, RefreshCw, ScanSearch,
  MessageCircle, ShieldCheck, Download, Smartphone, MonitorPlay, ChevronDown, Lock, Settings as SettingsIcon,
} from "lucide-react";
import { toast } from "sonner";
import { defaultRoomName, errorText, useI18n } from "@/i18n";
import { api } from "@/lib/api";
import { clearIdent, getIdent, lastNickname, saveIdent, saveNickname } from "@/lib/session";
import { useAppConfig } from "@/lib/config";
import { inApp, openExternal } from "@/lib/native";
import { SiteFooter } from "@/pages/Legal";
import { PublicRooms } from "@/components/PublicRooms";
import { PeopleList } from "@/components/PeopleList";
import "@/landing.css";

const recentRooms = () => {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith("nx:ident:"))
      .map((k) => {
        const v = JSON.parse(localStorage.getItem(k) || "null");
        return v && { code: k.slice(9), nickname: v.nickname || "" };
      })
      .filter((r) => r && /^[A-Z2-9]{6}$/.test(r.code))
      .slice(-5)
      .reverse();
  } catch {
    return [];
  }
};

const FEATURES = [
  { icon: RefreshCw, k: "f1" },
  { icon: ScanSearch, k: "f2", note: true },
  { icon: Youtube, k: "f3" },
  { icon: Upload, k: "f4" },
  { icon: MessageCircle, k: "f5" },
  { icon: ShieldCheck, k: "f6" },
];

const FAQ = ["1", "2", "3", "4", "5"];

function Faq() {
  const { t } = useI18n();
  const { min_age: age = 16 } = useAppConfig();
  const [open, setOpen] = useState(0);
  return (
    <div className="lp-faq">
      {FAQ.map((n, i) => (
        <div key={n} className={`lp-faq-item ${open === i ? "open" : ""}`}>
          <button onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}>
            <span>{t(`q${n}`)}</span>
            <ChevronDown size={18} />
          </button>
          {open === i && <p>{t(`a${n}`, { age })}</p>}
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  const { t, lang, setLang, langs } = useI18n();
  const cfg = useAppConfig();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get("join") ? "j" : "c");
  const [nick, setNick] = useState(lastNickname());
  const [name, setName] = useState("");
  const [code, setCode] = useState((params.get("join") || "").toUpperCase());
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState(recentRooms);
  const [exists, setExists] = useState(null); // {code, name}: the person's open room (one at a time, 1.8.9)
  const formRef = useRef(null);
  const app = inApp(); // inside the mobile app there is nothing to download and no "web" to switch to

  // The app sends people here after Share → Nexora when no room was open: the video goes to the room they open next.
  const shared = params.get("shared") === "1";

  useEffect(() => {
    document.title = "Nexora Watch — Better than Rave";
    if (params.get("join") || params.get("shared") === "1") formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [params]);

  // "Recent rooms" only lists rooms one can still go back to: closed and expired ones are dropped.
  useEffect(() => {
    let alive = true;
    recent.forEach((r) => {
      api.getRoom(r.code).catch((ex) => {
        if (ex.status !== 404 && ex.status !== 410) return; // offline or server trouble says nothing about the room
        clearIdent(r.code);
        if (alive) setRecent((list) => list.filter((x) => x.code !== r.code));
      });
    });
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const enter = (res, n) => {
    saveNickname(n);
    saveIdent(res.room.code, { participant_id: res.participant.id, token: res.token, nickname: n });
    nav(`/room/${res.room.code}`, { state: { room: res.room } });
  };

  const go = async (e) => {
    e.preventDefault();
    const n = nick.trim();
    if (!n) return toast.error(t("need_nickname"));
    const c = code.trim().toUpperCase();
    if (mode === "j" && c.length !== 6) return toast.error(t("need_code"));
    setBusy(true);
    setExists(null);
    try {
      // An empty room name becomes "<nickname>'s room" in the creator's language. Joining reuses the seat instead of creating a duplicate participant.
      const res = mode === "c" ? await api.createRoom(n, name.trim() || defaultRoomName(t, lang, n)) : await api.joinRoom(c, n, getIdent(c));
      enter(res, n);
    } catch (ex) {
      // One open room per person (this device and the devices linked with it): go there, or close it and open the new one.
      if (ex.code === "room_exists" && ex.data?.room?.code) setExists(ex.data.room);
      else toast.error(errorText(t, ex));
      setBusy(false);
    }
  };

  const replaceRoom = async () => {
    const n = nick.trim();
    if (!n) return toast.error(t("need_nickname"));
    setBusy(true);
    try {
      const res = await api.createRoom(n, name.trim() || defaultRoomName(t, lang, n), true);
      if (exists?.code) clearIdent(exists.code); // closed: not a "recent room" any more
      setExists(null);
      enter(res, n);
    } catch (ex) {
      toast.error(errorText(t, ex));
      setBusy(false);
    }
  };

  const toForm = () => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  // In the app this button sends people to the website in the phone's browser. App versions that cannot open our own
  // address outside the app get the address on the clipboard instead.
  const openWeb = async () => {
    const url = cfg.web_url || window.location.origin;
    if (openExternal(url)) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("web_copied"));
    } catch {
      toast(t("web_open_hint", { host: url.replace(/^https?:\/\//, "") }));
    }
  };

  return (
    <div className="lp" data-testid="home-page">
      <div className="lp-bg" aria-hidden="true">
        <span className="orb o1" />
        <span className="orb o2" />
        <span className="orb o3" />
        <span className="grid" />
      </div>

      <header className="lp-nav">
        <a className="lp-brand" href="/">
          <img src="/branding/logo-256.jpg" alt="" />
          <span>Nexora<b>Watch</b></span>
        </a>
        <div className="lp-nav-r">
          <label className="lang"><Globe size={13} />
            <select value={lang} onChange={(e) => setLang(e.target.value)} data-testid="language-select">
              {langs.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <Link className="lp-nav-set" to="/ayarlar" aria-label={t("settings")} title={t("settings")} data-testid="nav-settings"><SettingsIcon size={16} /></Link>
          {!app && cfg.play_url && <a className="lp-nav-cta" href={cfg.play_url} target="_blank" rel="noreferrer" aria-label={t("lp_download")} title={t("lp_download")} data-testid="nav-download"><Download size={15} /> <span>{t("lp_download")}</span></a>}
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-copy">
          <span className="lp-badge" data-testid="hero-chip"><Zap size={13} /> Better than Rave</span>
          <h1 className="lp-title" data-testid="hero-title">
            {t("lp_title_a")} <span className="grad">{t("lp_title_b")}</span>
          </h1>
          <p className="lp-pitch">{t("lp_pitch")}</p>
          {!app && (
            <div className="lp-ctas">
              {/* No download button before the app is on Google Play. */}
              {cfg.play_url && (
                <a className="lp-btn primary" href={cfg.play_url} target="_blank" rel="noreferrer" data-testid="cta-store">
                  <Smartphone size={18} /> {t("lp_play")}
                </a>
              )}
              <button className={`lp-btn ${cfg.play_url ? "ghost" : "primary"}`} onClick={toForm} data-testid="cta-start">
                <Sparkles size={18} /> {t("lp_start")}
              </button>
            </div>
          )}
          {!app && !cfg.play_url && <p className="lp-soon"><Sparkles size={13} /> {t("lp_soon")}</p>}
          <div className="lp-src">
            <span><Youtube size={13} /> YouTube</span><span><Film size={13} /> MP4 / HLS</span>
            <span><Upload size={13} /> {t("upload_video")}</span><span><Lock size={13} /> {t("lp_noacc")}</span>
          </div>
        </div>

        <div className="lp-hero-side" ref={formRef}>
          <form className="card lp-card" onSubmit={go} data-testid="room-form">
            <div className="lp-card-h">
              <b>{t("lp_start")}</b>
              {shared ? (
                <span className="ok-c" role="status" data-testid="shared-note">{t("lp_shared")}</span>
              ) : (
                <span>{t(app ? "lp_start_sub_app" : "lp_start_sub")}</span>
              )}
            </div>
            <div className="tabs">
              <button type="button" className={mode === "c" ? "on" : ""} onClick={() => setMode("c")} data-testid="tab-create">{t("tab_create")}</button>
              <button type="button" className={mode === "j" ? "on" : ""} onClick={() => setMode("j")} data-testid="tab-join">{t("tab_join")}</button>
            </div>
            <label>{t("nickname")}</label>
            <input value={nick} maxLength={24} onChange={(e) => setNick(e.target.value)} placeholder={t("nickname_ph")} data-testid="nickname-input" />
            {mode === "c" ? (
              <>
                <label>{t("room_name")}</label>
                <input value={name} maxLength={48} onChange={(e) => setName(e.target.value)} placeholder={t("room_name_ph")} data-testid="room-name-input" />
              </>
            ) : (
              <>
                <label>{t("room_code")}</label>
                <input className="code-in" value={code} maxLength={6} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="U2ECN6" data-testid="room-code-input" />
              </>
            )}
            <button className="go" disabled={busy} data-testid="room-submit-btn">
              {busy ? <Loader2 size={18} className="spin" /> : mode === "c" ? <Sparkles size={17} /> : <ArrowRight size={17} />}
              {mode === "c" ? t("create") : t("join")}
            </button>
            {exists && mode === "c" && (
              <div className="exists" role="alert" data-testid="room-exists">
                <b>{t("room_exists_title")}</b>
                <span data-testid="room-exists-room">{exists.name ? `${exists.name} · ${exists.code}` : exists.code}</span>
                <small>{t("room_exists_note")}</small>
                <div className="exists-acts">
                  <button type="button" className="btn sm" onClick={() => nav(`/room/${exists.code}`)} data-testid="room-exists-go">{t("room_exists_go")}</button>
                  <button type="button" className="btn sm danger" disabled={busy} onClick={replaceRoom} data-testid="room-exists-replace">{t("room_exists_replace")}</button>
                </div>
              </div>
            )}
            <p className="note">
              {t("lp_accept", { age: cfg.min_age || 16 })} <Link to="/kosullar">{t("lp_terms")}</Link> · <Link to="/gizlilik">{t("lp_privacy")}</Link>
            </p>
          </form>

          {recent.length > 0 && (
            <section className="recent lp-recent" data-testid="recent-rooms">
              <div className="recent-h"><History size={14} /> {t("recent_rooms")}</div>
              {recent.map((r) => (
                <button key={r.code} className="recent-row" onClick={() => nav(`/room/${r.code}`)} data-testid={`recent-room-${r.code}`}>
                  <span className="recent-code">{r.code}</span>
                  <span className="recent-nick">{r.nickname}</span>
                  <span className="recent-go">{t("rejoin")} <ChevronRight size={14} /></span>
                </button>
              ))}
            </section>
          )}
          <PublicRooms />
          <PeopleList />
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-sec-h">
          <span className="lp-kicker">{t("lp_k_feat")}</span>
          <h2>{t("lp_h_feat")}</h2>
        </div>
        <div className="lp-features">
          {FEATURES.map(({ icon: Icon, k, note }) => (
            <article key={k} className="lp-feature">
              <span className="lp-ic"><Icon size={20} /></span>
              <h3>{t(`${k}_t`)}</h3>
              <p>{t(`${k}_d`)}</p>
              {note && <small>{t(`${k}_n`)}</small>}
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-sec-h">
          <span className="lp-kicker">{t("lp_k_how")}</span>
          <h2>{t("lp_h_how")}</h2>
        </div>
        <ol className="lp-steps">
          {[1, 2, 3].map((n) => (
            <li key={n}><b>{n}</b><div><h3>{t(`s${n}_t`)}</h3><p>{t(`s${n}_d`)}</p></div></li>
          ))}
        </ol>
      </section>

      <section className="lp-section">
        <div className="lp-sec-h">
          <span className="lp-kicker">{t("lp_k_sites")}</span>
          <h2>{t("lp_h_sites")}</h2>
          <p>{t("lp_p_sites")}</p>
        </div>
        <div className="lp-sites">
          {cfg.allowed_sites.filter((s) => !s.app_only).map((s) => (
            <span key={s.domain} className="lp-site"><Globe size={14} /> {s.name}<small>{s.domain}</small>{s.beta && <span className="beta-tag" data-testid={`site-beta-${s.domain}`}>{t("svc_beta")}</span>}</span>
          ))}
        </div>
        {cfg.allowed_sites.some((s) => s.app_only) && (
          <p className="lp-app-only" data-testid="sites-app-only">{t("lp_app_only", { names: cfg.allowed_sites.filter((s) => s.app_only).map((s) => s.name).join(", ") })}</p>
        )}
      </section>

      <section className="lp-section">
        <div className="lp-sec-h">
          <span className="lp-kicker">{t("lp_k_faq")}</span>
          <h2>{t("lp_h_faq")}</h2>
        </div>
        <Faq />
      </section>

      <section className="lp-section lp-final">
        <h2>{t("lp_final")}</h2>
        <div className="lp-ctas center">
          {app ? (
            <button className="lp-btn primary" onClick={openWeb} data-testid="cta-web"><MonitorPlay size={18} /> {t("lp_web")}</button>
          ) : (
            <>
              {cfg.play_url && (
                <a className="lp-btn primary" href={cfg.play_url} target="_blank" rel="noreferrer" data-testid="cta-store-final">
                  <Smartphone size={18} /> {t("lp_play")}
                </a>
              )}
              <button className={`lp-btn ${cfg.play_url ? "ghost" : "primary"}`} onClick={toForm} data-testid="cta-start-final">
                <Sparkles size={18} /> {t("lp_start")}
              </button>
            </>
          )}
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
