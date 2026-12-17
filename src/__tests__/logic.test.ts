import { backoffDelay } from '@/pipeline/backoff';
import { overallProgress } from '@/pipeline/jobProgress';
import { stateToResume } from '@/pipeline/resumeState';
import { advanceCoverage, coveredFraction, emptyCoverage, segmentFor, tipFor, yawRateAroundGravity } from '@/scan/coverage';
import { parseInline, parseMarkdown } from '@/legal/markdown';

describe('backoff', () => {
  it('doubles from 4 seconds and caps at 5 minutes', () => {
    expect(backoffDelay(1)).toBe(4000);
    expect(backoffDelay(2)).toBe(8000);
    expect(backoffDelay(20)).toBe(300000);
  });

  it('honors Retry-After', () => {
    expect(backoffDelay(1, 30)).toBe(30000);
  });
});

describe('stateToResume', () => {
  const frames = ['a', 'b', 'c'];
  it('picks the first unfinished step', () => {
    expect(stateToResume({ framePaths: [], remoteId: null, splatPath: null }, true)).toBe('framing');
    expect(stateToResume({ framePaths: frames, remoteId: null, splatPath: null }, true)).toBe('uploading');
    expect(stateToResume({ framePaths: frames, remoteId: 'r', splatPath: null }, true)).toBe('processing');
    expect(stateToResume({ framePaths: frames, remoteId: 'r', splatPath: 's' }, true)).toBe('rating');
    expect(stateToResume({ framePaths: frames, remoteId: 'r', splatPath: 's' }, false)).toBe('awaiting_consent');
  });
});

describe('overallProgress', () => {
  it('grows through the steps and never reaches 100% before done', () => {
    const now = Date.now();
    const framing = overallProgress({ state: 'framing', progress: 0, updatedAt: now }, now);
    const uploading = overallProgress({ state: 'uploading', progress: 0.5, updatedAt: now }, now);
    const building = overallProgress({ state: 'processing', progress: 1, updatedAt: now - 10 * 60_000 }, now);
    expect(framing).toBeLessThan(uploading);
    expect(uploading).toBeLessThan(building);
    expect(building).toBeLessThan(1);
    expect(overallProgress({ state: 'done', progress: 1, updatedAt: now }, now)).toBe(1);
  });
});

describe('scan coverage', () => {
  const upright = { x: 0, y: -9.81, z: 0 };

  it('measures yaw around gravity for an upright phone', () => {
    expect(yawRateAroundGravity({ alpha: 0, beta: 20, gamma: 0 }, upright)).toBeCloseTo(-20);
    expect(yawRateAroundGravity({ alpha: 30, beta: 0, gamma: 0 }, upright)).toBeCloseTo(0);
  });

  it('fills the ring over a full slow circle', () => {
    let coverage = emptyCoverage();
    for (let step = 0; step < 400; step++) {
      coverage = advanceCoverage(coverage, { alpha: 0, beta: 15, gamma: 0 }, upright, 0.1);
    }
    expect(coveredFraction(coverage)).toBe(1);
    expect(tipFor(coverage, false)).toBe('complete');
  });

  it('warns when turning too fast or in the dark', () => {
    const fast = advanceCoverage(emptyCoverage(), { alpha: 0, beta: 90, gamma: 0 }, upright, 0.1);
    expect(tipFor(fast, false)).toBe('too_fast');
    const slow = advanceCoverage(emptyCoverage(), { alpha: 0, beta: 10, gamma: 0 }, upright, 0.1);
    expect(tipFor(slow, true)).toBe('too_dark');
    expect(tipFor(slow, false)).toBe('keep_going');
  });

  it('wraps negative headings', () => {
    expect(segmentFor(-5)).toBe(35);
    expect(segmentFor(365)).toBe(0);
  });
});

describe('legal markdown', () => {
  it('parses headings, paragraphs and bullets', () => {
    const blocks = parseMarkdown('# Title\n\nFirst line\nsecond line\n\n## Part\n- one\n- two');
    expect(blocks).toEqual([
      { kind: 'h1', text: 'Title' },
      { kind: 'p', text: 'First line second line' },
      { kind: 'h2', text: 'Part' },
      { kind: 'li', text: 'one' },
      { kind: 'li', text: 'two' },
    ]);
  });

  it('splits bold and links', () => {
    expect(parseInline('**When:** see https://example.com now')).toEqual([
      { text: 'When:', bold: true, url: false },
      { text: ' see ', bold: false, url: false },
      { text: 'https://example.com', bold: false, url: true },
      { text: ' now', bold: false, url: false },
    ]);
  });
});
