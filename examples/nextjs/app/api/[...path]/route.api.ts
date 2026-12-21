/**
 * The host API, served by Next in server mode. Every route lives in
 * lib/data/api.ts, which local mode runs in the browser instead.
 *
 * The ".api.ts" name keeps this file out of the static (GitHub Pages) build:
 * next.config.ts only counts it as a route when the app has a server.
 */
import { api } from '@/lib/server/store';

const handler = (req: Request) => api(req, '/api');
export { handler as GET, handler as POST };
