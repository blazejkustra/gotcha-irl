export interface Env {
  ANTHROPIC_API_KEY?: string;
  RATE_INSTALL_LIMITER: RateLimit;
  RATE_IP_LIMITER: RateLimit;
}

export interface Deps {
  fetch: typeof fetch;
}
