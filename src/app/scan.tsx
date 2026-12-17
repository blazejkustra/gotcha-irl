import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { noticeHaptic } from '@/feedback/haptics';
import { play } from '@/feedback/sfx';
import { startScan } from '@/pipeline/processor';
import { coveredFraction, isDarkExposure, segmentFor, tipFor, TIP_TEXT } from '@/scan/coverage';
import { useOrbitCoverage } from '@/scan/useOrbitCoverage';
import { border, colors, palette, space } from '@/theme/tokens';
import { PixelButton } from '@/ui/PixelButton';
import { ScanRing } from '@/ui/ScanRing';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { T } from '@/ui/T';
import { TopBar } from '@/ui/TopBar';

const MAX_SECONDS = 40;
const MIN_SECONDS = 15;
const IMPORT_MIN_SECONDS = 8;
const IMPORT_MAX_SECONDS = 90;
const LIGHT_CHECK_MS = 3000;

type Recorder = 'idle' | 'recording' | 'saving';

function UploadNote() {
  return (
    <T variant="small" color={colors.textMuted}>
      To build the 3D model, the video is uploaded through our server to KIRI Engine. People are never rated or kept.
    </T>
  );
}

function useCameraAvailable() {
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    CameraView.isAvailableAsync().then(setAvailable, () => setAvailable(false));
  }, []);
  return available;
}

function useLightCheck(camera: React.RefObject<CameraView | null>, enabled: boolean) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let supported = true;
    const check = async () => {
      if (!supported || !camera.current) return;
      try {
        const picture = await camera.current.takePictureAsync({ quality: 0.05, exif: true, shutterSound: false, skipProcessing: true });
        const exif = picture.exif as { BrightnessValue?: number } | undefined;
        setDark(isDarkExposure(exif?.BrightnessValue));
        new File(picture.uri).delete();
      } catch {
        supported = false;
      }
    };
    const timer = setInterval(() => void check(), LIGHT_CHECK_MS);
    return () => clearInterval(timer);
  }, [camera, enabled]);
  return dark;
}

async function pickOrbitVideo(): Promise<string | 'too_short' | 'too_long' | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsEditing: false,
    quality: 1,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  const seconds = (asset.duration ?? 0) / 1000;
  if (seconds > 0 && seconds < IMPORT_MIN_SECONDS) return 'too_short';
  if (seconds > IMPORT_MAX_SECONDS) return 'too_long';
  return asset.uri;
}

function ImportButton({ onError }: { readonly onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const importVideo = async () => {
    setBusy(true);
    try {
      const picked = await pickOrbitVideo();
      if (picked === 'too_short') onError(`That video is under ${IMPORT_MIN_SECONDS} seconds. Pick a slow 20 to 40 second orbit.`);
      else if (picked === 'too_long') onError(`That video is over ${IMPORT_MAX_SECONDS} seconds. Trim it to one slow circle.`);
      else if (picked) {
        const jobId = await startScan(picked, 'import');
        router.replace({ pathname: '/processing/[id]', params: { id: jobId } });
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : 'The video could not be imported.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <PixelButton
      label={busy ? 'Importing…' : 'Import an orbit video'}
      kind="secondary"
      disabled={busy}
      onPress={() => void importVideo()}
      accessibilityHint="Pick a video of a slow circle around an object from your photo library"
      testID="scan-import"
    />
  );
}

function PermissionGate({ canAskAgain, onAllow, onError }: { readonly canAskAgain: boolean; readonly onAllow: () => void; readonly onError: (message: string) => void }) {
  return (
    <View style={styles.gate}>
      <T variant="title">Camera time</T>
      <T variant="body">
        Gotcha IRL films a short video while you walk a slow circle around an object. That video becomes your 3D
        collectible. Sound is never recorded.
      </T>
      <UploadNote />
      {canAskAgain ? (
        <PixelButton label="Allow camera" onPress={onAllow} testID="scan-allow-camera" />
      ) : (
        <>
          <T variant="small" color={palette.amber}>
            Camera access is off for Gotcha IRL. Turn it on in the Settings app to film scans.
          </T>
          <PixelButton label="Open Settings" onPress={() => void Linking.openSettings()} />
        </>
      )}
      <ImportButton onError={onError} />
    </View>
  );
}

function NoCamera({ onError }: { readonly onError: (message: string) => void }) {
  return (
    <View style={styles.gate}>
      <T variant="title">No camera here</T>
      <T variant="body">
        This device has no camera to film with. You can still import an orbit video: a 20 to 40 second clip of one slow
        circle around an object.
      </T>
      <UploadNote />
      <ImportButton onError={onError} />
    </View>
  );
}

function formatSeconds(seconds: number) {
  return `0:${String(Math.floor(seconds)).padStart(2, '0')}`;
}

function CameraScan({ onError }: { readonly onError: (message: string) => void }) {
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [recorder, setRecorder] = useState<Recorder>('idle');
  const [seconds, setSeconds] = useState(0);
  const coverage = useOrbitCoverage(recorder === 'recording');
  const dark = useLightCheck(camera, ready && recorder === 'idle');
  const tip = tipFor(coverage, dark);
  const fraction = coveredFraction(coverage);
  const lastTip = useRef(tip);

  useEffect(() => {
    if (recorder !== 'recording' || tip === lastTip.current) return;
    lastTip.current = tip;
    if (tip === 'too_fast' || tip === 'shaky') void noticeHaptic('warning');
    if (tip === 'complete') void play('scanComplete');
  }, [tip, recorder]);

  const record = async () => {
    if (!camera.current) return;
    setRecorder('recording');
    setSeconds(0);
    void play('shutter');
    try {
      const video = await camera.current.recordAsync({ maxDuration: MAX_SECONDS });
      setRecorder('saving');
      if (!video?.uri) throw new Error('The camera did not save a video.');
      const jobId = await startScan(video.uri, 'camera');
      router.replace({ pathname: '/processing/[id]', params: { id: jobId } });
    } catch (error) {
      setRecorder('idle');
      onError(error instanceof Error ? error.message : 'Recording failed.');
    }
  };

  const stop = () => {
    void play('scanComplete');
    camera.current?.stopRecording();
  };

  return (
    <View style={styles.cameraWrap}>
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        mode="video"
        mute
        videoQuality="1080p"
        facing="back"
        onCameraReady={() => setReady(true)}
        onRecordingProgress={(event) => setSeconds(event.duration)}
        accessibilityLabel="Camera preview"
      />
      <View style={styles.overlay} pointerEvents="none">
        <ScanRing size={260} covered={coverage.covered} activeIndex={recorder === 'recording' ? segmentFor(coverage.heading) : -1} />
        <View style={styles.ringCenter}>
          <T variant="title" color={palette.mint}>
            {Math.round(fraction * 100)}%
          </T>
          <T variant="small">{recorder === 'recording' ? formatSeconds(seconds) : 'ready'}</T>
        </View>
      </View>
      <View style={styles.tipBox} accessibilityLiveRegion="polite">
        <T variant="bodyStrong" color={tip === 'keep_going' || tip === 'complete' ? palette.bone : palette.amber} align="center">
          {recorder === 'idle' ? (dark ? TIP_TEXT.too_dark : 'Frame the object, then walk one slow circle') : TIP_TEXT[tip]}
        </T>
      </View>
      <View style={styles.controls}>
        {recorder === 'idle' ? (
          <PixelButton label="Start recording" disabled={!ready} onPress={() => void record()} sound={null} testID="scan-record" />
        ) : (
          <PixelButton
            label={recorder === 'saving' ? 'Saving…' : seconds < MIN_SECONDS ? `Keep going (${MIN_SECONDS - Math.floor(seconds)} s)` : 'Done'}
            disabled={recorder === 'saving' || seconds < MIN_SECONDS}
            onPress={stop}
            sound={null}
            testID="scan-stop"
          />
        )}
        {recorder === 'idle' ? <ImportButton onError={onError} /> : null}
      </View>
    </View>
  );
}

export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const available = useCameraAvailable();
  const [error, setError] = useState<string | null>(null);

  const showError = (message: string) => {
    void play('error');
    setError(message);
  };

  const renderBody = () => {
    if (available === null || !permission) return <StateView kind="loading" title="Starting camera" />;
    if (!available) return <NoCamera onError={showError} />;
    if (!permission.granted) {
      return <PermissionGate canAskAgain={permission.canAskAgain} onAllow={() => void requestPermission()} onError={showError} />;
    }
    return <CameraScan onError={showError} />;
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar title="Scan" />
      <View style={styles.body}>{renderBody()}</View>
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
