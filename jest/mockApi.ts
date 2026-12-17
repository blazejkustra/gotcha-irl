export class MockApiError extends Error {
  readonly kind: string;

  constructor(kind: string, message: string) {
    super(message);
    this.kind = kind;
  }

  get retryable() {
    return this.kind !== 'rejected';
  }
}

export const mockApi = {
  ApiError: MockApiError,
  rateFrames: jest.fn(),
  isOnline: async () => true,
};
