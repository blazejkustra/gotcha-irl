import type { Env } from './env';
import { handleRequest } from './router';

export { SplatQuota } from './quota';

const workerFetch: typeof fetch = (input, init) => fetch(input, init);

export default {
  fetch(request, env) {
    return handleRequest(request, env, { fetch: workerFetch });
  },
} satisfies ExportedHandler<Env>;
