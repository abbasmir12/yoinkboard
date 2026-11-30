import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { utf8Encode, type MimeType } from '@crossboard/protocol';

import { AutoSend } from '@/components/auto-send';
import { runCryptoBench } from '@/lib/bench';
import { forget, reconnect, send, useCrossboard, type SendLog } from '@/lib/store';
import { Icon, Logo, type IconName } from '@/ui/icon';
import { Button, Card, Pill, Row, SectionLabel, tap } from '@/ui/kit';
import { C, tint } from '@/ui/theme';

const IMAGE_MIME: Record<string, MimeType> = { 'image/png': 'image/png', 'image/jpeg': 'image/jpeg', 'image/webp': 'image/webp' };

export default function Home() {
  const s = useCrossboard();
  const insets = useSafeAreaInsets();
  if (!s.ready) return <View style={st.screen} />;
  return (
    <ScrollView style={st.screen} contentContainerStyle={[st.content, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 48) + 32 }]}>
      {s.hub ? <Paired /> : <Welcome />}
    </ScrollView>
  );
}

// ---- not paired ---------------------------------------------------------------------------
function Welcome() {
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    ).start();
  }, [float]);
  const x = float.interpolate({ inputRange: [0, 1], outputRange: [-10, 10] });

  return (
    <View style={{ gap: 0 }}>
      <View style={st.brand}>
        <Logo size={26} />
        <Text style={st.brandText}>Yoinkboard</Text>
      </View>

      <View style={st.hero}>
        <View style={st.heroTile}>
          <Icon name="clipboard" size={30} color={C.text} />
        </View>
        <View style={st.heroTrack}>
          <View style={st.heroLine} />
          <Animated.View style={[st.heroDot, { transform: [{ translateX: x }] }]} />
        </View>
        <View style={st.heroTile}>
          <Icon name="laptop" size={30} color={C.text} />
        </View>
      </View>

      <Text style={st.h1}>Your phone's clipboard,{'\n'}on your laptop.</Text>
      <Text style={st.lead}>Copy or screenshot here, press Ctrl+Alt+V there. End-to-end encrypted over your Wi-Fi.</Text>

      <Card style={{ marginTop: 24 }}>
        <Row first icon="image" title="Screenshots arrive by themselves" desc="Take one and it's already on the laptop." />
        <Row icon="bolt" title="Copied text, one tap or none" desc="Quick Settings tile, Share menu, or fully automatic." />
        <Row icon="shield" title="Private by design" desc="Never leaves your network. Nothing is sent to AI unless you say yes on the laptop." />
      </Card>

      <Button title="Scan pairing code" icon="qr" onPress={() => router.push('/pair')} style={{ marginTop: 24 }} />
      <Text style={st.hint}>On the laptop: Yoinkboard → Pair</Text>
    </View>
  );
}

// ---- paired --------------------------------------------------------------------------------
function Paired() {
  const s = useCrossboard();
  const [busy, setBusy] = useState<'clip' | 'photo' | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [bench, setBench] = useState<string | null>(null);
  const hub = s.hub!;
  const colour = s.welcome?.colour ?? hub.colour ?? C.accent;
  const number = s.welcome?.deviceNumber ?? hub.deviceNumber;
  const online = s.status === 'open';

  // Haptic + toast-like flash when a send finishes.
  const lastId = useRef(s.sends[0]?.id ?? 0);
  const flash = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const top = s.sends[0];
    if (!top || top.id === lastId.current) return;
    lastId.current = top.id;
    void Haptics.notificationAsync(top.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 900, useNativeDriver: false }).start();
  }, [s.sends, flash]);

  const sendClipboard = async () => {
    setBusy('clip');
    try {
      // Allowed: the app is in the foreground with input focus (Android 10+ rule).
      if (await Clipboard.hasImageAsync()) {
        const img = await Clipboard.getImageAsync({ format: 'png' });
        if (img?.data) {
          await send(base64ToBytes(img.data.replace(/^data:image\/\w+;base64,/, '')), { kind: 'image', mime: 'image/png', source: 'app', sensitive: false });
          return;
        }
      }
      const text = await Clipboard.getStringAsync();
      if (!text) return void Alert.alert('Clipboard is empty', 'Copy something first, then come back.');
      await send(utf8Encode(text), { kind: 'text', mime: 'text/plain', source: 'app', sensitive: false });
    } finally {
      setBusy(null);
    }
  };

  const sendPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    setBusy('photo');
    try {
      const bytes = await new File(a.uri).bytes();
      await send(bytes, { kind: 'image', mime: IMAGE_MIME[a.mimeType ?? ''] ?? 'image/jpeg', source: 'app', sensitive: false });
    } finally {
      setBusy(null);
    }
  };

  const status = online ? { icon: 'wifi' as const, label: 'Online', color: C.ok } : s.status === 'connecting' ? { icon: 'refresh' as const, label: 'Connecting', color: C.text2 } : { icon: 'wifiOff' as const, label: 'Offline', color: C.muted };
  const flashBorder = flash.interpolate({ inputRange: [0, 1], outputRange: [C.line, tint(colour, 0.7)] });

  return (
    <View>
      <View style={st.header}>
        <Logo size={26} />
        <Text style={st.brandText}>Yoinkboard</Text>
        <View style={{ flex: 1 }} />
        <Pill icon={status.icon} label={status.label} color={status.color} />
      </View>

      {/* connection card */}
      <Animated.View style={[st.hubCard, { borderColor: flashBorder }]}>
        <View style={[st.colourRule, { backgroundColor: colour }]} />
        <View style={st.hubRow}>
          <View style={st.hubIcon}>
            <Icon name="laptop" size={22} color={C.text} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.hubName} numberOfLines={1}>
              {hub.name}
            </Text>
            <Text style={st.hubMeta} numberOfLines={1}>
              {online ? `Connected · ${hub.host}` : s.status === 'connecting' ? 'Connecting…' : s.error ?? `Can't reach ${hub.host}`}
            </Text>
          </View>
          <View style={[st.numTag, { backgroundColor: tint(colour, 0.14), borderColor: tint(colour, 0.3) }]}>
            <Text style={[st.numText, { color: colour }]}>{number ?? '?'}</Text>
          </View>
        </View>
        <View style={st.hubFoot}>
          <Text style={st.hubFootText}>
            Paste on the laptop with <Text style={st.kbd}>Ctrl</Text> <Text style={st.kbd}>Alt</Text> <Text style={st.kbd}>{number ?? 'V'}</Text>
          </Text>
          {!online && s.status !== 'connecting' ? (
            <Pressable
              onPress={() => {
                tap();
                void reconnect();
              }}
              hitSlop={8}
              style={st.reconnect}>
              <Icon name="refresh" size={14} color={C.text} strokeWidth={2} />
              <Text style={st.reconnectText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      </Animated.View>

      {/* actions */}
      <View style={st.actions}>
        <Button title="Send clipboard" icon="clipboard" busy={busy === 'clip'} disabled={!!busy} onPress={sendClipboard} style={{ flex: 1.25 }} />
        <Button title="Photo" icon="image" variant="secondary" busy={busy === 'photo'} disabled={!!busy} onPress={sendPhoto} style={{ flex: 1 }} />
      </View>

      <SectionLabel>Automatic</SectionLabel>
      <AutoSend />

      <SectionLabel right={s.sends.length ? <Text style={st.count}>{s.sends.length}</Text> : undefined}>Activity</SectionLabel>
      <Card>
        {s.sends.length === 0 ? (
          <View style={st.emptyAct}>
            <Icon name="send" size={20} color={C.muted} />
            <Text style={st.emptyText}>Take a screenshot or copy something. It shows up here.</Text>
          </View>
        ) : (
          s.sends.slice(0, 8).map((x, i) => <ActivityRow key={x.id} x={x} first={i === 0} />)
        )}
      </Card>

      <Pressable
        onPress={() => {
          tap();
          setAdvanced((v) => !v);
        }}
        style={st.advToggle}>
        <Text style={st.advText}>Advanced</Text>
        <View style={{ transform: [{ rotate: advanced ? '180deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={16} color={C.muted} />
        </View>
      </Pressable>
      {advanced ? (
        <Card>
          <Row
            first
            icon="terminal"
            title="Crypto benchmark"
            desc={bench ?? 'Measure encryption speed on this phone.'}
            onPress={async () => {
              setBench('Running…');
              setBench(Object.entries(await runCryptoBench()).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · '));
            }}
          />
          <Row
            icon="unlink"
            title="Unpair this phone"
            desc={`It will lose number ${number ?? ''} on ${hub.name}.`}
            onPress={() =>
              Alert.alert('Unpair?', `This phone will forget ${hub.name} and lose its number.`, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Unpair', style: 'destructive', onPress: () => void forget() },
              ])
            }
          />
        </Card>
      ) : null}
    </View>
  );
}

const SOURCE: Record<string, string> = { screenshot: 'Screenshot', auto: 'Copied', tile: 'Tile', share: 'Shared', app: 'Sent' };

function ActivityRow({ x, first }: { x: SendLog; first: boolean }) {
  const icon: IconName = x.kind === 'image' ? 'image' : 'text';
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 15000); // refresh "x min ago"
    return () => clearInterval(t);
  }, []);
  return (
    <View style={[st.act, !first && st.actLine]}>
      <View style={st.actIcon}>
        <Icon name={icon} size={17} color={C.text2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.actTitle}>
          {SOURCE[x.source] ?? 'Sent'} · {x.kind === 'image' ? 'image' : 'text'}
        </Text>
        <Text style={st.actMeta} numberOfLines={1}>
          {x.ok ? `${formatBytes(x.bytes)} · ${formatMs(x.ms)}` : x.reason ?? 'failed'} · {ago(x.at)}
        </Text>
      </View>
      <View style={[st.actState, { backgroundColor: x.ok ? tint(C.ok, 0.12) : tint(C.bad, 0.12) }]}>
        <Icon name={x.ok ? 'check' : 'x'} size={14} color={x.ok ? C.ok : C.bad} strokeWidth={2.4} />
      </View>
    </View>
  );
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${Math.round(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
const formatMs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const ago = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 10 ? 'just now' : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`;
};

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: 18 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  brandText: { color: C.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18, marginTop: 4 },

  hero: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 48, marginBottom: 36 },
  heroTile: { width: 76, height: 76, borderRadius: 22, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line2, alignItems: 'center', justifyContent: 'center' },
  heroTrack: { width: 84, height: 20, alignItems: 'center', justifyContent: 'center' },
  heroLine: { position: 'absolute', left: 8, right: 8, height: 2, borderRadius: 1, backgroundColor: C.surface3 },
  heroDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.accent },
  h1: { color: C.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.8, lineHeight: 36 },
  lead: { color: C.text2, fontSize: 16, lineHeight: 23, marginTop: 10 },
  hint: { color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 12 },

  hubCard: { backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  colourRule: { height: 3, marginHorizontal: 22, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  hubRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, paddingTop: 14 },
  hubIcon: { width: 46, height: 46, borderRadius: 14, backgroundColor: C.surface3, alignItems: 'center', justifyContent: 'center' },
  hubName: { color: C.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  hubMeta: { color: C.muted, fontSize: 13.5, marginTop: 2 },
  numTag: { width: 44, height: 44, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  numText: { fontSize: 20, fontWeight: '800' },
  hubFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: C.surface2 },
  hubFootText: { color: C.muted, fontSize: 13 },
  kbd: { color: C.text2, fontFamily: 'monospace', fontSize: 12, fontWeight: '700' },
  reconnect: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: C.surface3, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9 },
  reconnectText: { color: C.text, fontSize: 13, fontWeight: '700' },

  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  count: { color: C.muted, fontSize: 12, fontWeight: '700' },

  act: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  actLine: { borderTopWidth: 1, borderTopColor: C.line },
  actIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: C.surface3, alignItems: 'center', justifyContent: 'center' },
  actTitle: { color: C.text, fontSize: 15, fontWeight: '600' },
  actMeta: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  actState: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  emptyAct: { alignItems: 'center', gap: 10, paddingVertical: 26, paddingHorizontal: 24 },
  emptyText: { color: C.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },

  advToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 18, marginTop: 6 },
  advText: { color: C.muted, fontSize: 13, fontWeight: '600' },
});
