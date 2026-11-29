import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { utf8Encode, type MimeType } from '@crossboard/protocol';

import { AutoSend } from '@/components/auto-send';
import { runCryptoBench } from '@/lib/bench';
import { forget, reconnect, send, useCrossboard } from '@/lib/store';

const IMAGE_MIME: Record<string, MimeType> = { 'image/png': 'image/png', 'image/jpeg': 'image/jpeg', 'image/webp': 'image/webp' };

export default function Home() {
  const s = useCrossboard();
  const [busy, setBusy] = useState(false);
  const [bench, setBench] = useState<string | null>(null);

  const colour = s.welcome?.colour ?? s.hub?.colour ?? '#555';
  const number = s.welcome?.deviceNumber ?? s.hub?.deviceNumber;

  const sendClipboard = async () => {
    setBusy(true);
    try {
      // Allowed: the app is in the foreground with input focus (Android 10+ rule).
      if (await Clipboard.hasImageAsync()) {
        const img = await Clipboard.getImageAsync({ format: 'png' });
        if (img?.data) {
          const b64 = img.data.replace(/^data:image\/\w+;base64,/, '');
          await send(base64ToBytes(b64), { kind: 'image', mime: 'image/png', source: 'app', sensitive: false });
          return;
        }
      }
      const text = await Clipboard.getStringAsync();
      if (!text) {
        Alert.alert('Clipboard is empty', 'Copy something first, then come back here.');
        return;
      }
      await send(utf8Encode(text), { kind: 'text', mime: 'text/plain', source: 'app', sensitive: false });
    } finally {
      setBusy(false);
    }
  };

  const sendImage = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    setBusy(true);
    try {
      const bytes = await new File(a.uri).bytes();
      await send(bytes, { kind: 'image', mime: IMAGE_MIME[a.mimeType ?? ''] ?? 'image/jpeg', source: 'app', sensitive: false });
    } finally {
      setBusy(false);
    }
  };

  if (!s.ready) return <View style={st.screen} />;

  if (!s.hub) {
    return (
      <View style={[st.screen, st.center]}>
        <Text style={st.h1}>Pair with your laptop</Text>
        <Text style={st.muted}>On the laptop, open Crossboard and show the pairing QR. Both devices must be on the same Wi-Fi.</Text>
        <Link href="/pair" asChild>
          <Pressable style={st.primary}>
            <Text style={st.primaryText}>Scan QR</Text>
          </Pressable>
        </Link>
      </View>
    );
  }

  return (
    <ScrollView style={st.screen} contentContainerStyle={st.content}>
      <View style={[st.card, { borderColor: colour }]}>
        <View style={st.row}>
          <View style={[st.badge, { backgroundColor: colour }]}>
            <Text style={st.badgeText}>{number ?? '?'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.h2}>{s.hub.name}</Text>
            <Text style={st.muted}>
              {s.status === 'open' ? 'Connected' : s.status === 'connecting' ? 'Connecting…' : s.error ?? 'Offline'} · {s.hub.host}
            </Text>
          </View>
        </View>
        {s.status !== 'open' && s.status !== 'connecting' ? (
          <Pressable style={st.secondary} onPress={() => void reconnect()}>
            <Text style={st.secondaryText}>Reconnect</Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable style={[st.primary, busy && st.disabled]} disabled={busy} onPress={sendClipboard}>
        <Text style={st.primaryText}>Send clipboard</Text>
      </Pressable>
      <Pressable style={[st.secondary, busy && st.disabled]} disabled={busy} onPress={sendImage}>
        <Text style={st.secondaryText}>Send a screenshot or photo</Text>
      </Pressable>

      <Text style={st.section}>Automatic sending</Text>
      <AutoSend />

      <Text style={st.section}>Recent</Text>
      {s.sends.length === 0 ? <Text style={st.muted}>Nothing sent yet.</Text> : null}
      {s.sends.map((x) => (
        <Text key={x.id} style={x.ok ? st.log : st.logBad}>
          {x.ok ? '✓' : '✗'} {x.kind} · {formatBytes(x.bytes)} · {x.ms} ms{x.reason ? ` · ${x.reason}` : ''}
        </Text>
      ))}

      <Text style={st.section}>Diagnostics</Text>
      <Pressable
        style={st.secondary}
        onPress={async () => {
          setBench('running…');
          setBench(JSON.stringify(await runCryptoBench()));
        }}>
        <Text style={st.secondaryText}>Run crypto benchmark</Text>
      </Pressable>
      {bench ? <Text style={st.mono}>{bench}</Text> : null}

      <Pressable
        style={st.danger}
        onPress={() =>
          Alert.alert('Unpair?', 'This phone will forget the laptop and lose its number.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Unpair', style: 'destructive', onPress: () => void forget() },
          ])
        }>
        <Text style={st.dangerText}>Unpair</Text>
      </Pressable>
    </ScrollView>
  );
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${(n / 1024).toFixed(0)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0E0B14' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  content: { padding: 16, gap: 12 },
  card: { borderWidth: 2, borderRadius: 16, padding: 16, gap: 12, backgroundColor: '#17121F' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#0E0B14', fontWeight: '800', fontSize: 20 },
  h1: { color: '#F2EEF8', fontSize: 24, fontWeight: '700', textAlign: 'center' },
  h2: { color: '#F2EEF8', fontSize: 18, fontWeight: '700' },
  muted: { color: '#A79DB8', fontSize: 14, textAlign: 'left' },
  section: { color: '#A79DB8', fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: 12 },
  primary: { backgroundColor: '#FF7A1A', padding: 16, borderRadius: 14, alignItems: 'center' },
  primaryText: { color: '#0E0B14', fontSize: 17, fontWeight: '800' },
  secondary: { backgroundColor: '#241C31', padding: 14, borderRadius: 14, alignItems: 'center' },
  secondaryText: { color: '#F2EEF8', fontSize: 15, fontWeight: '600' },
  danger: { padding: 14, alignItems: 'center', marginTop: 24 },
  dangerText: { color: '#FF6B6B', fontWeight: '600' },
  disabled: { opacity: 0.5 },
  log: { color: '#B8E986', fontFamily: 'monospace', fontSize: 13 },
  logBad: { color: '#FF6B6B', fontFamily: 'monospace', fontSize: 13 },
  mono: { color: '#A79DB8', fontFamily: 'monospace', fontSize: 12 },
});
