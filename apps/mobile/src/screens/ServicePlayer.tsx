import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C } from "../theme";
import { useT } from "../i18n";
import {
  DESKTOP_UA,
  SERVICE_BRANDS,
  allowedNavigation,
  commandScript,
  controllerScript,
  instagramCode,
  parseServiceReport,
  type Role,
  type ServiceCommand,
  type ServiceId,
  type ServiceReport,
} from "../core/serviceController";

/**
 * The app's own page player (beta). Instagram (1.8.6): Instagram's official embed page of the room's post or reel, the
 * same on every phone in the room. Subscription services (off since 1.8.3): the service's own website, where the person
 * signs in with their OWN account (cookies stay in the app's shared cookie store, so the next time they are still signed
 * in). The injected controller only reads / drives the page's player like a remote control; nothing of the stream is
 * read or copied. The overlay can be made small (a corner box that keeps playing) so the room and its chat stay reachable.
 */
export type ServiceSession = { service: ServiceId; url: string; role: Role; key: number };

export function ServicePlayer({
  session,
  commandRef,
  onReport,
  onClose,
  mobileUserAgent,
}: {
  session: ServiceSession | null;
  /** App.tsx calls commandRef.current(cmd) for "service_cmd" messages from the room */
  commandRef: MutableRefObject<((c: ServiceCommand) => void) | null>;
  onReport: (r: ServiceReport) => void;
  onClose: () => void;
  /** Chrome's own agent on this phone (as the site browser uses it): Instagram's page is the one people know there */
  mobileUserAgent?: string | null;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const view = useRef<WebView>(null);
  const [small, setSmall] = useState(false);
  const [tap, setTap] = useState(false); // Instagram: its video did not start by itself, the person taps play once
  const role = useRef<Role>("guest");

  useEffect(() => {
    setSmall(false);
    setTap(false);
    role.current = session?.role ?? "guest";
  }, [session?.key]);

  useEffect(() => {
    commandRef.current = session
      ? (c) => {
          if (c.cmd === "role") role.current = c.role;
          view.current?.injectJavaScript(commandScript(c));
        }
      : null;
    return () => {
      commandRef.current = null;
    };
  }, [session, commandRef]);

  if (!session) return null;
  const brand = SERVICE_BRANDS[session.service];
  const ig = session.service === "instagram";
  const code = ig ? instagramCode(session.url) : null;
  // A reel is tall, so is its corner box.
  const boxW = ig ? Math.min(140, Math.round(width * 0.34)) : Math.min(220, Math.round(width * 0.46));
  const boxH = ig ? Math.round((boxW * 16) / 9) : Math.round((boxW * 9) / 16);
  const boxStyle = small
    ? { position: "absolute" as const, right: 10, bottom: 10 + insets.bottom + 56, width: boxW, height: boxH, borderRadius: 12 }
    : { ...StyleSheet.absoluteFillObject, paddingTop: insets.top };

  return (
    <View style={[styles.box, boxStyle]} pointerEvents="box-none">
      {!small && (
        <View style={styles.bar}>
          <View style={[styles.logo, { backgroundColor: brand.color }]}>
            <Text style={styles.logoText}>{brand.letter}</Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {brand.name}
          </Text>
          <Text style={styles.beta}>{t("sp_beta")}</Text>
          <View style={{ flex: 1 }} />
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t("close")} style={styles.iconBtn}>
            <Ionicons name="close" size={22} color={C.text} />
          </Pressable>
        </View>
      )}
      <View style={{ flex: 1 }} pointerEvents={small ? "none" : "auto"}>
        <WebView
          key={session.key}
          ref={view}
          source={{ uri: session.url }}
          // The services send phones to their own apps; their desktop sites play in a browser. Instagram's embed page
          // is made for any screen: it gets the phone's own Chrome agent.
          userAgent={ig ? (mobileUserAgent ?? undefined) : DESKTOP_UA}
          injectedJavaScript={controllerScript({ service: session.service, role: session.role, ...(code ? { code } : {}) })}
          injectedJavaScriptForMainFrameOnly
          onMessage={(e) => {
            const r = parseServiceReport(e.nativeEvent.data);
            if (!r) return;
            if (typeof r.tap === "boolean") setTap(r.tap);
            onReport(r);
          }}
          // Sign-in pages and the player stay here; app links (intent:, market:, nflx:) are not opened, and Instagram's
          // page stays on Instagram. Android asks only about the page itself here (a frame's loads never come here).
          onShouldStartLoadWithRequest={(req) => allowedNavigation(session.service, req.url, (req as any).isTopFrame !== false)}
          onRenderProcessGone={() => view.current?.reload()}
          onContentProcessDidTerminate={() => view.current?.reload()}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo
          setSupportMultipleWindows={false}
          mixedContentMode="never"
          originWhitelist={["https://*", "about:*", "blob:*", "data:*"]}
          style={styles.web}
        />
      </View>
      {/* Back to the room (chat, people); the page keeps playing in a small box. Tapping the box opens it again. */}
      {small ? (
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setSmall(false)} accessibilityLabel={t("sp_expand")} />
      ) : (
        <Pressable style={[styles.fab, { bottom: 18 + insets.bottom }]} onPress={() => setSmall(true)} accessibilityLabel={t("sp_back_room")}>
          <Ionicons name="chatbubbles" size={18} color="#fff" />
          <Text style={styles.fabText}>{t("sp_back_room")}</Text>
        </Pressable>
      )}
      {!small && role.current === "guest" && <Text style={[styles.note, { bottom: 24 + insets.bottom }]}>{t("sp_guest")}</Text>}
      {!small && tap && (
        <Text style={[styles.tap, { top: insets.top + 52 }]} accessibilityLiveRegion="polite">
          {t("sp_tap_play")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#000", overflow: "hidden", zIndex: 20, elevation: 20 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: C.bg },
  logo: { width: 26, height: 26, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  logoText: { color: "#fff", fontWeight: "900", fontSize: 15 },
  title: { color: C.text, fontWeight: "800", fontSize: 15, flexShrink: 1 },
  beta: { color: "#000", backgroundColor: "#facc15", fontWeight: "800", fontSize: 10, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, overflow: "hidden" },
  iconBtn: { padding: 4 },
  web: { flex: 1, backgroundColor: "#000" },
  fab: { position: "absolute", left: 14, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: "#7c3aedee" },
  fabText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  note: { position: "absolute", right: 14, color: "#fff", fontSize: 11, backgroundColor: "#000a", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, overflow: "hidden" },
  tap: { position: "absolute", left: 14, right: 14, textAlign: "center", color: "#fff", fontSize: 13, fontWeight: "700", backgroundColor: "#7c3aedee", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, overflow: "hidden" },
});
