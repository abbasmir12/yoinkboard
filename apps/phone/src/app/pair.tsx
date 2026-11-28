import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { pairFromUri } from '@/lib/store';

export default function PairScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  if (!permission) return <View style={s.center} />;
  if (!permission.granted) {
    return (
      <View style={s.center}>
        <Text style={s.text}>Crossboard needs the camera only to scan the pairing QR on your laptop.</Text>
        <Pressable style={s.button} onPress={requestPermission}>
          <Text style={s.buttonText}>Allow camera</Text>
        </Pressable>
      </View>
    );
  }

  const onScan = async ({ data }: { data: string }) => {
    if (handled.current || !data.startsWith('crossboard://pair?')) return;
    handled.current = true;
    setBusy(true);
    setError(null);
    try {
      await pairFromUri(data);
      router.back();
    } catch (e) {
      setError((e as Error).message);
      handled.current = false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.fill}>
      <CameraView style={s.fill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={busy ? undefined : onScan} />
      <View style={s.overlay}>
        {busy ? <ActivityIndicator color="#FF7A1A" /> : null}
        <Text style={s.text}>{busy ? 'Pairing…' : error ?? 'Point at the QR in the Crossboard window on your laptop.'}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: '#0E0B14' },
  overlay: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 24, gap: 8, backgroundColor: 'rgba(14,11,20,0.85)', alignItems: 'center' },
  text: { color: '#F2EEF8', fontSize: 16, textAlign: 'center' },
  button: { backgroundColor: '#FF7A1A', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  buttonText: { color: '#0E0B14', fontWeight: '700', fontSize: 16 },
});
