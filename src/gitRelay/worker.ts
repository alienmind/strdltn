// The relay as a Worker of Cloudflare. How it works is in relay.ts.
import { relay } from './relay.ts';
import type { Env } from './settings.ts';

export default { fetch: (request: Request, env: Env): Promise<Response> => relay(request, env) };
