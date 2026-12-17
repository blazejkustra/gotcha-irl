const actual = jest.requireActual('../src/lib/macServer');

export const mockMacServer = {
  MacUnreachableError: actual.MacUnreachableError,
  MacTrainingError: actual.MacTrainingError,
  LocalNetworkDeniedError: actual.LocalNetworkDeniedError,
  findServer: jest.fn(async () => 'http://mac.local:8790'),
  remoteJob: jest.fn(),
  uploadFile: jest.fn(async () => undefined),
  startTraining: jest.fn(async () => ({ state: 'queued', step: 0, files: [] })),
  downloadResult: jest.fn(async () => undefined),
  forgetRemoteJob: jest.fn(async () => undefined),
};
