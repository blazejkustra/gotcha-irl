import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Capture, CapturePreview, type CaptureUpdate } from '@modules/capture';
import type { SampleScan } from '@/dev/sampleScans';
import { noticeHaptic } from '@/feedback/haptics';
import { play } from '@/feedback/sfx';
import { deleteFolderQuietly, storedDirectory } from '@/lib/files';
import { newId } from '@/lib/ids';
import { startScan } from '@/pipeline/processor';
import { scanPaths } from '@/pipeline/scanPaths';
import { advanceCoverage, coveredFraction, emptyCoverage, tipFor, TIP_TEXT, type Coverage } from '@/scan/coverage';
import { border, colors, palette, space } from '@/theme/tokens';
import { PixelButton } from '@/ui/PixelButton';
import { ScanRing } from '@/ui/ScanRing';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { T } from '@/ui/T';
import { TopBar } from '@/ui/TopBar';

const MIN_PHOTOS = 40;

const devSamples: typeof import('@/dev/sampleScans') | null = __DEV__ ? require('@/dev/sampleScans') : null;

type Phase = 'ready' | 'recording' | 'saving';
type Access = 'unknown' | 'granted' | 'denied';

function useCameraAccess(enabled: boolean): Access {
  const [access, setAccess] = useState<Access>('unknown');
  useEffect(() => {
    if (!enabled) return;
    Capture.requestCameraAccess().then(
      (granted) => setAccess(granted ? 'granted' : 'denied'),
      () => setAccess('denied'),
    );
  }, [enabled]);
  return access;
}

/** Follows ARKit's tracking feed, filling the ring from real camera poses while recording. */
function useCaptureFeed(phase: Phase) {
  const [coverage, setCoverage] = useState<Coverage>(emptyCoverage);
  const [sample, setSample] = useState<CaptureUpdate | null>(null);
  useEffect(() => {
    const subscription = Capture.addListener('onCaptureUpdate', (update) => {
      setSample(update);
      if (phase === 'recording') setCoverage((previous) => advanceCoverage(previous, update));
    });
    return () => subscription.remove();
  }, [phase]);
  return { coverage, sample, resetCoverage: () => setCoverage(emptyCoverage()) };
}

function PrivacyNote() {
  return (
    <T variant="small" color={colors.textMuted}>
      Your photos and the 3D model stay on this iPhone and your own Mac. Only four still frames go to the AI rater, and
      only if you say yes.
    </T>
  );
}

function SampleScans({ onError }: { readonly onError: (message: string) => void }) {
  const [samples] = useState<SampleScan[]>(() => (__DEV__ ? (devSamples?.listSampleScans() ?? []) : []));
  if (!__DEV__ || !devSamples || samples.length === 0) return null;
  const open = async (name: string) => {
    try {
      const id = await devSamples.startSampleScan(name);
      router.replace({ pathname: '/processing/[id]', params: { id } });
    } catch (error) {
      onError(error instanceof Error ? error.message : 'The sample scan could not be loaded.');
    }
  };
  return (
    <View style={styles.samples}>
      <T variant="label" color={colors.textMuted}>
        Development: recorded scans
      </T>
      {samples.map((sample) => (
        <PixelButton
          key={sample.name}
          label={`${sample.name} (${sample.frames} photos)`}
          kind="secondary"
          onPress={() => void open(sample.name)}
          testID={`scan-sample-${sample.name}`}
        />
      ))}
    </View>
  );
}

function NoTracking({ onError }: { readonly onError: (message: string) => void }) {
  return (
    <View style={styles.gate}>
      <T variant="title">Needs an iPhone camera</T>
      <T variant="body">
        Scanning tracks the phone in 3D while you walk around an object. This device can’t do that, so try it on an
        iPhone.
      </T>
      <SampleScans onError={onError} />
    </View>
  );
}

function CameraDenied() {
  return (
    <View style={styles.gate}>
      <T variant="title">Camera time</T>
      <T variant="body">
        Gotcha IRL takes photos while you walk one slow circle around an object, then turns them into a 3D collectible.
      </T>
      <PrivacyNote />
      <T variant="small" color={palette.amber}>
        Camera access is off for Gotcha IRL. Turn it on in the Settings app to scan.
      </T>
      <PixelButton label="Open Settings" onPress={() => void Linking.openSettings()} />
    </View>
  );
}

function recordingLabel(phase: Phase, photos: number) {
  if (phase === 'saving') return 'Saving…';
  if (photos < MIN_PHOTOS) return `Keep going (${photos}/${MIN_PHOTOS} photos)`;
  return `Done (${photos} photos)`;
}

function useTipFeedback(phase: Phase, tip: ReturnType<typeof tipFor>) {
  const lastTip = useRef(tip);
  useEffect(() => {
    if (phase !== 'recording' || tip === lastTip.current) return;
    lastTip.current = tip;
    if (tip === 'too_fast') void noticeHaptic('warning');
    if (tip === 'complete') void play('scanComplete');
  }, [tip, phase]);
}

function CameraScan({ onError }: { readonly onError: (message: string) => void }) {
  const [phase, setPhase] = useState<Phase>('ready');
  const { coverage, sample, resetCoverage } = useCaptureFeed(phase);
  const scanId = useRef<string | null>(null);
  const tip = tipFor(coverage, sample);
  const photos = sample?.keyframes ?? 0;
  useTipFeedback(phase, tip);

  useEffect(
    () => () => {
      if (!scanId.current) return;
      void Capture.cancel();
      deleteFolderQuietly(scanPaths(scanId.current).dir);
    },
    [],
  );

  const record = async () => {
    const id = newId();
    scanId.current = id;
    resetCoverage();
    void play('shutter');
    try {
      await Capture.start(storedDirectory(scanPaths(id).dir).uri);
      setPhase('recording');
    } catch (error) {
      scanId.current = null;
      onError(error instanceof Error ? error.message : 'The scan could not start.');
    }
  };

  const finish = async () => {
    const id = scanId.current;
    if (!id) return;
    setPhase('saving');
    void play('scanComplete');
    try {
      const result = await Capture.finish();
      scanId.current = null;
      await startScan(id, result.keyframes, 'capture');
      router.replace({ pathname: '/processing/[id]', params: { id } });
    } catch (error) {
      scanId.current = null;
      deleteFolderQuietly(scanPaths(id).dir);
      setPhase('ready');
      onError(error instanceof Error ? error.message : 'The scan could not be saved.');
    }
  };

  return (
    <View style={styles.cameraWrap}>
      <CapturePreview style={StyleSheet.absoluteFill} accessibilityLabel="Camera preview" />
      <View style={styles.overlay} pointerEvents="none">
        <ScanRing size={260} covered={coverage.covered} activeIndex={phase === 'recording' ? coverage.segment : -1} />
        <View style={styles.ringCenter}>
          <T variant="title" color={palette.mint}>
            {Math.round(coveredFraction(coverage) * 100)}%
          </T>
          <T variant="small">{phase === 'ready' ? 'ready' : `${photos} photos`}</T>
        </View>
      </View>
      <View style={styles.tipBox} accessibilityLiveRegion="polite">
        <T variant="bodyStrong" color={tip === 'keep_going' || tip === 'complete' ? palette.bone : palette.amber} align="center">
          {phase === 'ready' && tip !== 'starting' ? 'Center the object, tap Start, then walk one slow circle' : TIP_TEXT[tip]}
        </T>
      </View>
      <View style={styles.controls}>
        {phase === 'ready' ? (
          <PixelButton label="Start scan" onPress={() => void record()} sound={null} testID="scan-record" />
        ) : (
          <PixelButton
            label={recordingLabel(phase, photos)}
            disabled={phase === 'saving' || photos < MIN_PHOTOS}
            onPress={() => void finish()}
            sound={null}
            testID="scan-stop"
          />
        )}
      </View>
    </View>
  );
}

function ScanBody({ onError }: { readonly onError: (message: string) => void }) {
  const supported = Capture.isSupported();
  const access = useCameraAccess(supported);
  if (!supported) return <NoTracking onError={onError} />;
  if (access === 'unknown') return <StateView kind="loading" title="Starting camera" />;
  if (access === 'denied') return <CameraDenied />;
  return <CameraScan onError={onError} />;
}

export default function Scan() {
  const [error, setError] = useState<string | null>(null);

  const showError = (message: string) => {
    void play('error');
    setError(message);
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar title="Scan" />
      <View style={styles.body}>
        <ScanBody onError={showError} />
      </View>
      {error ? (
        <View style={styles.error} accessibilityLiveRegion="assertive">
          <T variant="small" color={palette.amber}>
            {error}
          </T>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  gate: { padding: space.lg, gap: space.lg },
  samples: { gap: space.md },
  cameraWrap: { flex: 1, backgroundColor: palette.ink },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { position: 'absolute', alignItems: 'center' },
  tipBox: {
    position: 'absolute',
    top: space.lg,
    left: space.lg,
    right: space.lg,
    backgroundColor: colors.scrim,
    borderWidth: border.width,
    borderColor: colors.border,
    padding: space.md,
  },
  controls: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: space.md },
  error: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    borderWidth: border.width,
    borderColor: palette.amber,
    padding: space.md,
    backgroundColor: colors.panel,
  },
});
