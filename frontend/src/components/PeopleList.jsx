import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Link2, Smartphone, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { errorText, useT } from "@/i18n";
import { api } from "@/lib/api";
import { getDevice } from "@/lib/device";
import { useAppConfig } from "@/lib/config";
import { androidBrowser, appIntent } from "@/lib/applink";
import { onAwayChange } from "@/lib/away";

// Linking codes: 6 characters without the look-alikes I, O, 0 and 1 (backend/devices.py LINK_CODE_RE).
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
export const cleanCode = (s) => String(s || "").replace(/[\s-]/g, "").toUpperCase().slice(0, 6);
const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// Home page: the people this person watched with, the same list on all of their linked devices (1.8.8); each person
// can be forgotten (or all at once). Below it: linking this device with the person's other devices.
export function PeopleList() {
  const t = useT();
  const [people, setPeople] = useState([]);
  const [st, setSt] = useState(null); // {linked, devices}: this device's linked devices
  const alive = useRef(true);
  // A first visit asks the server nothing: the device is registered only when it is used (a room, a code).
  const refresh = useCallback(() => {
    if (!getDevice().reg) return;
    api.people().then((r) => alive.current && setPeople(r.people || [])).catch(() => {});
    api.linkStatus().then((r) => alive.current && setSt(r)).catch(() => {});
  }, []);
  useEffect(() => {
    alive.current = true;
    refresh();
    // back from another app or tab: the other device may have linked or watched with someone meanwhile
    const off = onAwayChange((away) => !away && refresh());
    return () => {
      alive.current = false;
      off();
    };
  }, [refresh]);
  const forget = (id) => api.forgetPerson(id).then(() => setPeople((l) => l.filter((p) => p.device_id !== id))).catch((e) => toast.error(errorText(t, e)));
  const all = () => api.forgetAll().then(() => setPeople([])).catch((e) => toast.error(errorText(t, e)));
  return (
    <section className="recent lp-recent forget-list" data-testid="people-list">
      <div className="recent-h"><UserPlus size={14} /> {t("together_title")}</div>
      {!people.length && <p className="inv-mut" data-testid="people-empty">{t("together_empty")}</p>}
      {people.map((p) => (
        <div className="inv-row" key={p.device_id} data-testid="people-row">
          <div className="inv-who"><b>{p.nickname}</b><span>{new Date(p.last).toLocaleDateString()}</span></div>
          <button type="button" onClick={() => forget(p.device_id)} data-testid="people-forget-btn">{t("forget")}</button>
        </div>
      ))}
      {people.length > 0 && <button type="button" className="inv-mut" onClick={all} data-testid="people-forget-all">{t("forget_all")}</button>}
      <DeviceLink st={st} setSt={setSt} onLinked={refresh} />
    </section>
  );
}

// One device shows a one-time code (10 minutes), the other types it, or opens /bagla/CODE (the same phone's app, or a
// link sent to oneself). No account: the server only notes that these anonymous devices belong together.
function DeviceLink({ st, setSt, onLinked }) {
  const t = useT();
  const cfg = useAppConfig();
  const nav = useNavigate();
  const { code: routeCode } = useParams();
  const fromLink = CODE_RE.test(cleanCode(routeCode));
  const [mode, setMode] = useState(fromLink ? "enter" : null); // "show" (my code) | "enter" (their code)
  const [mine, setMine] = useState(null); // {code, until, base}: base = linked devices when the code was made
  const [input, setInput] = useState(fromLink ? cleanCode(routeCode) : "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const box = useRef(null);

  // Opened from /bagla/CODE: the code is filled in and the person confirms with "Bağla".
  useEffect(() => {
    if (!fromLink) return;
    setMode("enter");
    setInput(cleanCode(routeCode));
    box.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [fromLink, routeCode]);

  // While my code is shown: the countdown, and a look at the server every 3 s and when the page is in sight again
  // (on the same phone the person goes to the app and comes back).
  useEffect(() => {
    if (!mine) return undefined;
    let on = true;
    const check = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      api.linkStatus().then((r) => {
        if (!on || !(r.devices > mine.base)) return;
        setSt(r);
        setMine(null);
        setMode(null);
        toast.success(t("link_done", { n: r.devices }));
        onLinked();
      }).catch(() => {});
    };
    const tick = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= mine.until) {
        setMine(null);
        setMode(null);
        setNote(t("link_expired"));
      }
    }, 1000);
    const poll = setInterval(check, 3000);
    const off = onAwayChange((away) => !away && check());
    return () => {
      on = false;
      clearInterval(tick);
      clearInterval(poll);
      off();
    };
  }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps

  const getCode = async () => {
    setBusy(true);
    setNote("");
    try {
      const r = await api.linkCode();
      const s = await api.linkStatus().catch(() => null);
      if (s) setSt(s);
      setNow(Date.now());
      setMine({ code: r.code, until: Date.now() + (r.expires_in || 600) * 1000, base: s ? s.devices : st?.devices || 1 });
      setMode("show");
    } catch (e) {
      toast.error(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const c = cleanCode(input);
    if (!CODE_RE.test(c)) return toast.error(t("err_link_code_invalid"));
    setBusy(true);
    setNote("");
    try {
      const r = await api.linkWith(c);
      setSt({ linked: true, devices: r.devices });
      setMode(null);
      setInput("");
      toast.success(t("link_done", { n: r.devices }));
      if (fromLink) nav("/", { replace: true });
      onLinked();
    } catch (ex) {
      toast.error(errorText(t, ex));
    } finally {
      setBusy(false);
    }
  };

  const unlink = async () => {
    setBusy(true);
    setNote("");
    try {
      await api.unlink();
      setSt({ linked: false, devices: 1 });
      toast(t("link_off"));
      onLinked();
    } catch (e) {
      toast.error(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const enter = () => {
    setMine(null);
    setNote("");
    setMode("enter");
  };
  // Not installed: Google Play when the app is there; otherwise the page stays as it is (only its #bagla anchor).
  const fallback = cfg.play_url || (typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}#bagla` : "");

  return (
    <div className="dlink" id="bagla" ref={box} data-testid="device-link">
      <div className="dlink-h"><Link2 size={15} /> {t("link_title")}</div>
      <p className="inv-mut" data-testid="link-state">{st?.linked ? t("link_linked", { n: st.devices }) : t("link_text")}</p>
      {mode === "show" && mine && (
        <div className="dlink-code" data-testid="link-code-box">
          <b data-testid="link-code" aria-label={mine.code.split("").join(" ")}>{`${mine.code.slice(0, 3)} ${mine.code.slice(3)}`}</b>
          <span className="inv-mut" data-testid="link-left">{t("link_left", { t: mmss(mine.until - now) })}</span>
          <p className="inv-mut">{t("link_code_help")}</p>
          {androidBrowser() && (
            <a className="btn sm" href={appIntent(`/bagla/${mine.code}`, fallback)} data-testid="link-open-app">
              <Smartphone size={14} /> {t("link_open_app")}
            </a>
          )}
        </div>
      )}
      {mode === "enter" && (
        <form className="dlink-enter" onSubmit={submit} data-testid="link-form">
          {fromLink && <p className="inv-mut" data-testid="link-confirm">{t("link_confirm")}</p>}
          <div className="dlink-row">
            <input value={input} onChange={(e) => setInput(cleanCode(e.target.value))} placeholder={t("link_ph")} aria-label={t("link_ph")}
              autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={7} data-testid="link-input" />
            <button className="set" disabled={busy} data-testid="link-go">{t("link_go")}</button>
          </div>
        </form>
      )}
      {note && <p className="inv-mut" data-testid="link-note">{note}</p>}
      <div className="dlink-acts">
        {mode !== "show" && <button type="button" className="btn sm" disabled={busy} onClick={getCode} data-testid="link-get">{t("link_get")}</button>}
        {mode !== "enter" && <button type="button" className="btn sm" disabled={busy} onClick={enter} data-testid="link-enter">{t("link_enter")}</button>}
        {st?.linked && <button type="button" className="inv-mut dlink-off" disabled={busy} onClick={unlink} data-testid="link-unlink">{t("link_unlink")}</button>}
      </div>
    </div>
  );
}
