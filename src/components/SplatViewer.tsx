import { useScene } from '@typegpu/kit/native/react';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import { Canvas } from 'react-native-webgpu';
import type { UpAxis } from '@/render/fit';
import { orbitBy, panBy, resetView, setCrt, setSpin, splatViewer, zoomBy } from '@/render/hosts';
import { readSplatBytes } from '@/render/loadSplat';

interface Props {
  readonly uri: string;
  readonly upAxis?: UpAxis;
  readonly crt?: boolean;
  readonly spin?: boolean;
  readonly interactive?: boolean;
  readonly style?: ViewStyle;
  readonly accessibilityLabel?: string;
  readonly onReady?: () => void;
  readonly onError?: (error: Error) => void;
}

interface SceneProps extends Omit<Props, 'uri'> {
  readonly bytes: Uint8Array;
}

function useSplatBytes(uri: string, onError?: (error: Error) => void) {
  const [loaded, setLoaded] = useState<{ uri: string; bytes: Uint8Array }>();
  useEffect(() => {
    let cancelled = false;
    readSplatBytes(uri)
      .then((bytes) => {
        if (!cancelled) setLoaded({ uri, bytes });
      })
      .catch((error: unknown) => {
        if (!cancelled) onError?.(error instanceof Error ? error : new Error(String(error)));
      });
    return () => {
      cancelled = true;
    };
  }, [uri, onError]);
  return loaded?.uri === uri ? loaded.bytes : undefined;
}

function SplatCanvas({ bytes, upAxis = '+Y', crt = true, spin = true, interactive = true, onReady, onError }: SceneProps) {
  const [height, setHeight] = useState(1);
  const { canvas, scene, error } = useScene(splatViewer, { bytes, upAxis, crt, spin });
  const send = scene?.send;

  useEffect(() => {
    if (scene) onReady?.();
  }, [scene, onReady]);

  useEffect(() => {
    if (error) onError?.(error);
  }, [error, onError]);

  useEffect(() => {
    send?.(setCrt, crt);
  }, [send, crt]);

  useEffect(() => {
    send?.(setSpin, spin);
  }, [send, spin]);

  const orbit = usePanGesture({
    maxPointers: 1,
    enabled: interactive,
    onUpdate: (event) => {
      'worklet';
      send?.(orbitBy, event.changeX, event.changeY);
    },
  });
  const pan = usePanGesture({
    minPointers: 2,
    enabled: interactive,
    onUpdate: (event) => {
      'worklet';
      send?.(panBy, event.changeX, event.changeY, height);
    },
  });
  const pinch = usePinchGesture({
    enabled: interactive,
    onUpdate: (event) => {
      'worklet';
      send?.(zoomBy, event.scaleChange);
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    enabled: interactive,
    onActivate: () => {
      'worklet';
      send?.(resetView);
    },
  });
  const gestures = useSimultaneousGestures(orbit, pan, pinch, doubleTap);

  return (
    <GestureDetector gesture={gestures}>
      <View style={styles.fill} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
        <Canvas {...canvas} style={styles.fill} />
      </View>
    </GestureDetector>
  );
}

export function SplatViewer({ uri, style, accessibilityLabel, ...rest }: Props) {
  const bytes = useSplatBytes(uri, rest.onError);
  return (
    <View
      style={[styles.fill, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={rest.interactive === false ? undefined : 'Drag to orbit, pinch to zoom, two fingers to pan, double tap to reset.'}
    >
      {bytes ? <SplatCanvas bytes={bytes} {...rest} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
