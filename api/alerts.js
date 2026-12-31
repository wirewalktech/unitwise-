// Alerts on watched buildings. runAlerts is called by the Worker's daily cron trigger.
import { json } from './util.js';
import { enrichNycBuilding } from './nyc.js';

export async function list(_req, env, ctx) {
  const r = await env.DB.prepare(`SELECT a.id, a.building_id, a.kind, a.message, a.created_at, a.read_at, COALESCE(b.name, b.address) AS building
    FROM alerts a JOIN buildings b ON b.id = a.building_id WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 100`).bind(ctx.user.id).all();
  return json({ alerts: r.results, unread: r.results.filter((a) => !a.read_at).length });
}

export async function markRead(_req, env, ctx) {
  await env.DB.prepare("UPDATE alerts SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL").bind(ctx.user.id).run();
  return json({ ok: true });
}

export async function notify(db, buildingId, kind, message) {
  const w = await db.prepare('SELECT user_id FROM watchlist WHERE building_id = ?').bind(buildingId).all();
  for (const { user_id } of w.results) await db.prepare('INSERT INTO alerts (user_id, building_id, kind, message) VALUES (?, ?, ?, ?)').bind(user_id, buildingId, kind, message).run();
  return w.results.length;
}

// Re-pulls live records for watched buildings and raises an alert for anything new.
export async function runAlerts(env, limit = 40) {
  const watched = await env.DB.prepare(`SELECT DISTINCT b.* FROM watchlist w JOIN buildings b ON b.id = w.building_id
    WHERE b.source = 'nyc_pluto' ORDER BY b.enriched_at IS NOT NULL, b.enriched_at LIMIT ?`).bind(limit).all();
  let raised = 0;
  for (const b of watched.results) {
    const snap = async () => ({
      v: (await env.DB.prepare("SELECT COUNT(*) AS n FROM violations WHERE building_id = ? AND status = 'open'").bind(b.id).first()).n,
      vt: (await env.DB.prepare('SELECT COUNT(*) AS n FROM violations WHERE building_id = ?').bind(b.id).first()).n,
      r: (await env.DB.prepare('SELECT COUNT(*) AS n FROM records WHERE building_id = ?').bind(b.id).first()).n });
    const before = await snap(); const first = !b.enriched_at;
    try { await enrichNycBuilding(env, b); } catch { continue; }
    if (first) continue; // first pull sets the baseline
    const after = await snap();
    if (after.vt > before.vt) raised += await notify(env.DB, b.id, 'violation', `${after.vt - before.vt} new violation${after.vt - before.vt > 1 ? 's' : ''} on record (${after.v} open).`);
    if (after.r > before.r) raised += await notify(env.DB, b.id, 'record', `${after.r - before.r} new recorded document${after.r - before.r > 1 ? 's' : ''} (deeds, mortgages or transfers).`);
  }
  return { checked: watched.results.length, raised };
}
