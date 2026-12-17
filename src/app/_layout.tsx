import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { addNetworkStateListener } from 'expo-network';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { getDb } from '@/lib/db';
import { loadSettings } from '@/lib/settings';
import { onlineAgain, resumeOpenJobs } from '@/pipeline/processor';
import { colors } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync();

async function boot() {
  await getDb();
  await loadSettings();
  await resumeOpenJobs();
}

function useBackgroundWork(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void resumeOpenJobs();
    });
    const network = addNetworkStateListener((state) => {
      if (state.isInternetReachable) void onlineAgain();
    });
    return () => {
      appState.remove();
      network.remove();
    };
  }, [ready]);
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    boot()
      .catch(() => undefined)
      .finally(() => {
        setReady(true);
        void SplashScreen.hideAsync();
      });
  }, []);

  useBackgroundWork(ready);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      {ready ? (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
            animation: 'fade_from_bottom',
          }}
        >
          <Stack.Screen name="index" options={{ animation: 'none' }} />
          <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="collection" options={{ animation: 'fade' }} />
          <Stack.Screen name="reveal/[id]" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="processing/[id]" options={{ gestureEnabled: false }} />
        </Stack>
      ) : null}
    </GestureHandlerRootView>
  );
}
