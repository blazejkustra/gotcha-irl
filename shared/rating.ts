import { z } from 'zod';

export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'] as const;
export type Rarity = (typeof RARITIES)[number];

const SCORE_FLOORS: Record<Rarity, number> = {
  Common: 0,
  Uncommon: 50,
  Rare: 75,
  Epic: 88,
  Legendary: 96,
  Mythic: 99,
};

export function tierForScore(score: number): Rarity {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  let tier: Rarity = 'Common';
  for (const rarity of RARITIES) {
    if (clamped >= SCORE_FLOORS[rarity]) tier = rarity;
  }
  return tier;
}

export function scoreRangeFor(rarity: Rarity): [number, number] {
  const index = RARITIES.indexOf(rarity);
  const next = RARITIES[index + 1];
  return [SCORE_FLOORS[rarity], next ? SCORE_FLOORS[next] - 1 : 100];
}

const stat = z.number().int().min(0).max(100);

export const StatsSchema = z
  .object({
    age: stat,
    craft: stat,
    condition: stat,
    uniqueness: stat,
  })
  .strict();

export const RatingSchema = z
  .object({
    name: z.string().trim().min(1).max(48),
    category: z.string().trim().min(1).max(32),
    rarity: z.enum(RARITIES),
    rarityScore: z.number().int().min(0).max(100),
    reasoning: z.string().trim().min(1).max(240),
    flavorText: z.string().trim().min(1).max(140),
    stats: StatsSchema,
  })
  .strict();

export type Rating = z.infer<typeof RatingSchema>;

export const ModelOutputSchema = z.discriminatedUnion('subject', [
  z.object({ subject: z.literal('object'), rating: RatingSchema }).strict(),
  z.object({ subject: z.literal('person') }).strict(),
  z.object({ subject: z.literal('unclear') }).strict(),
]);

export type ModelOutput = z.infer<typeof ModelOutputSchema>;

export const FALLBACK_RATING: Rating = {
  name: 'Unidentified',
  category: 'Unknown',
  rarity: 'Common',
  rarityScore: 10,
  reasoning: 'The scanner could not identify this object with confidence.',
  flavorText: 'A mystery from the field. Even the scanner shrugged.',
  stats: { age: 10, craft: 10, condition: 10, uniqueness: 10 },
};

export const RateResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('rated'), rating: RatingSchema }),
  z.object({ status: z.literal('fallback'), rating: RatingSchema }),
  z.object({ status: z.literal('person') }),
]);

export type RateResponse = z.infer<typeof RateResponseSchema>;

export const ErrorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

export const FrameSchema = z
  .object({
    mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    data: z.string().min(1),
  })
  .strict();

export const RateRequestSchema = z
  .object({
    frames: z.array(FrameSchema).min(3).max(4),
  })
  .strict();

export type RateRequest = z.infer<typeof RateRequestSchema>;

export const LIMITS = {
  maxBodyBytes: 3_000_000,
  maxFrameBase64Chars: 900_000,
  frameMaxEdgePx: 768,
} as const;

export function normalizeRating(rating: Rating): Rating {
  return { ...rating, rarity: tierForScore(rating.rarityScore) };
}

export function parseModelText(text: string): ModelOutput | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let json: unknown;
  try {
    json = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const parsed = ModelOutputSchema.safeParse(json);
  if (!parsed.success) return null;
  if (parsed.data.subject !== 'object') return parsed.data;
  return { subject: 'object', rating: normalizeRating(parsed.data.rating) };
}
