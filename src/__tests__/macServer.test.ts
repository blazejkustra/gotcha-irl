import { Capture } from '@modules/capture';
import { findServer, LocalNetworkDeniedError } from '@/lib/macServer';

jest.mock('@modules/capture', () => ({ Capture: { findServers: jest.fn() } }));

const MAC = 'http://mini.local:8790';
const findServers = jest.mocked(Capture.findServers);

function serveHealth(urls: readonly string[]) {
  globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
    if (!urls.some((url) => String(input) === `${url}/health`)) throw new TypeError('Network request failed');
    return new Response(JSON.stringify({ app: 'gotcha-irl' }), { status: 200 });
  }) as typeof fetch;
}

describe('findServer', () => {
  beforeEach(() => findServers.mockReset());

  it('uses the saved address without searching', async () => {
    serveHealth([MAC]);
    await expect(findServer(MAC)).resolves.toBe(MAC);
    expect(findServers).not.toHaveBeenCalled();
  });

  it('falls back to Bonjour when the saved address is gone', async () => {
    serveHealth([MAC]);
    findServers.mockResolvedValue({ servers: [{ name: 'mini', url: MAC }], localNetworkDenied: false });
    await expect(findServer('http://192.168.1.20:8790')).resolves.toBe(MAC);
  });

  it('returns null when no Mac answers', async () => {
    serveHealth([]);
    findServers.mockResolvedValue({ servers: [], localNetworkDenied: false });
    await expect(findServer(null)).resolves.toBeNull();
  });

  it('reports blocked Local Network access', async () => {
    serveHealth([]);
    findServers.mockResolvedValue({ servers: [], localNetworkDenied: true });
    await expect(findServer(MAC)).rejects.toBeInstanceOf(LocalNetworkDeniedError);
  });
});
