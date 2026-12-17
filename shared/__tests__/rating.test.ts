import {
  FALLBACK_RATING,
  RARITIES,
  RateRequestSchema,
  RatingSchema,
  normalizeRating,
  parseModelText,
  scoreRangeFor,
  tierForScore,
  type Rating,
} from '../rating';

const rating: Rating = {
  name: 'Brass Desk Lamp',
  category: 'Lighting',
  rarity: 'Rare',
  rarityScore: 80,
  reasoning: 'An older lamp with a weighted brass base and a cloth cord.',
  flavorText: 'It has lit a thousand late nights.',
  stats: { age: 70, craft: 64, condition: 55, uniqueness: 72 },
};

function modelText(value: unknown) {
  return `Here is the result:\n${JSON.stringify(value)}\nThanks`;
}

describe('rarity tiers', () => {
  it('maps score bands to tiers', () => {
    expect(tierForScore(0)).toBe('Common');
    expect(tierForScore(49)).toBe('Common');
    expect(tierForScore(50)).toBe('Uncommon');
    expect(tierForScore(75)).toBe('Rare');
    expect(tierForScore(88)).toBe('Epic');
    expect(tierForScore(96)).toBe('Legendary');
    expect(tierForScore(99)).toBe('Mythic');
    expect(tierForScore(100)).toBe('Mythic');
  });

  it('covers 0 to 100 with contiguous ranges', () => {
    let expectedStart = 0;
    for (const tier of RARITIES) {
      const [start, end] = scoreRangeFor(tier);
      expect(start).toBe(expectedStart);
      expectedStart = end + 1;
    }
    expect(expectedStart).toBe(101);
  });

  it('normalizes a mismatched tier to the score band', () => {
    expect(normalizeRating({ ...rating, rarity: 'Mythic', rarityScore: 20 }).rarity).toBe('Common');
  });
});

describe('parseModelText', () => {
  it('parses an object rating wrapped in prose', () => {
    const parsed = parseModelText(modelText({ subject: 'object', rating }));
    expect(parsed).toEqual({ subject: 'object', rating });
  });

  it('recognizes a person', () => {
    expect(parseModelText(modelText({ subject: 'person' }))).toEqual({ subject: 'person' });
  });

  it('rejects broken JSON', () => {
    expect(parseModelText('{"subject": "object", "rating": ')).toBeNull();
    expect(parseModelText('no json here')).toBeNull();
  });

  it('rejects ratings that break the schema', () => {
    const longFlavor = { ...rating, flavorText: 'x'.repeat(141) };
    const badStat = { ...rating, stats: { ...rating.stats, age: 140 } };
    const extraKey = { ...rating, price: 12 };
    expect(parseModelText(modelText({ subject: 'object', rating: longFlavor }))).toBeNull();
    expect(parseModelText(modelText({ subject: 'object', rating: badStat }))).toBeNull();
    expect(parseModelText(modelText({ subject: 'object', rating: extraKey }))).toBeNull();
  });

  it('fixes the tier from the score', () => {
    const parsed = parseModelText(modelText({ subject: 'object', rating: { ...rating, rarity: 'Common', rarityScore: 97 } }));
    expect(parsed?.subject === 'object' && parsed.rating.rarity).toBe('Legendary');
  });
});

describe('schemas', () => {
  it('keeps the fallback rating valid', () => {
    expect(RatingSchema.parse(FALLBACK_RATING)).toEqual(FALLBACK_RATING);
    expect(FALLBACK_RATING.rarity).toBe('Common');
    expect(FALLBACK_RATING.name).toBe('Unidentified');
  });

  it('accepts 3 or 4 frames only', () => {
    const frame = { mediaType: 'image/jpeg', data: 'aGVsbG8=' };
    expect(RateRequestSchema.safeParse({ frames: [frame, frame] }).success).toBe(false);
    expect(RateRequestSchema.safeParse({ frames: [frame, frame, frame] }).success).toBe(true);
    expect(RateRequestSchema.safeParse({ frames: [frame, frame, frame, frame, frame] }).success).toBe(false);
  });
});
