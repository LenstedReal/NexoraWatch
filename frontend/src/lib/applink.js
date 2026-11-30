// Opening one of our pages in the installed Android app from the phone's browser (1.8.8).
// Chrome's intent link names the app's package, so it opens the app even when Android has not verified the site's
// App Links (/.well-known/assetlinks.json); when the app is not installed, Chrome goes to the fallback address instead.
import { inApp } from "@/lib/native";

export const APP_PACKAGE = "com.lenstedreal.nexorawatch";

/** A browser on an Android phone (not the app itself). */
export const androidBrowser = () =>
  !inApp() && typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || "");

/** intent://<this site>/<path>: the same page in the app. */
export function appIntent(path, fallback) {
  const host = typeof window !== "undefined" ? window.location.host : "";
  const fb = fallback ? `;S.browser_fallback_url=${encodeURIComponent(fallback)}` : "";
  return `intent://${host}${path}#Intent;scheme=https;package=${APP_PACKAGE}${fb};end`;
}
