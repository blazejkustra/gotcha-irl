import { ApiError, rateFrames } from '@/lib/api';
import { getDb } from '@/lib/db';
import { listItems } from '@/lib/items';
import { getJob, insertJob, updateJob, type JobState } from '@/lib/jobs';
import { updateSettings } from '@/lib/settings';
import { continueWithRating, resumeOpenJobs, retryJob } from '@/pipeline/processor';
import type { Rating } from '@shared/rating';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => require('../../jest/fakeSqlite').createFakeDatabase() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-file-system', () => ({ File: class {} }));

const mockDeleted: string[] = [];
jest.mock('@/lib/files', () => ({
  folder: () => ({}),
  storedFile: (path: string) => ({ uri: `file:///docs/${path}`, base64: async () => 'aGVsbG8=' }),
  relativePathOf: (file: { path: string }) => file.path,
  deleteQuietly: (path: string | null) => {
    if (path) mockDeleted.push(path);
  },
}));

jest.mock('@/lib/keyframes', () => ({
  extractKeyFrames: async (_uri: string, base: string) => [0, 1, 2, 3].map((index) => `frames/${base}-${index}.jpg`),
}));

jest.mock('@/lib/api', () => require('../../jest/mockApi').mockApi);

const mockProvider = {
  id: 'mock',
  name: 'Test',
  submit: jest.fn(async () => 'remote-1'),
  status: jest.fn(async () => 'done'),
  download: jest.fn(async (_remote: string, name: string) => ({ path: `splats/${name}.ply` })),
  pollIntervalMs: async () => 10,
};

jest.mock('@/splat', () => ({ defaultProviderId: () => 'mock', providerFor: () => mockProvider }));

const rating: Rating = {
  name: 'Ceramic Vase',
  category: 'Decor',
  rarity: 'Uncommon',
  rarityScore: 60,
  reasoning: 'A glazed vase with a hand-painted pattern.',
  flavorText: 'Holds flowers, secrets and the occasional lost key.',
  stats: { age: 40, craft: 66, condition: 80, uniqueness: 58 },
};

const rateMock = rateFrames as jest.MockedFunction<typeof rateFrames>;

async function waitForState(id: string, state: JobState, timeoutMs = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const job = await getJob(id);
    if (job?.state === state) return job;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Job ${id} never reached ${state}; it is ${(await getJob(id))?.state}`);
}

async function jobMidBuild(id: string) {
  await insertJob({ id, provider: 'mock', source: 'import', videoPath: `videos/${id}.mp4` });
  await updateJob(id, { state: 'processing', remoteId: 'remote-1', framePaths: [0, 1, 2, 3].map((i) => `frames/${id}-${i}.jpg`) });
}

beforeEach(async () => {
  const db = await getDb();
  await db.execAsync('DELETE FROM items; DELETE FROM jobs; DELETE FROM kv;');
  await updateSettings({ aiConsent: 'unset' });
  mockDeleted.length = 0;
  jest.clearAllMocks();
  mockProvider.status.mockResolvedValue('done');
});

describe('resume after relaunch', () => {
  it('continues a job that was building and stops for consent', async () => {
    await jobMidBuild('a');
    await resumeOpenJobs();
    const job = await waitForState('a', 'awaiting_consent');
    expect(job.splatPath).toBe('splats/a.ply');
    expect(mockDeleted).toContain('videos/a.mp4');
    expect(rateMock).not.toHaveBeenCalled();
    expect(mockProvider.submit).not.toHaveBeenCalled();
  });

  it('runs every step from a fresh scan when consent is granted', async () => {
    await updateSettings({ aiConsent: 'granted' });
    rateMock.mockResolvedValue({ status: 'rated', rating });
    await insertJob({ id: 'b', provider: 'mock', source: 'import', videoPath: 'videos/b.mp4' });
    await resumeOpenJobs();
    const job = await waitForState('b', 'done');
    const [item] = await listItems();
    expect(item).toMatchObject({ id: job.itemId, name: 'Ceramic Vase', ratingStatus: 'rated', thumbPath: 'frames/b-0.jpg' });
    expect(rateMock.mock.calls[0]![0].frames).toHaveLength(4);
  });

  it('rates after the user agrees', async () => {
    rateMock.mockResolvedValue({ status: 'fallback', rating: { ...rating, name: 'Unidentified', category: 'Unknown', rarity: 'Common', rarityScore: 10 } });
    await jobMidBuild('c');
    await resumeOpenJobs();
    await waitForState('c', 'awaiting_consent');
    await continueWithRating('c');
    await waitForState('c', 'done');
    expect((await listItems())[0]?.ratingStatus).toBe('fallback');
  });
});

describe('failures', () => {
  it('discards a scan of a person without saving it', async () => {
    await updateSettings({ aiConsent: 'granted' });
    rateMock.mockResolvedValue({ status: 'person' });
    await jobMidBuild('d');
    await resumeOpenJobs();
    await waitForState('d', 'rejected_person');
    expect(await listItems()).toEqual([]);
    expect(mockDeleted).toEqual(expect.arrayContaining(['splats/d.ply', 'frames/d-0.jpg', 'frames/d-3.jpg']));
  });

  it('backs off on a retryable error and resumes when woken', async () => {
    const offline = new ApiError('offline', 'You are offline.');
    mockProvider.status.mockRejectedValueOnce(offline);
    await jobMidBuild('e');
    await resumeOpenJobs();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const waiting = await getJob('e');
    expect(waiting).toMatchObject({ state: 'processing', attempts: 1, error: 'You are offline.' });
    expect(waiting!.nextAttemptAt).toBeGreaterThan(Date.now());
    await resumeOpenJobs();
    const job = await waitForState('e', 'awaiting_consent');
    expect(job).toMatchObject({ attempts: 0, error: null });
  });

  it('fails without retry when the server rejects the request', async () => {
    mockProvider.status.mockRejectedValueOnce(new ApiError('rejected', 'Bad request.'));
    await jobMidBuild('f');
    await resumeOpenJobs();
    const failed = await waitForState('f', 'failed');
    expect(failed.error).toBe('Bad request.');
    await retryJob('f');
    await waitForState('f', 'awaiting_consent');
  });
});
