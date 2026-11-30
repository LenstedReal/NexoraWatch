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

// The address an opened link leads to inside the app: a room (https://<site>/room/ABC234, nexora://room/ABC234), or
// linking this device with the person's other devices (https://<site>/bagla/ABC234, 1.8.8: the "open in the app"
// button of the phone's browser, or a link the person sent to themselves).
const ROOM_IN_LINK = /room\/([A-Za-z2-9]{6})(?:[/?#]|$)/;
const LINKING_IN_LINK = /\/bagla\/([A-Za-z2-9]{6})(?:[/?#]|$)/;

export function webUrlFrom(link: string | null | undefined, webUrl: string): string | null {
  if (typeof link !== "string" || !link) return null;
  const room = link.match(ROOM_IN_LINK);
  if (room) return `${webUrl}/room/${room[1].toUpperCase()}`;
  const code = link.match(LINKING_IN_LINK);
  return code ? `${webUrl}/bagla/${code[1].toUpperCase()}` : null;
}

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
