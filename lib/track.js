// First-party visit tracking for Engagement → Frontend engagement.
//   Clicks: /track.js on every public page sends the page, the button's text and where it goes (no cookies, no IDs,
//           no IP stored). POST /api/track.
//   AI bots: middleware.js spots AI crawlers by User-Agent on every page request and reports the bot and the path.
//           POST /api/track with the x-agz-bot header (a hash of a server secret, so only our middleware can send it).
//   Reading time: /track.js on article pages sends the seconds the page was visible when you leave it.
// Counts are kept as daily totals in track/clicks/<day>/<shard>.json, track/bots/<day>/<shard>.json and
// track/time/<day>/<shard>.json. Each write
// picks one of 8 shards at random, so two visitors clicking at the same moment rarely touch the same record.
import { createHash, randomInt } from "node:crypto";
import { aiBotOf, botCompany } from "./ai-bots.js";

export class TrackError extends Error { constructor(status, message) { super(message); this.status = status; } }
const SHARDS = 8, MAX_KEYS = 3000, MAX_RECENT = 40, MAX_BODY = 2048, PER_MIN = 60;
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

// The shared secret middleware.js sends: a hash of a server-only key, so it never appears anywhere itself.
export function botSecret(env = process.env) {
  const key = env.NITROSEND_API_KEY || "";
  return key ? createHash("sha256").update(`agz-bot-track:${key}`).digest("hex") : "";
}

// Per-instance limit per IP: cheap (no storage write) and enough to stop one browser flooding the counts.
const seen = new Map();
function allow(ip, now) {
  const w = Math.floor(now / 60e3), k = `${ip}|${w}`, n = (seen.get(k) || 0) + 1;
  if (seen.size > 5000) seen.clear();
  seen.set(k, n);
  return n <= PER_MIN;
}

// adds: { key: amount } to add to more than one count in the same write (reading time adds seconds and a reader).
async function bump(store, kind, key, now, recent, adds = { [key]: 1 }) {
  const path = `track/${kind}/${dayOf(now)}/${randomInt(SHARDS)}.json`;
  const rec = (await store.readRecord(path).catch(() => null)) || { counts: {} };
  rec.counts = rec.counts || {};
  for (const [k, n] of Object.entries(adds)) {
    if (rec.counts[k] || Object.keys(rec.counts).length < MAX_KEYS) rec.counts[k] = (rec.counts[k] || 0) + n;
    else rec.counts.__other = (rec.counts.__other || 0) + n;
  }
  if (recent) rec.recent = [recent, ...(rec.recent || [])].slice(0, MAX_RECENT);
  await store.writeRecord(path, rec);
}

const SITE_ORIGIN = /^https:\/\/(www\.)?agentized\.com$|^https:\/\/antigravityagentizedwebsite-[a-z0-9-]+\.vercel\.app$|^http:\/\/localhost(:\d+)?$/;

export async function recordTrack(raw, { ip = "unknown", origin = "", botHeader = "", env = process.env, store, now = Date.now() }) {
  if (raw.length > MAX_BODY) throw new TrackError(413, "Too big.");
  let b; try { b = JSON.parse(raw); } catch { throw new TrackError(400, "Send JSON."); }
  if (!b || typeof b !== "object") throw new TrackError(400, "Send a JSON object.");
  const page = clip(b.page, 160);
  if (!page.startsWith("/")) throw new TrackError(400, "page must be a path.");
  if (botHeader) {
    const secret = botSecret(env);
    if (!secret || botHeader !== secret) throw new TrackError(403, "Not allowed.");
    const bot = aiBotOf(b.ua);
    if (!bot) throw new TrackError(400, "Not an AI bot.");
    await bump(store, "bots", `${bot}\t${page}`, now, { at: new Date(now).toISOString(), bot, page });
    return { ok: true };
  }
  if (origin && !SITE_ORIGIN.test(origin)) throw new TrackError(403, "Not allowed.");
  if (!allow(ip, now)) throw new TrackError(429, "Too many.");
  // Reading time on an article page: seconds the tab was visible. first is true on the visit's first report only.
  if (b.secs != null) {
    const secs = Math.round(Number(b.secs));
    if (!/^\/articles\/[^/]+$/.test(page) || page.endsWith(".md")) throw new TrackError(400, "Reading time is only for article pages.");
    if (!Number.isFinite(secs) || secs < 1 || secs > 1800) throw new TrackError(400, "secs must be 1 to 1800.");
    await bump(store, "time", page, now, null, b.first ? { [`${page}\tsec`]: secs, [`${page}\tn`]: 1 } : { [`${page}\tsec`]: secs });
    return { ok: true };
  }
  const label = clip(b.label, 80), href = clip(b.href, 160);
  if (!label && !href) throw new TrackError(400, "label or href is required.");
  await bump(store, "clicks", `${page}\t${label}\t${href}`, now);
  return { ok: true };
}

// For the dashboard: totals over the last `days` days.
export async function trackStats({ store }, { days = 30, until = "", now = Date.now() } = {}) {
  const d = Math.min(Math.max(Number(days) || 30, 1), 3650), since = dayOf(now - (d - 1) * 864e5);
  const read = async (kind) => {
    const last = /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : "9999";
    const blobs = (await store.list(`track/${kind}/`)).filter((x) => { const d = x.pathname.split("/")[2] || ""; return d >= since && d <= last; });
    return (await Promise.all(blobs.map(async (x) => ({ day: x.pathname.split("/")[2], rec: await store.readRecord(x.pathname).catch(() => null) })))).filter((r) => r.rec);
  };
  const [clicks, bots] = await Promise.all([read("clicks"), read("bots")]);
  const tally = (rows) => {
    const by = {}, perDay = {};
    for (const { day, rec } of rows) for (const [k, n] of Object.entries(rec.counts || {})) { by[k] = (by[k] || 0) + n; perDay[day] = (perDay[day] || 0) + n; }
    return { by, perDay };
  };
  const c = tally(clicks), b = tally(bots);
  const byBot = {};
  for (const [k, n] of Object.entries(b.by)) { const bot = k.split("\t")[0]; byBot[bot] = (byBot[bot] || 0) + n; }
  return {
    days: d,
    clicks: Object.entries(c.by).filter(([k]) => k !== "__other").map(([k, n]) => { const [page, label, href] = k.split("\t"); return { page, label, href, count: n }; }).sort((x, y) => y.count - x.count).slice(0, 300),
    clicks_per_day: c.perDay,
    bot_pages: Object.entries(b.by).filter(([k]) => k !== "__other").map(([k, n]) => { const [bot, page] = k.split("\t"); return { bot, company: botCompany(bot), page, count: n }; }).sort((x, y) => y.count - x.count).slice(0, 300),
    bots: Object.entries(byBot).map(([bot, n]) => ({ bot, company: botCompany(bot), count: n })).sort((x, y) => y.count - x.count),
    bots_per_day: b.perDay,
    bot_recent: bots.flatMap((r) => r.rec.recent || []).sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 50),
  };
}

// Daily counts of one kind between two YYYY-MM-DD days (inclusive), added up across days and shards.
export async function trackTotals({ store }, kind, since, until) {
  const blobs = (await store.list(`track/${kind}/`)).filter((x) => { const d = x.pathname.split("/")[2] || ""; return d >= since && d <= until; });
  const recs = await Promise.all(blobs.map((x) => store.readRecord(x.pathname).catch(() => null)));
  const by = {};
  for (const rec of recs) for (const [k, n] of Object.entries(rec?.counts || {})) by[k] = (by[k] || 0) + n;
  return by;
}
