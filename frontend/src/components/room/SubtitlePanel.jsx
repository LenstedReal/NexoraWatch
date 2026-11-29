import { useRef, useState } from "react";
import { Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { errorText, useT } from "@/i18n";
import { api } from "@/lib/api";
import { inApp } from "@/lib/native";

const MAX = 1024 * 1024;
const OWN = new Set(["direct", "hls", "upload"]);

/** The file's bytes as text. Turkish .srt files are very often Windows-1254 (ş, ğ, ı, İ), some are UTF-16:
 *  UTF-8 is used only when the bytes really are UTF-8, so no letter turns into "�". */
export function decodeSubtitle(buf) {
  const b = new Uint8Array(buf);
  const dec = (enc, from = 0) => new TextDecoder(enc).decode(b.subarray(from));
  if (b[0] === 0xff && b[1] === 0xfe) return dec("utf-16le", 2);
  if (b[0] === 0xfe && b[1] === 0xff) return dec("utf-16be", 2);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return dec("utf-8", 3);
  // UTF-16 without its mark: every other byte of the time lines is zero
  const n = Math.min(b.length, 4000);
  let odd = 0;
  let even = 0;
  for (let i = 0; i < n; i += 1) if (b[i] === 0) { if (i % 2) odd += 1; else even += 1; }
  if (n > 16 && odd > n / 4) return dec("utf-16le");
  if (n > 16 && even > n / 4) return dec("utf-16be");
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { /* not UTF-8 */ }
  return dec("windows-1254");
}

const TIME = /^\s*(\d{1,2}):(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;
const two = (n) => String(Number(n)).padStart(2, "0");
const stamp = (h, m, sec, f) => `${two(h)}:${two(m)}:${two(sec)}.${String(f).padEnd(3, "0").slice(0, 3)}`;
// A cue line as WebVTT shows it: SSA codes ({\an8}) and <font> out, <br> as a new line, a stray "<" or "-->" as text.
const clean = (line) => line.replace(/\{\\[^}]*\}/g, "").replace(/<\/?font[^>]*>/gi, "").replace(/<br\s*\/?>/gi, "\n")
  .replace(/-->/g, "→").replace(/<(?!\/?(?:[ibuc]|v|lang|ruby|rt)\b)/gi, "&lt;");

/** .srt or .vtt text -> WebVTT, or null when it holds no cue. An .srt is read cue by cue: index lines go (also when a
 *  blank line is missing before them), times get WebVTT's form (00:01:02.345, also from "1:2:3,45"), empty cues go. */
export function toVtt(text) {
  const s = String(text || "").replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  if (/^WEBVTT/.test(s.trimStart())) return /-->/.test(s) ? `${s.trim()}\n` : null;
  const cues = [];
  let cur = null;
  for (const line of s.split("\n")) {
    const m = line.match(TIME);
    if (m) {
      if (cur && !cur.done && cur.text.length && /^\s*\d+\s*$/.test(cur.text[cur.text.length - 1])) cur.text.pop();
      cur = { a: stamp(m[1], m[2], m[3], m[4]), b: stamp(m[5], m[6], m[7], m[8]), text: [], done: false };
      cues.push(cur);
    } else if (cur && !cur.done) {
      if (line.trim() === "") { if (cur.text.length) cur.done = true; } else cur.text.push(clean(line));
    }
  }
  const out = cues.filter((c) => c.text.some((x) => x.trim())).map((c) => `${c.a} --> ${c.b}\n${c.text.join("\n")}`);
  return out.length ? `WEBVTT\n\n${out.join("\n\n")}\n` : null;
}

// Phone pickers grey out files whose type they do not know (.srt often), so phones get no filter: the name is checked.
const pickyPicker = () => !inApp() && !(typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches);

// Host only, our own player only (not YouTube or other embeds): one subtitle file for the current video.
export const SubtitlePanel = ({ code, ident, video, onRoom }) => {
  const t = useT();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  if (!video || !OWN.has(video.kind)) return null;
  const sub = video.subtitle;

  const send = async (body) => {
    setBusy(true);
    try {
      onRoom(await api.setSubtitle(code, ident, body));
      return true;
    } catch (ex) {
      toast.error(errorText(t, ex));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(srt|vtt)$/i.test(file.name)) return toast.error(t("sub_type"));
    if (file.size > MAX) return toast.error(t("err_subtitle_too_large"));
    const vtt = toVtt(decodeSubtitle(await file.arrayBuffer()));
    if (!vtt) return toast.error(t("err_invalid_subtitle"));
    if (new Blob([vtt]).size > MAX) return toast.error(t("err_subtitle_too_large"));
    if (await send({ name: file.name, vtt })) toast.success(t("sub_added"));
    return undefined;
  };

  return (
    <section className="src-card sub-card" data-testid="subtitle-panel">
      <div className="src-head">
        <b>{sub ? sub.name : t("sub_title")}</b>
        {busy ? <Loader2 size={15} className="spin" /> : sub ? (
          <button className="q-act" onClick={() => send({ clear: true })} aria-label={t("sub_remove")} title={t("sub_remove")} data-testid="subtitle-remove-btn"><X size={15} /></button>
        ) : (
          <button className="q-act" onClick={() => input.current?.click()} aria-label={t("sub_add")} title={t("sub_add")} data-testid="subtitle-add-btn"><Upload size={15} /></button>
        )}
      </div>
      <input ref={input} type="file" accept={pickyPicker() ? ".srt,.vtt,text/vtt,application/x-subrip" : undefined} hidden onChange={pick} data-testid="subtitle-file-input" />
    </section>
  );
};
