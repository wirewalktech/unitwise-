// Cloudflare Worker entry point. Bindings: DB (D1). Secrets and vars: see docs/DEPLOY.md.
import { handle } from '../api/router.js';
import { runAlerts } from '../api/alerts.js';
export default {
  fetch: (request, env) => handle(request, env),
  // Daily: re-check watched buildings and raise alerts.
  scheduled: (_event, env, ctx) => ctx.waitUntil(runAlerts(env)),
};
