export const mockCapture = {
  Capture: {
    isolate: jest.fn(async () => ({ center: [0, 0, 0], radius: 0.1, keptPoints: 500 })),
    addListener: () => ({ remove: () => undefined }),
  },
};
