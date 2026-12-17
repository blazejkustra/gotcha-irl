import type { SplatQuota } from './quota';

export interface Env {
  ANTHROPIC_API_KEY?: string;
  KIRI_API_KEY?: string;
  RATE_INSTALL_LIMITER: RateLimit;
  RATE_IP_LIMITER: RateLimit;
  SPLAT_INSTALL_LIMITER: RateLimit;
  SPLAT_IP_LIMITER: RateLimit;
  SPLAT_QUOTA: DurableObjectNamespace<SplatQuota>;
}

export interface Deps {
  fetch: typeof fetch;
}
