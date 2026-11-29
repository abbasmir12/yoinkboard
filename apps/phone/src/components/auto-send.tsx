// "Automatic sending" panel: screenshots (A), tile + share sheet (B, C), power mode (D).
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { CrossboardNative, type NativeStatus } from '../../modules/crossboard-native';
import { startBackgroundSync } from '@/lib/store';

export function AutoSend() {
  const [s, setS] = useState<NativeStatus | null>(() => CrossboardNative?.status() ?? null);
  const refresh = () => setS(CrossboardNative?.status() ?? null);

  useEffect(() => {
    const t = setInterval(refresh, 2000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh()); // back from Settings
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, []);

  if (!CrossboardNative || !s) return <Text style={st.muted}>Automatic sending needs the Crossboard app build (not Expo Go).</Text>;

  const toggle = async (key: 'autoScreenshots' | 'powerMode', v: boolean) => {
    if (!s.serviceRunning) await startBackgroundSync();
    CrossboardNative!.setOption(key, v);
    refresh();
  };
  const adb = `adb shell pm grant ${s.packageName} android.permission.READ_LOGS`;

  return (
    <View style={st.box}>
      <Row
        title="Screenshots"
        desc={s.media ? (s.screenshotsRunning ? 'Every new screenshot is sent automatically.' : 'Off') : 'Allow photo access to send screenshots automatically.'}
        value={s.autoScreenshots && s.media}
        onChange={(v) => void toggle('autoScreenshots', v)}
      />
      <View style={st.sep} />
      <Row
        title="Copied text (power mode)"
        desc={
          s.powerRunning
            ? `On. Copy anything and it is sent.${s.powerTriggers ? ` (${s.powerTriggers} sent)` : ''}`
            : s.powerMode
              ? 'Needs the setup steps below.'
              : 'Off. Use the "Send clipboard" tile or Share → Send to laptop instead.'
        }
        value={s.powerMode}
        onChange={(v) => void toggle('powerMode', v)}
      />
      {s.powerMode && (!s.readLogs || !s.overlay) ? (
        <View style={st.setup}>
          <Step done={s.readLogs} n={1} text="One-time, from a computer with adb (USB debugging on):" />
          {!s.readLogs ? (
            <Pressable onPress={() => void Clipboard.setStringAsync(adb)}>
              <Text style={st.code}>{adb}</Text>
              <Text style={st.hint}>Tap to copy the command. Then force-stop and reopen Crossboard.</Text>
            </Pressable>
          ) : null}
          <Step done={s.overlay} n={2} text='Allow "Display over other apps" so Crossboard can grab the clipboard the moment you copy.' />
          {!s.overlay ? (
            <Pressable style={st.btn} onPress={() => CrossboardNative!.openOverlaySettings()}>
              <Text style={st.btnText}>Open setting</Text>
            </Pressable>
          ) : null}
          <Text style={st.hint}>
            Privacy: power mode reads only Android's clipboard-service log line that says the clipboard changed. Log contents are never stored or sent.
          </Text>
        </View>
      ) : null}
      <View style={st.sep} />
      <Text style={st.tip}>
        Tip: add the <Text style={st.b}>Send clipboard</Text> tile to Quick Settings (pull down twice → edit ✎), or use Share → <Text style={st.b}>Send to laptop</Text> from any app.
      </Text>
    </View>
  );
}

function Row(p: { title: string; desc: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={st.row}>
      <View style={{ flex: 1 }}>
        <Text style={st.title}>{p.title}</Text>
        <Text style={st.muted}>{p.desc}</Text>
      </View>
      <Switch value={p.value} onValueChange={p.onChange} trackColor={{ true: '#FF7A1A', false: '#3a3048' }} thumbColor="#F2EEF8" />
    </View>
  );
}

function Step(p: { done: boolean; n: number; text: string }) {
  return (
    <Text style={p.done ? st.stepDone : st.step}>
      {p.done ? '✓' : `${p.n}.`} {p.text}
    </Text>
  );
}

const st = StyleSheet.create({
  box: { backgroundColor: '#17121F', borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: '#2E2540' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: '#F2EEF8', fontSize: 16, fontWeight: '700' },
  muted: { color: '#A79DB8', fontSize: 13, marginTop: 2 },
  sep: { height: 1, backgroundColor: '#2E2540' },
  setup: { backgroundColor: '#211A2C', borderRadius: 12, padding: 12, gap: 8 },
  step: { color: '#F2EEF8', fontSize: 14 },
  stepDone: { color: '#B8E986', fontSize: 14 },
  code: { color: '#FFB070', fontFamily: 'monospace', fontSize: 12, backgroundColor: '#0E0B14', padding: 8, borderRadius: 8 },
  hint: { color: '#A79DB8', fontSize: 12, marginTop: 4 },
  btn: { backgroundColor: '#FF7A1A', padding: 10, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#0E0B14', fontWeight: '800' },
  tip: { color: '#A79DB8', fontSize: 13 },
  b: { color: '#F2EEF8', fontWeight: '700' },
});
