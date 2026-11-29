import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export const DEFAULT_CONFIG = {
  allowed_sites: [
    { domain: "youtube.com", name: "YouTube" },
    { domain: "tiktok.com", name: "TikTok", beta: true },
    { domain: "x.com", name: "X" },
    { domain: "facebook.com", name: "Facebook" },
    { domain: "twitch.tv", name: "Twitch" },
    { domain: "kick.com", name: "Kick" },
    { domain: "reddit.com", name: "Reddit", app_only: true, beta: true },
    { domain: "instagram.com", name: "Instagram", app_only: true, beta: true },
    { domain: "drive.google.com", name: "Google Drive" },
  ],
  web_url: "https://nexora.lenstedreal.info",
  play_url: "",
  apk_url: "https://github.com/LenstedReal/NexoraWatch/releases/latest",
  contact_email: "contact.nexorawatch@protonmail.com",
  min_age: 16,
  owner: { name: "", address: "" },
};

let cache = null;

/** Public app config from GET /api/config, with safe defaults when the API is unreachable. */
export function useAppConfig() {
  const [cfg, setCfg] = useState(cache || DEFAULT_CONFIG);
  useEffect(() => {
    if (cache) return;
    let alive = true;
    api
      .config()
      .then((c) => {
        cache = { ...DEFAULT_CONFIG, ...c, allowed_sites: c?.allowed_sites?.length ? c.allowed_sites : DEFAULT_CONFIG.allowed_sites };
        if (alive) setCfg(cache);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return cfg;
}
