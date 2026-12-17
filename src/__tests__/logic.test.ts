import { backoffDelay } from '@/pipeline/backoff';
import { overallProgress } from '@/pipeline/jobProgress';
import { stateToResume } from '@/pipeline/resumeState';
import { bundleUploads } from '@/pipeline/uploads';
import { advanceCoverage, coveredFraction, emptyCoverage, segmentFor, tipFor } from '@/scan/coverage';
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
  const fresh = { isolated: false, framePaths: [], trainer: 'mac' as const, splatPath: null };

  it('picks the first unfinished step', () => {
    expect(stateToResume(fresh, true)).toBe('isolating');
    expect(stateToResume({ ...fresh, isolated: true }, true)).toBe('framing');
    expect(stateToResume({ ...fresh, isolated: true, framePaths: frames }, true)).toBe('uploading');
    expect(stateToResume({ ...fresh, isolated: true, framePaths: frames, splatPath: 's' }, true)).toBe('rating');
    expect(stateToResume({ ...fresh, isolated: true, framePaths: frames, splatPath: 's' }, false)).toBe('awaiting_consent');
  });

  it('skips the upload when this iPhone trains', () => {
    expect(stateToResume({ ...fresh, isolated: true, framePaths: frames, trainer: 'phone' }, true)).toBe('training');
  });
});

describe('overallProgress', () => {
  it('grows through the steps and never reaches 100% before done', () => {
    const isolating = overallProgress({ state: 'isolating', progress: 0.5 });
    const uploading = overallProgress({ state: 'uploading', progress: 0.5 });
    const training = overallProgress({ state: 'training', progress: 1 });
    expect(isolating).toBeLessThan(uploading);
    expect(uploading).toBeLessThan(training);
    expect(training).toBeLessThan(1);
    expect(overallProgress({ state: 'done', progress: 1 })).toBe(1);
  });
});

describe('bundleUploads', () => {
  const transforms = JSON.stringify({ frames: [{ file_path: 'images/frame-001.jpg' }, { file_path: 'images/frame-002.jpg' }] });

  it('sends photos, existing masks and points, with transforms.json last', () => {
    const present = new Set(['masks/frame-001.png', 'points.ply']);
    expect(bundleUploads(transforms, (path) => present.has(path))).toEqual([
      'images/frame-001.jpg',
      'images/frame-002.jpg',
      'masks/frame-001.png',
      'points.ply',
      'transforms.json',
    ]);
  });
});

describe('scan coverage', () => {
  const steady = { tracking: 'normal' as const, turnSpeed: 10, moveSpeed: 0.1, dark: false };

  it('fills the ring as the camera walks around the object', () => {
    let coverage = emptyCoverage();
    for (let azimuth = 0; azimuth < 360; azimuth += 5) {
      coverage = advanceCoverage(coverage, { ...steady, azimuth });
    }
    expect(coveredFraction(coverage)).toBe(1);
    expect(tipFor(coverage, steady)).toBe('complete');
  });

  it('ignores poses while tracking is limited', () => {
    const coverage = advanceCoverage(emptyCoverage(), { ...steady, tracking: 'limited', trackingReason: 'excessiveMotion', azimuth: 90 });
    expect(coveredFraction(coverage)).toBe(0);
    expect(coverage.segment).toBe(-1);
  });

  it('gives tips from tracking, speed and light', () => {
    const coverage = advanceCoverage(emptyCoverage(), { ...steady, azimuth: 10 });
    expect(tipFor(coverage, null)).toBe('starting');
    expect(tipFor(coverage, { ...steady, tracking: 'limited', trackingReason: 'excessiveMotion' })).toBe('too_fast');
    expect(tipFor(coverage, { ...steady, turnSpeed: 80 })).toBe('too_fast');
    expect(tipFor(coverage, { ...steady, tracking: 'limited', trackingReason: 'insufficientFeatures' })).toBe('low_detail');
    expect(tipFor(coverage, { ...steady, dark: true })).toBe('too_dark');
    expect(tipFor(coverage, { ...steady, tracking: 'limited', trackingReason: 'relocalizing' })).toBe('lost');
    expect(tipFor(coverage, { ...steady, hot: true })).toBe('too_hot');
    expect(tipFor(coverage, { ...steady, hot: true, turnSpeed: 80 })).toBe('too_fast');
    expect(tipFor(coverage, steady)).toBe('keep_going');
  });

  it('wraps negative azimuths', () => {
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
