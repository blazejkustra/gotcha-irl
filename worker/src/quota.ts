import { DurableObject } from 'cloudflare:workers';

export interface QuotaOutcome {
  allowed: boolean;
  retryAfterSeconds: number;
}

export class SplatQuota extends DurableObject {
  async consume(limit: number, windowMs: number): Promise<QuotaOutcome> {
    const now = Date.now();
    const stored = (await this.ctx.storage.get<number[]>('uses')) ?? [];
    const recent = stored.filter((usedAt) => usedAt > now - windowMs);
    const oldest = recent[0];
    if (recent.length >= limit && oldest !== undefined) {
      return { allowed: false, retryAfterSeconds: Math.ceil((oldest + windowMs - now) / 1000) };
    }
    await this.ctx.storage.put('uses', [...recent, now]);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
