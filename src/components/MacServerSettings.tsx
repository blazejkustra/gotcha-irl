import { useState } from 'react';
import { Linking, StyleSheet, TextInput, View } from 'react-native';
import { findServer, isGotchaServer, LOCAL_NETWORK_DENIED_MESSAGE, LocalNetworkDeniedError } from '@/lib/macServer';
import { updateSettings, type Settings } from '@/lib/settings';
import { border, colors, fonts, palette, space } from '@/theme/tokens';
import { PixelButton } from '@/ui/PixelButton';
import { T } from '@/ui/T';

type Check = 'idle' | 'checking' | 'found' | 'missing' | 'denied';

function normalizeAddress(text: string): string {
  const trimmed = text.trim().replace(/\/$/, '');
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`;
  return /:\d+$/.test(withScheme) ? withScheme : `${withScheme}:8790`;
}

function statusText(check: Check, serverUrl: string | null): string {
  if (check === 'checking') return 'Looking for your Mac on this Wi-Fi…';
  if (check === 'denied') return LOCAL_NETWORK_DENIED_MESSAGE;
  if (check === 'missing') return 'No Mac found. Run "npm run server" on it and keep both on the same Wi-Fi.';
  if (serverUrl) return `Builds run on ${serverUrl}.`;
  return 'Not connected yet. The app looks for your Mac when a scan is ready.';
}

export function MacServerSettings({ settings }: { readonly settings: Settings }) {
  const [check, setCheck] = useState<Check>('idle');
  const [address, setAddress] = useState(settings.serverUrl ?? '');

  const remember = async (url: string | null) => {
    setCheck(url ? 'found' : 'missing');
    if (url) {
      setAddress(url);
      await updateSettings({ serverUrl: url });
    }
  };

  const search = async () => {
    setCheck('checking');
    try {
      await remember(await findServer(null));
    } catch (error) {
      if (!(error instanceof LocalNetworkDeniedError)) throw error;
      setCheck('denied');
    }
  };

  const applyTypedAddress = async () => {
    const url = normalizeAddress(address);
    if (!url) return;
    setCheck('checking');
    await remember((await isGotchaServer(url)) ? url : null);
  };

  return (
    <View style={styles.wrap}>
      <T variant="small" color={check === 'missing' || check === 'denied' ? palette.amber : colors.textMuted} accessibilityLiveRegion="polite">
        {statusText(check, settings.serverUrl)}
      </T>
      <PixelButton
        label={check === 'checking' ? 'Searching…' : 'Find my Mac'}
        kind="secondary"
        disabled={check === 'checking'}
        onPress={() => void search()}
        testID="settings-find-mac"
      />
      {check === 'denied' ? (
        <PixelButton label="Open Settings" kind="secondary" onPress={() => void Linking.openSettings()} />
      ) : null}
      <T variant="label" color={colors.textMuted}>
        Or type its address
      </T>
      <TextInput
        value={address}
        onChangeText={setAddress}
        onSubmitEditing={() => void applyTypedAddress()}
        placeholder="192.168.1.20:8790"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="done"
        accessibilityLabel="Mac address"
        style={styles.input}
        testID="settings-mac-address"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm, paddingVertical: space.sm },
  input: {
    borderWidth: border.width,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: fonts.mono,
    fontSize: 15,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 44,
  },
});
