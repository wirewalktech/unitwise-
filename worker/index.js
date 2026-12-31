// Cloudflare Worker entry point. Bindings: DB (D1). Secrets and vars: see docs/DEPLOY.md.
import { handle } from '../api/router.js';
export default { fetch: (request, env) => handle(request, env) };
