import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ConsentSheet } from '@/components/ConsentSheet';
import { noticeHaptic } from '@/feedback/haptics';
import { loop, play } from '@/feedback/sfx';
import { useJob } from '@/hooks/useJob';
import { useSettings } from '@/hooks/useSettings';
import { ACTIVE_STATES, type Job } from '@/lib/jobs';
import { LOCAL_NETWORK_DENIED_MESSAGE } from '@/lib/macServer';
import { updateSettings } from '@/lib/settings';
import { overallProgress } from '@/pipeline/jobProgress';
import { STEP_LABELS, STEP_ORDER, jobHeadline, stageText, stepIndex } from '@/pipeline/jobText';
import { continueWithRating, discardJob, retryJob, saveWithoutRating } from '@/pipeline/processor';
import { border, colors, palette, space } from '@/theme/tokens';
import { BlockProgress } from '@/ui/BlockProgress';
import { PixelButton } from '@/ui/PixelButton';
import { PixelSpinner } from '@/ui/PixelSpinner';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { T } from '@/ui/T';
import { TopBar } from '@/ui/TopBar';

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function formatElapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function StepList({ job }: { readonly job: Job }) {
  const current = stepIndex(job.state);
  return (
    <View style={styles.steps}>
      {STEP_ORDER.map((step, index) => {
        const done = index < current;
        const active = index === current;
        const marker = done ? '[x]' : active ? '[>]' : '[ ]';
        return (
          <View key={step} style={styles.step} accessible accessibilityLabel={`${STEP_LABELS[step]}: ${done ? 'done' : active ? 'in progress' : 'waiting'}`}>
            <T variant="bodyStrong" color={done ? palette.mint : active ? palette.amber : colors.textMuted}>
              {marker}
            </T>
            <T variant="body" color={done || active ? colors.text : colors.textMuted}>
              {STEP_LABELS[step]}
            </T>
          </View>
        );
      })}
    </View>
  );
}

function useProcessingSound(active: boolean) {
  useEffect(() => {
    void loop('processingLoop', active);
    return () => {
      void loop('processingLoop', false);
    };
  }, [active]);
}

function useRevealWhenDone(job: Job | null | undefined) {
  useEffect(() => {
    if (job?.state !== 'done' || !job.itemId) return;
    void noticeHaptic('success');
    router.replace({ pathname: '/reveal/[id]', params: { id: job.itemId } });
  }, [job?.state, job?.itemId]);
}

function goToCollection() {
  router.dismissTo('/collection');
}

function NeedsConsent({ job, consent }: { readonly job: Job; readonly consent: string }) {
  const [open, setOpen] = useState(consent === 'unset');
  const saveUnrated = () => {
    setOpen(false);
    void saveWithoutRating(job.id);
  };
  return (
    <View style={styles.panel}>
      <T variant="heading">Your 3D model is ready</T>
      <T variant="body" color={colors.textMuted}>
        {consent === 'declined'
          ? 'AI rating is off, so nothing will be sent. Save it unrated or turn rating on for this find.'
          : 'One last step: decide whether to rate it with AI.'}
      </T>
      <PixelButton label="Rate it with AI" onPress={() => setOpen(true)} />
      <PixelButton label="Save without rating" kind="secondary" onPress={saveUnrated} />
      <ConsentSheet
        visible={open}
        onAgree={() => {
          setOpen(false);
          void updateSettings({ aiConsent: 'granted' }).then(() => continueWithRating(job.id));
        }}
        onDecline={() => {
          void updateSettings({ aiConsent: 'declined' });
          saveUnrated();
        }}
      />
    </View>
  );
}

function PersonRejected({ job }: { readonly job: Job }) {
  return (
    <View style={styles.panel}>
      <T variant="heading" color={palette.amber}>
        Objects only
      </T>
      <T variant="body">
        These frames look like a person. Gotcha IRL never rates or keeps people, so this scan was deleted. Try a mug, a
        plant, a bike or any other thing.
      </T>
      <PixelButton
        label="Scan something else"
        onPress={() => {
          void discardJob(job.id).then(() => router.replace('/scan'));
        }}
      />
      <PixelButton label="Back to collection" kind="ghost" onPress={() => void discardJob(job.id).then(goToCollection)} />
    </View>
  );
}

function Failed({ job }: { readonly job: Job }) {
  return (
    <View style={styles.panel}>
      <T variant="heading" color={palette.amber}>
        This scan hit a snag
      </T>
      <T variant="body">{job.error ?? 'Something went wrong while building your collectible.'}</T>
      <PixelButton label="Try again" onPress={() => void retryJob(job.id)} />
      <PixelButton
        label="Discard scan"
        kind="danger"
        sound="delete"
        onPress={() => void discardJob(job.id).then(goToCollection)}
      />
    </View>
  );
}

function Running({ job, now }: { readonly job: Job; readonly now: number }) {
  const waiting = job.nextAttemptAt > now;
  return (
    <View style={styles.panel}>
      <View style={styles.statusRow}>
        <PixelSpinner running={!waiting} />
        <View style={styles.statusText}>
          <T variant="heading" accessibilityLiveRegion="polite">
            {jobHeadline(job)}
          </T>
          <T variant="small" color={colors.textMuted}>
            Elapsed {formatElapsed(now - job.createdAt)}
          </T>
        </View>
      </View>
      <BlockProgress value={overallProgress(job)} label="Overall progress" />
      {stageText(job.stage) ? (
        <T variant="small" color={colors.textMuted}>
          {stageText(job.stage)}
        </T>
      ) : null}
      {waiting ? (
        <T variant="small" color={palette.amber}>
          {job.error ? `${job.error} ` : ''}Retrying in {formatElapsed(job.nextAttemptAt - now)}.
        </T>
      ) : null}
      {job.error === LOCAL_NETWORK_DENIED_MESSAGE ? (
        <PixelButton label="Open Settings" onPress={() => void Linking.openSettings()} />
      ) : null}
      <T variant="small" color={colors.textMuted}>
        {job.trainer === 'mac'
          ? 'Your Mac builds the 3D model in about two minutes. Keep it on the same Wi-Fi. You can leave this screen or close the app: it picks up where it left off.'
          : 'This iPhone builds the 3D model. You can leave this screen or close the app: it picks up where it left off.'}
      </T>
      <PixelButton label="Keep browsing" kind="secondary" onPress={goToCollection} />
    </View>
  );
}

function Body({ job, consent, now }: { readonly job: Job; readonly consent: string; readonly now: number }) {
  switch (job.state) {
    case 'awaiting_consent':
      return <NeedsConsent job={job} consent={consent} />;
    case 'rejected_person':
      return <PersonRejected job={job} />;
    case 'failed':
      return <Failed job={job} />;
    case 'done':
      return <StateView kind="loading" title="Opening your pack" />;
    default:
      return <Running job={job} now={now} />;
  }
}

export default function Processing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const job = useJob(id);
  const settings = useSettings();
  const active = !!job && ACTIVE_STATES.includes(job.state);
  const now = useNow(active);
  useProcessingSound(active && !!settings?.sound);
  useRevealWhenDone(job);

  useEffect(() => {
    if (job?.state === 'failed' || job?.state === 'rejected_person') {
      void play('error');
      void noticeHaptic('warning');
    }
  }, [job?.state]);

  return (
    <Screen>
      <TopBar title="Processing" onBack={goToCollection} />
      <ScrollView contentContainerStyle={styles.content}>
        {job === undefined || !settings ? <StateView kind="loading" title="Loading scan" /> : null}
        {job === null ? (
          <StateView kind="empty" title="Scan not found" message="It may have finished or been discarded." actionLabel="Back to collection" onAction={goToCollection} />
        ) : null}
        {job && settings ? (
          <>
            <StepList job={job} />
            <Body job={job} consent={settings.aiConsent} now={now} />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.xl },
  steps: {
    gap: space.sm,
    borderWidth: border.width,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    padding: space.lg,
  },
  step: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  panel: { gap: space.md },
  statusRow: { flexDirection: 'row', gap: space.lg, alignItems: 'center' },
  statusText: { flex: 1, gap: space.xxs },
});
