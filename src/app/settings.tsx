import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Constants from 'expo-constants';
import { ConsentSheet } from '@/components/ConsentSheet';
import { MacServerSettings } from '@/components/MacServerSettings';
import { tapHaptic } from '@/feedback/haptics';
import { play } from '@/feedback/sfx';
import { useSettings } from '@/hooks/useSettings';
import { loadDemoCollection } from '@/lib/demo';
import { deleteDemoItems } from '@/lib/items';
import { updateSettings, type Settings } from '@/lib/settings';
import { border, colors, palette, space } from '@/theme/tokens';
import { PixelButton } from '@/ui/PixelButton';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { T } from '@/ui/T';
import { Toggle } from '@/ui/Toggle';
import { TopBar } from '@/ui/TopBar';

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <View style={styles.section}>
      <T variant="heading" color={palette.mint} accessibilityRole="header">
        {title}
      </T>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function LinkRow({ label, href }: { readonly label: string; readonly href: Href }) {
  return (
    <Pressable
      onPress={() => {
        void play('tap');
        void tapHaptic();
        router.push(href);
      }}
      accessibilityRole="link"
      accessibilityLabel={label}
      style={styles.linkRow}
    >
      <T variant="bodyStrong" style={styles.linkLabel}>
        {label}
      </T>
      <T variant="button" color={colors.textMuted}>
        {'>'}
      </T>
    </Pressable>
  );
}

function consentSummary(settings: Settings) {
  if (settings.aiConsent === 'granted') return 'On. Key frames of new scans are sent through our server to Anthropic for rating.';
  if (settings.aiConsent === 'declined') return 'Off. Nothing is sent for rating; new finds are saved unrated.';
  return 'Not decided yet. You will be asked before anything is sent.';
}

function DemoControls({ seeded }: { readonly seeded: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = (task: () => Promise<void>) => {
    setBusy(true);
    void task().finally(() => setBusy(false));
  };
  return (
    <View style={styles.buttons}>
      <T variant="small" color={colors.textMuted}>
        5 sample collectibles with ready-made ratings. They work offline and never contact a server.
      </T>
      <PixelButton
        label={seeded ? 'Reload demo collection' : 'Add demo collection'}
        kind="secondary"
        disabled={busy}
        onPress={() => run(loadDemoCollection)}
        testID="settings-demo-load"
      />
      {seeded ? (
        <PixelButton
          label="Remove demo collection"
          kind="ghost"
          disabled={busy}
          onPress={() =>
            run(async () => {
              await deleteDemoItems();
              await updateSettings({ demoSeeded: false });
            })
          }
        />
      ) : null}
    </View>
  );
}

export default function SettingsScreen() {
  const settings = useSettings();
  const [consentOpen, setConsentOpen] = useState(false);

  if (!settings) {
    return (
      <Screen>
        <TopBar title="Settings" />
        <StateView kind="loading" title="Loading settings" />
      </Screen>
    );
  }

  const version = `${Constants.expoConfig?.version ?? '1.0.0'} (${Constants.expoConfig?.ios?.buildNumber ?? '1'})`;

  return (
    <Screen edges={['top']}>
      <TopBar title="Settings" />
      <ScrollView contentContainerStyle={styles.content}>
        <Section title="AI rating">
          <Toggle
            label="Rate new finds with AI"
            description={consentSummary(settings)}
            value={settings.aiConsent === 'granted'}
            onChange={(on) => {
              if (on) setConsentOpen(true);
              else void updateSettings({ aiConsent: 'declined' });
            }}
          />
        </Section>
        <Section title="3D builds">
          <MacServerSettings settings={settings} />
          <Toggle
            label="Experimental: train on this iPhone"
            description="Builds the 3D model on the phone's GPU instead of your Mac, with no Mac needed. Takes a few minutes and keeps the app open; leaving the app pauses it."
            value={settings.trainer === 'phone'}
            onChange={(on) => void updateSettings({ trainer: on ? 'phone' : 'mac' })}
          />
        </Section>
        <Section title="Feel">
          <Toggle label="Sound effects" value={settings.sound} onChange={(sound) => void updateSettings({ sound })} />
          <Toggle label="Haptics" value={settings.haptics} onChange={(haptics) => void updateSettings({ haptics })} />
          <Toggle
            label="CRT screen effect"
            description="Scanlines and glow on the 3D viewer. Always off when Reduce Motion is on."
            value={settings.crt}
            onChange={(crt) => void updateSettings({ crt })}
          />
        </Section>
        <Section title="Demo collection">
          <DemoControls seeded={settings.demoSeeded} />
        </Section>
        <Section title="Legal">
          <LinkRow label="Privacy policy" href="/legal/privacy" />
          <LinkRow label="Terms of use" href="/legal/terms" />
          <LinkRow label="Credits and licenses" href="/legal/credits" />
        </Section>
        <T variant="small" color={colors.textMuted} align="center">
          Gotcha IRL {version}
        </T>
      </ScrollView>
      <ConsentSheet
        visible={consentOpen}
        onAgree={() => {
          setConsentOpen(false);
          void updateSettings({ aiConsent: 'granted' });
        }}
        onDecline={() => {
          setConsentOpen(false);
          void updateSettings({ aiConsent: 'declined' });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.xl, paddingBottom: space.xxl * 2 },
  section: { gap: space.sm },
  sectionBody: {
    borderWidth: border.width,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  buttons: { gap: space.md, paddingVertical: space.sm },
  linkRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  linkLabel: { flex: 1 },
});
