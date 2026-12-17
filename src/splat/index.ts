import { kiriProvider } from './kiri';
import type { ProviderId, SplatProvider } from './provider';

export type { ProviderId, SplatProvider } from './provider';

function devProvider(): SplatProvider {
  const { mockProvider } = require('./mock') as typeof import('./mock');
  return mockProvider;
}

export function defaultProviderId(): ProviderId {
  if (__DEV__ && process.env.EXPO_PUBLIC_SPLAT_PROVIDER !== 'kiri') return 'mock';
  return 'kiri';
}

export function providerFor(id: ProviderId): SplatProvider {
  if (__DEV__ && id === 'mock') return devProvider();
  return kiriProvider;
}
