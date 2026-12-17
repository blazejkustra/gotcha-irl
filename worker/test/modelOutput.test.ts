import { describe, expect, it } from 'vitest';
import { FALLBACK_RATING } from '../../shared/rating';
import { readModelOutput, toRateResponse } from '../src/claude';
import { SAMPLE_RATING } from './helpers';

function output(text: string) {
  return readModelOutput({ content: [{ type: 'text', text, citations: null }] });
}

describe('model output parsing', () => {
  it('accepts a valid rating', () => {
    expect(output(JSON.stringify({ subject: 'object', rating: SAMPLE_RATING }))).toEqual({ subject: 'object', rating: SAMPLE_RATING });
  });

  it('normalizes rarity from the score', () => {
    const parsed = output(JSON.stringify({ subject: 'object', rating: { ...SAMPLE_RATING, rarity: 'Mythic', rarityScore: 12 } }));
    expect(parsed).toMatchObject({ rating: { rarity: 'Common', rarityScore: 12 } });
  });

  it('recognizes person and unclear subjects', () => {
    expect(output('{"subject":"person"}')).toEqual({ subject: 'person' });
    expect(output('{"subject":"unclear"}')).toEqual({ subject: 'unclear' });
  });

  it('rejects flavor text over 140 characters', () => {
    expect(output(JSON.stringify({ subject: 'object', rating: { ...SAMPLE_RATING, flavorText: 'x'.repeat(141) } }))).toBeNull();
  });

  it('rejects malformed JSON and out-of-range stats', () => {
    expect(output('not json')).toBeNull();
    const badStats = { ...SAMPLE_RATING, stats: { ...SAMPLE_RATING.stats, age: 140 } };
    expect(output(JSON.stringify({ subject: 'object', rating: badStats }))).toBeNull();
  });

  it('replaces em dashes in flavor text', () => {
    const parsed = output(JSON.stringify({ subject: 'object', rating: { ...SAMPLE_RATING, flavorText: 'Chrome \u2014 still sharp.' } }));
    expect(parsed).toMatchObject({ rating: { flavorText: 'Chrome, still sharp.' } });
  });

  it('maps outputs to API responses', () => {
    expect(toRateResponse({ subject: 'object', rating: SAMPLE_RATING })).toEqual({ status: 'rated', rating: SAMPLE_RATING });
    expect(toRateResponse({ subject: 'person' })).toEqual({ status: 'person' });
    expect(toRateResponse({ subject: 'unclear' })).toEqual({ status: 'fallback', rating: FALLBACK_RATING });
    expect(toRateResponse(null)).toEqual({ status: 'fallback', rating: FALLBACK_RATING });
  });
});
