import type { Deps, Env } from './env';
import { HttpError, errorResponse, json } from './http';
import { handleRate } from './rate';
import { handleCreateSplat, handleSplatResult, handleSplatStatus } from './splats';

type RouteHandler = (request: Request, env: Env, deps: Deps, param: string) => Promise<Response>;

interface Route {
  pattern: RegExp;
  methods: Partial<Record<string, RouteHandler>>;
}

const ROUTES: Route[] = [
  { pattern: /^\/v1\/health$/, methods: { GET: async () => json({ ok: true }) } },
  { pattern: /^\/v1\/rate$/, methods: { POST: handleRate } },
  { pattern: /^\/v1\/splats$/, methods: { POST: handleCreateSplat } },
  { pattern: /^\/v1\/splats\/([^/]+)$/, methods: { GET: handleSplatStatus } },
  { pattern: /^\/v1\/splats\/([^/]+)\/result$/, methods: { GET: handleSplatResult } },
];

export async function handleRequest(request: Request, env: Env, deps: Deps): Promise<Response> {
  try {
    return await dispatch(request, env, deps);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('unhandled error', { name: error instanceof Error ? error.name : typeof error });
    return errorResponse(new HttpError(500, 'internal_error', 'Something went wrong.'));
  }
}

function dispatch(request: Request, env: Env, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  for (const route of ROUTES) {
    const match = route.pattern.exec(pathname);
    if (!match) continue;
    const handler = route.methods[request.method];
    if (!handler) throw methodNotAllowed(Object.keys(route.methods));
    return handler(request, env, deps, match[1] ?? '');
  }
  throw new HttpError(404, 'not_found', 'Not found.');
}

function methodNotAllowed(allowed: string[]): HttpError {
  return new HttpError(405, 'method_not_allowed', `Use ${allowed.join(', ')}.`, { allow: allowed.join(', ') });
}
