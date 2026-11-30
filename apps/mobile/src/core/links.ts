// Where a link in the room page leads (App.tsx onShouldStartLoadWithRequest). Plain helpers, no React / React Native
// imports: unit-tested with plain Node.

/**
 * stay:    our own site, or a page-internal address (about:, data:, blob:): loads in the room
 * tiktok:  TikTok (its site, a share link, its app's own address): a TikTok player's logo or "watch on TikTok" link would
 *          take the person to TikTok's app and out of the room (1.8.7), so it is not followed
 * outside: anything else opens outside the app (Play Store, GitHub, mail, other sites)
 * null:    not an address at all: not followed
 */
export type RoomLink = "stay" | "tiktok" | "outside";

const TIKTOK_HOST = /(?:^|\.)tiktok\.com$/i;
// TikTok's app: its own schemes, and Android intent links that name its packages or TikTok
const TIKTOK_APP = /^(?:snssdk\d+|tiktok|musically|tiktoklite):/i;
const TIKTOK_INTENT = /^intent:.*(?:tiktok|com\.zhiliaoapp\.musically|com\.ss\.android\.ugc)/i;

export function roomLink(url: string, ownHost: string): RoomLink | null {
  if (typeof url !== "string" || !url) return null;
  if (url.startsWith("about:") || url.startsWith("data:") || url.startsWith("blob:")) return "stay";
  if (TIKTOK_APP.test(url) || TIKTOK_INTENT.test(url)) return "tiktok";
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (/^https?:$/i.test(u.protocol) && u.host.toLowerCase() === ownHost.toLowerCase()) return "stay";
  if (/^https?:$/i.test(u.protocol) && TIKTOK_HOST.test(u.hostname)) return "tiktok";
  return "outside";
}
