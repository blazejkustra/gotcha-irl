import type { Env } from './env';
import { handleRequest } from './router';

const workerFetch: typeof fetch = (input, init) => fetch(input, init);

export default {
  fetch(request, env) {
    return handleRequest(request, env, { fetch: workerFetch });
  },
} satisfies ExportedHandler<Env>;
