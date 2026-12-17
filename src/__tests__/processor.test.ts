import { rateFrames } from '@/lib/api';
import { getDb } from '@/lib/db';
import { listItems } from '@/lib/items';
import { getJob, insertJob, updateJob, type JobState } from '@/lib/jobs';
import {
  downloadResult,
  findServer,
  LocalNetworkDeniedError,
  MacTrainingError,
  MacUnreachableError,
  remoteJob,
  startTraining,
  uploadFile,
  type RemoteJob,
} from '@/lib/macServer';
import { loadSettings, updateSettings } from '@/lib/settings';
import { continueWithRating, resumeOpenJobs, retryJob } from '@/pipeline/processor';
import type { Rating } from '@shared/rating';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => require('../../jest/fakeSqlite').createFakeDatabase() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

const mockTransforms = JSON.stringify({ frames: [1, 2, 3].map((n) => ({ file_path: `images/frame-00${n}.jpg` })) });
const mockExisting = new Set(['transforms.json', 'points.ply', 'masks/frame-001.png', 'masks/frame-002.png', 'masks/frame-003.png']);
const mockDeleted: string[] = [];

jest.mock('@/lib/files', () => ({
  folder: () => ({}),
  storedFile: (path: string) => ({
    uri: `file:///docs/${path}`,
    exists: Array.from(mockExisting).some((name) => path.endsWith(name)),
    base64: async () => 'aGVsbG8=',
    text: async () => mockTransforms,
  }),
  storedDirectory: (path: string) => ({ uri: `file:///docs/${path}` }),
  relativePathOf: (file: { path: string }) => file.path,
  deleteQuietly: (path: string | null) => {
    if (path) mockDeleted.push(path);
  },
  deleteFolderQuietly: (path: string | null) => {
    if (path) mockDeleted.push(path);
  },
}));

jest.mock('@modules/capture', () => require('../../jest/mockCapture').mockCapture);

jest.mock('@/lib/keyframes', () => ({
  extractKeyFrames: async (_dir: string, base: string) => [0, 1, 2, 3].map((index) => `frames/${base}-${index}.jpg`),
}));

jest.mock('@/lib/api', () => require('../../jest/mockApi').mockApi);

jest.mock('@/lib/macServer', () => require('../../jest/mockMacServer').mockMacServer);

const rating: Rating = {
  name: 'Ceramic Vase',
  category: 'Decor',
  rarity: 'Uncommon',
  rarityScore: 60,
  reasoning: 'A glazed vase with a hand-painted pattern.',
  flavorText: 'Holds flowers, secrets and the occasional lost key.',
  stats: { age: 40, craft: 66, condition: 80, uniqueness: 58 },
};

const ALL_FILES = [
  'images/frame-001.jpg',
  'images/frame-002.jpg',
  'images/frame-003.jpg',
  'masks/frame-001.png',
  'masks/frame-002.png',
  'masks/frame-003.png',
  'points.ply',
  'transforms.json',
];

const rateMock = rateFrames as jest.MockedFunction<typeof rateFrames>;
const remoteMock = remoteJob as jest.MockedFunction<typeof remoteJob>;
const uploadMock = uploadFile as jest.MockedFunction<typeof uploadFile>;

const remote = (state: RemoteJob['state'], files: readonly string[] = ALL_FILES, step = 0): RemoteJob => ({
  state,
  step,
  totalSteps: 5000,
  files,
});

function serverWithFiles(files: readonly string[]) {
  remoteMock.mockImplementation(async () => (files.length === ALL_FILES.length ? remote('done') : remote('receiving', files)));
}

async function waitForState(id: string, state: JobState, timeoutMs = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const job = await getJob(id);
    if (job?.state === state) return job;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Job ${id} never reached ${state}; it is ${(await getJob(id))?.state}`);
}

async function newScan(id: string) {
  await insertJob({ id, source: 'capture', scanDir: `scans/${id}`, imageCount: 3, trainer: 'mac' });
}

async function scanAt(id: string, state: JobState) {
  await newScan(id);
  await updateJob(id, { state, isolated: true, framePaths: [0, 1, 2, 3].map((i) => `frames/${id}-${i}.jpg`) });
}

beforeEach(async () => {
  const db = await getDb();
  await db.execAsync('DELETE FROM items; DELETE FROM jobs; DELETE FROM kv;');
  await updateSettings({ aiConsent: 'unset', trainer: 'mac', serverUrl: null });
  mockDeleted.length = 0;
  jest.clearAllMocks();
  remoteMock.mockResolvedValue(remote('done'));
});

describe('a new scan', () => {
  it('isolates, uploads, trains on the Mac, rates and saves', async () => {
    await updateSettings({ aiConsent: 'granted' });
    rateMock.mockResolvedValue({ status: 'rated', rating });
    let uploaded: string[] = [];
    remoteMock.mockImplementation(async () => (uploaded.length < ALL_FILES.length ? remote('receiving', uploaded) : remote('done')));
    uploadMock.mockImplementation(async (_server, _id, path) => {
      uploaded = [...uploaded, path];
    });
    await newScan('a');
    await resumeOpenJobs();
    const job = await waitForState('a', 'done');
    expect(uploadMock.mock.calls.map((call) => call[2])).toEqual(ALL_FILES);
    expect(startTraining).toHaveBeenCalledWith('http://mac.local:8790', 'a');
    expect(job).toMatchObject({ isolated: true, splatPath: 'splats/a.spz', serverUrl: 'http://mac.local:8790' });
    expect(mockDeleted).toContain('scans/a');
    const [item] = await listItems();
    expect(item).toMatchObject({ id: job.itemId, name: 'Ceramic Vase', splatPath: 'splats/a.spz', thumbPath: 'frames/a-0.jpg' });
    expect((await loadSettings()).serverUrl).toBe('http://mac.local:8790');
  });

  it('stops for consent before anything is sent to the rater', async () => {
    await newScan('b');
    await resumeOpenJobs();
    await waitForState('b', 'awaiting_consent');
    expect(rateMock).not.toHaveBeenCalled();
    rateMock.mockResolvedValue({ status: 'fallback', rating: { ...rating, name: 'Unidentified', rarity: 'Common', rarityScore: 10 } });
    await continueWithRating('b');
    await waitForState('b', 'done');
    expect((await listItems())[0]?.ratingStatus).toBe('fallback');
  });
});

describe('resume after relaunch', () => {
  it('uploads only the files the Mac does not have yet', async () => {
    serverWithFiles(ALL_FILES.slice(0, 5));
    uploadMock.mockImplementation(async () => serverWithFiles(ALL_FILES));
    await scanAt('c', 'uploading');
    await resumeOpenJobs();
    await waitForState('c', 'awaiting_consent');
    expect(uploadMock.mock.calls.map((call) => call[2])).toEqual(['masks/frame-003.png', 'points.ply', 'transforms.json']);
  });

  it('keeps polling a model that was training and downloads it', async () => {
    remoteMock.mockResolvedValueOnce(remote('training', ALL_FILES, 2500)).mockResolvedValue(remote('done'));
    await scanAt('d', 'training');
    await resumeOpenJobs();
    await waitForState('d', 'awaiting_consent', 6000);
    expect(uploadMock).not.toHaveBeenCalled();
    expect(downloadResult).toHaveBeenCalledTimes(1);
  }, 10_000);

  it('uploads again when the Mac lost the scan', async () => {
    serverWithFiles([]);
    uploadMock.mockImplementation(async (_server, _id, path) => {
      if (path === 'transforms.json') serverWithFiles(ALL_FILES);
    });
    await scanAt('e', 'training');
    await resumeOpenJobs();
    await waitForState('e', 'awaiting_consent');
    expect(uploadMock).toHaveBeenCalledTimes(ALL_FILES.length);
  });
});

describe('failures', () => {
  it('waits for the Mac when it is unreachable and resumes when woken', async () => {
    remoteMock.mockRejectedValueOnce(new MacUnreachableError());
    await scanAt('f', 'training');
    await resumeOpenJobs();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const waiting = await getJob('f');
    expect(waiting).toMatchObject({ state: 'training', attempts: 1 });
    expect(waiting!.error).toContain("Can't reach your Mac");
    expect(waiting!.nextAttemptAt).toBeGreaterThan(Date.now());
    await resumeOpenJobs();
    const job = await waitForState('f', 'awaiting_consent');
    expect(job).toMatchObject({ attempts: 0, error: null });
  });

  it('keeps waiting with the Local Network message when iOS blocks the search', async () => {
    jest.mocked(findServer).mockRejectedValueOnce(new LocalNetworkDeniedError());
    await scanAt('n', 'training');
    await resumeOpenJobs();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const waiting = await getJob('n');
    expect(waiting).toMatchObject({ state: 'training', attempts: 1, error: new LocalNetworkDeniedError().message });
    await resumeOpenJobs();
    await waitForState('n', 'awaiting_consent');
  });

  it('fails when training fails and retries from the upload', async () => {
    remoteMock.mockResolvedValueOnce({ ...remote('failed'), error: 'Out of memory.' });
    await scanAt('g', 'training');
    await resumeOpenJobs();
    const failed = await waitForState('g', 'failed');
    expect(failed.error).toBe(new MacTrainingError('Out of memory.').message);
    await retryJob('g');
    await waitForState('g', 'awaiting_consent');
    expect(startTraining).toHaveBeenCalledTimes(1);
  });

  it('discards a scan of a person without saving it', async () => {
    await updateSettings({ aiConsent: 'granted' });
    rateMock.mockResolvedValue({ status: 'person' });
    await scanAt('h', 'training');
    await resumeOpenJobs();
    await waitForState('h', 'rejected_person');
    expect(await listItems()).toEqual([]);
    expect(mockDeleted).toEqual(expect.arrayContaining(['splats/h.spz', 'frames/h-0.jpg', 'frames/h-3.jpg']));
  });
});
