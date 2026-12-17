const BASE_MS = 4_000;
const MAX_MS = 5 * 60_000;

export function backoffDelay(attempts: number, retryAfterSeconds?: number): number {
  if (retryAfterSeconds && retryAfterSeconds > 0) return retryAfterSeconds * 1000;
  return Math.min(MAX_MS, BASE_MS * 2 ** Math.max(0, attempts - 1));
}
