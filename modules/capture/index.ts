import { NativeModule, requireNativeModule, requireNativeView } from 'expo';
import type { ViewProps } from 'react-native';

export type Tracking = 'normal' | 'limited' | 'notAvailable';

export type TrackingReason = 'excessiveMotion' | 'insufficientFeatures' | 'initializing' | 'relocalizing';

export interface CaptureUpdate {
  readonly tracking: Tracking;
  readonly trackingReason?: TrackingReason;
  readonly keyframes: number;
  readonly azimuth?: number;
  readonly turnSpeed: number;
  readonly moveSpeed: number;
  readonly sharpness: number;
  readonly dark: boolean;
  readonly hot: boolean;
}

export interface CaptureResult {
  readonly keyframes: number;
  readonly points: number;
}

export interface Orbit {
  readonly center: readonly number[];
  readonly radius: number;
  readonly keptPoints: number;
}

export interface PackedImages {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  readonly count: number;
}

export interface FoundServer {
  readonly name: string;
  readonly url: string;
}

export interface ServerSearch {
  readonly servers: readonly FoundServer[];
  readonly localNetworkDenied: boolean;
}

type Events = {
  onCaptureUpdate(event: CaptureUpdate): void;
  onIsolationProgress(event: { fraction: number }): void;
};

declare class GotchaCaptureModule extends NativeModule<Events> {
  isSupported(): boolean;
  requestCameraAccess(): Promise<boolean>;
  start(bundleUri: string): Promise<void>;
  finish(): Promise<CaptureResult>;
  cancel(): Promise<void>;
  isolate(bundleUri: string): Promise<Orbit>;
  packTrainingImages(bundleUri: string, width: number): Promise<PackedImages>;
  findServers(timeoutMs: number): Promise<ServerSearch>;
}

export const Capture = requireNativeModule<GotchaCaptureModule>('GotchaCapture');

export const CapturePreview = requireNativeView<ViewProps>('GotchaCapture');
