// "Automatic" card: screenshots (A), power mode (D), and tips for the tile (B) and share menu (C).
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/text';

import { CrossboardNative, type NativeStatus } from '../../modules/crossboard-native';
import { startBackgroundSync } from '@/lib/store';
import { Icon } from '@/ui/icon';
import { Card, Row, Toggle, tap } from '@/ui/kit';
import { C } from '@/ui/theme';

export function AutoSend() {
  const [s, setS] = useState<NativeStatus | null>(() => CrossboardNative?.status() ?? null);
  const [copied, setCopied] = useState(false);
  const refresh = () => setS(CrossboardNative?.status() ?? null);

  useEffect(() => {
    const t = setInterval(refresh, 2000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh()); // back from Settings
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, []);

  if (!CrossboardNative || !s) {
    return (
      <Card>
        <Row first icon="alert" title="Automatic sending unavailable" desc="It needs the Yoinkboard app build, not Expo Go." />
      </Card>
    );
  }

  const toggle = async (key: 'autoScreenshots' | 'powerMode', v: boolean) => {
    if (!s.serviceRunning) await startBackgroundSync();
    CrossboardNative!.setOption(key, v);
    refresh();
  };
  const adb = `adb shell pm grant ${s.packageName} android.permission.READ_LOGS`;
  const needsSetup = s.powerMode && (!s.readLogs || !s.overlay);

  return (
    <Card>
      <Row
        first
        icon="image"
        title="Screenshots"
        desc={!s.media ? 'Allow photo access to send them automatically.' : s.screenshotsRunning ? 'Every new screenshot is sent.' : 'Off'}
        right={<Toggle value={s.autoScreenshots && s.media} onChange={(v) => void toggle('autoScreenshots', v)} />}
      />
      <Row
        icon="bolt"
        title="Copied text"
        desc={s.powerRunning ? `Copy anything and it's sent.${s.powerTriggers ? ` ${s.powerTriggers} so far.` : ''}` : s.powerMode ? 'Finish the two setup steps below.' : 'Off. Use the tile or Share menu instead.'}
        right={<Toggle value={s.powerMode} onChange={(v) => void toggle('powerMode', v)} />}
      />

      {s.powerMode && s.readLogs ? (
        <View style={st.hint}>
          <Icon name="alert" size={14} color={C.text2} />
          <Text style={st.privacyText}>
            After the app restarts, Android 13 may ask "Allow access to all device logs?". Tap "Allow one-time access" so copied text keeps sending.
          </Text>
        </View>
      ) : null}

      {needsSetup ? (
        <View style={st.setup}>
          <Step done={s.readLogs} n={1} title="Grant log access, once, from a computer">
            {!s.readLogs ? (
              <Pressable
                onPress={() => {
                  tap();
                  void Clipboard.setStringAsync(adb);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                style={st.code}>
                <Text style={st.codeText} numberOfLines={2}>
                  {adb}
                </Text>
                <Icon name={copied ? 'check' : 'copy'} size={15} color={copied ? C.ok : C.text2} />
              </Pressable>
            ) : null}
          </Step>
          <Step done={s.overlay} n={2} title='Allow "Display over other apps"'>
            {!s.overlay ? (
              <Pressable
                onPress={() => {
                  tap();
                  CrossboardNative!.openOverlaySettings();
                }}
                style={st.link}>
                <Text style={st.linkText}>Open setting</Text>
                <Icon name="chevronRight" size={14} color={C.text} />
              </Pressable>
            ) : null}
          </Step>
          <View style={st.privacy}>
            <Icon name="shield" size={14} color={C.ok} />
            <Text style={st.privacyText}>Yoinkboard only reads Android's "clipboard changed" signal from the system log. Log contents are never stored or sent.</Text>
          </View>
        </View>
      ) : null}

      <Row icon="grid" title="Quick Settings tile" desc='Add "Send clipboard": swipe down twice, then edit.' />
      <Row icon="share" title="Share menu" desc='Choose "Send to laptop" from any app.' />
    </Card>
  );
}

function Step({ done, n, title, children }: { done: boolean; n: number; title: string; children?: React.ReactNode }) {
  return (
    <View style={st.step}>
      <View style={[st.stepN, done && st.stepDone]}>{done ? <Icon name="check" size={12} color={C.bg} strokeWidth={2.6} /> : <Text style={st.stepNText}>{n}</Text>}</View>
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={[st.stepTitle, done && { color: C.muted }]}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  setup: { marginHorizontal: 12, marginBottom: 12, padding: 12, gap: 14, borderRadius: 14, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line },
  step: { flexDirection: 'row', gap: 10 },
  stepN: { width: 22, height: 22, borderRadius: 7, backgroundColor: C.surface3, alignItems: 'center', justifyContent: 'center' },
  stepDone: { backgroundColor: C.ok },
  stepNText: { color: C.text2, fontSize: 12, fontWeight: '800' },
  stepTitle: { color: C.text, fontSize: 14, fontWeight: '600', marginTop: 2 },
  code: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.bg, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: C.line },
  codeText: { flex: 1, color: C.text2, fontFamily: 'monospace', fontSize: 11.5 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: C.surface3, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  linkText: { color: C.text, fontSize: 13, fontWeight: '700' },
  hint: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginHorizontal: 16, marginBottom: 12 },
  privacy: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  privacyText: { flex: 1, color: C.muted, fontSize: 12, lineHeight: 17 },
});
