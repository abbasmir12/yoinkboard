import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pairFromUri } from '@/lib/store';
import { Icon } from '@/ui/icon';
import { Button } from '@/ui/kit';
import { C } from '@/ui/theme';

const FRAME = Math.min(280, Dimensions.get('window').width - 96);

export default function PairScreen() {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  const scan = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(Animated.timing(scan, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true })).start();
  }, [scan]);

  const close = (
    <Pressable onPress={() => router.back()} hitSlop={12} style={[st.close, { top: insets.top + 10 }]} accessibilityLabel="Close">
      <Icon name="x" size={20} color={C.text} strokeWidth={2} />
    </Pressable>
  );

  if (!permission) return <View style={st.fill} />;
  if (!permission.granted) {
    return (
      <View style={[st.fill, st.center, { paddingHorizontal: 28 }]}>
        {close}
        <View style={st.permIcon}>
          <Icon name="camera" size={30} color={C.text} />
        </View>
        <Text style={st.permTitle}>Scan the code on your laptop</Text>
        <Text style={st.permText}>Yoinkboard uses the camera only to read the pairing QR. Nothing is recorded.</Text>
        <Button title="Allow camera" icon="camera" onPress={requestPermission} style={{ alignSelf: 'stretch', marginTop: 24 }} />
      </View>
    );
  }

  const onScan = async ({ data }: { data: string }) => {
    if (handled.current || !data.startsWith('crossboard://pair?')) return;
    handled.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setBusy(true);
    setError(null);
    try {
      await pairFromUri(data);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.back();
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError((e as Error).message);
      handled.current = false;
    } finally {
      setBusy(false);
    }
  };

  const y = scan.interpolate({ inputRange: [0, 1], outputRange: [8, FRAME - 10] });
  const tone = error ? C.bad : busy ? C.ok : '#FFFFFF';

  return (
    <View style={st.fill}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={busy ? undefined : onScan} />

      {/* dim everything except the frame */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={st.dim} />
        <View style={{ flexDirection: 'row', height: FRAME }}>
          <View style={st.dim} />
          <View style={{ width: FRAME, height: FRAME }}>
            {(['tl', 'tr', 'bl', 'br'] as const).map((k) => (
              <View key={k} style={[st.corner, st[k], { borderColor: tone }]} />
            ))}
            {!busy ? <Animated.View style={[st.scanLine, { transform: [{ translateY: y }] }]} /> : null}
          </View>
          <View style={st.dim} />
        </View>
        <View style={st.dim} />
      </View>

      <View style={[st.top, { paddingTop: insets.top + 16 }]} pointerEvents="none">
        <Text style={st.title}>Pair with your laptop</Text>
        <Text style={st.sub}>On the laptop: Yoinkboard → Pair</Text>
      </View>
      {close}

      <View style={[st.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <View style={st.sheetRow}>
          {busy ? <ActivityIndicator color={C.ok} /> : <Icon name={error ? 'alert' : 'qr'} size={20} color={error ? C.bad : C.text2} />}
          <Text style={[st.sheetText, error && { color: '#F6C9C9' }]}>{busy ? 'Pairing securely…' : error ?? 'Point the camera at the QR code. Both devices need the same Wi-Fi.'}</Text>
        </View>
      </View>
    </View>
  );
}

const CORNER = 30;
const st = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  dim: { flex: 1, backgroundColor: 'rgba(5,5,8,0.62)' },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: '#fff' },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 16 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 16 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 16 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 16 },
  scanLine: { position: 'absolute', left: 14, right: 14, height: 2, borderRadius: 1, backgroundColor: C.accent, opacity: 0.9 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', paddingHorizontal: 60 },
  title: { color: '#fff', fontSize: 19, fontWeight: '800', letterSpacing: -0.2 },
  sub: { color: 'rgba(255,255,255,0.65)', fontSize: 14, marginTop: 4 },
  close: { position: 'absolute', left: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(30,30,38,0.75)', alignItems: 'center', justifyContent: 'center' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 18, backgroundColor: 'rgba(11,11,15,0.94)', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderColor: C.line2 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetText: { flex: 1, color: C.text2, fontSize: 15, lineHeight: 21 },
  permIcon: { width: 72, height: 72, borderRadius: 22, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line2, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  permTitle: { color: C.text, fontSize: 22, fontWeight: '800', textAlign: 'center', letterSpacing: -0.3 },
  permText: { color: C.text2, fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 21 },
});
