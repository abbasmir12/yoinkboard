import '@/lib/polyfills';

import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { init } from '@/lib/store';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    void init().finally(() => SplashScreen.hideAsync());
  }, []);
  return (
    <ThemeProvider value={DarkTheme}>
      <Stack screenOptions={{ headerStyle: { backgroundColor: '#0E0B14' }, headerTintColor: '#F2EEF8', contentStyle: { backgroundColor: '#0E0B14' } }}>
        <Stack.Screen name="index" options={{ title: 'Crossboard' }} />
        <Stack.Screen name="pair" options={{ title: 'Scan the laptop QR', presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
  );
}
