// Settings → Log settings: how long the master log keeps each type of entry.
// Log types are the Data map units (one per kind of stored data). They are sorted into buckets; each bucket has a
// keep-for period, and a type can override its bucket's. A locked bucket can't be changed until someone with the
// Lock switch unlocks it. A nightly job (vercel.json cron -> /api/admin/log-cleanup) deletes expired entries.
// New units added to the Data map later land in the default bucket automatically.
//   admin/log-settings.json  { buckets: [{ id, name, days, locked, locked_by, locked_at, default?, units: [] }], overrides: { unit: days } }
// days: null = keep forever, 0 = don't keep (not logged, and existing entries are removed), otherwise a number of days.
import { randomUUID } from "node:crypto";
import { DATA_MAP } from "./data-map.js";

export const SETTINGS_PATH = "admin/log-settings.json";
export const DURATIONS = [
  { days: 0, name: "Don't keep" }, { days: 7, name: "7 days" }, { days: 30, name: "30 days" }, { days: 90, name: "90 days" },
  { days: 180, name: "6 months" }, { days: 365, name: "1 year" }, { days: 730, name: "2 years" }, { days: null, name: "Forever" },
];
const VALID_DAYS = new Set(DURATIONS.map((d) => d.days));

export class LogSettingsError extends Error { constructor(status, message) { super(message); this.status = status; } }

// Every log type: each stored Data map unit (not the master log itself, which is never logged), plus "other" paths.
export function logTypes() {
  const out = [];
  for (const g of DATA_MAP.children) (function walk(n) {
    if (n.prefixes && n.prefixes.length && n.id !== "master_log") out.push({ id: n.id, name: n.name, group: g.id, group_name: g.name, color: g.color });
    (n.children || []).forEach(walk);
  })(g);
  out.push({ id: "other", name: "Other paths", group: "other", group_name: "Not on the Data map", color: "#BDBDBD" });
  return out;
}

const SECURITY = ["people", "roles", "activity", "users", "sessions", "setup_links", "mcp_settings", "trust", "log_settings"];
const NOISY = ["rate_limits", "temp_signin", "quiz_sessions", "mcp_logs"];
export function defaultSettings() {
  const ids = logTypes().map((t) => t.id), integ = logTypes().filter((t) => t.group === "g_integrations").map((t) => t.id);
  const sec = ids.filter((id) => SECURITY.includes(id) || integ.includes(id)), noisy = ids.filter((id) => NOISY.includes(id));
  return {
    buckets: [
      { id: "security", name: "Security & access", days: 365, locked: false, units: sec },
      { id: "business", name: "Business & content", days: 365, locked: false, units: ids.filter((id) => !sec.includes(id) && !noisy.includes(id) && id !== "other") },
      { id: "noisy", name: "Short-lived & noisy", days: 30, locked: false, units: noisy },
      { id: "unsorted", name: "New & unsorted", days: 365, locked: false, default: true, units: ["other"] },
    ],
    overrides: {},
  };
}

// Make sure every log type is in exactly one bucket (new types go to the default bucket) and drop unknown ones.
export function normalize(s) {
  const ids = new Set(logTypes().map((t) => t.id)), seen = new Set();
  const buckets = (s.buckets || []).map((b) => ({ ...b, units: (b.units || []).filter((u) => ids.has(u) && !seen.has(u) && seen.add(u)) }));
  if (!buckets.some((b) => b.default)) (buckets[0] || (buckets[0] = { id: "unsorted", name: "New & unsorted", days: 365, locked: false, units: [] })).default = true;
  const def = buckets.find((b) => b.default);
  for (const id of ids) if (!seen.has(id)) def.units.push(id);
  const overrides = Object.fromEntries(Object.entries(s.overrides || {}).filter(([u, d]) => ids.has(u) && VALID_DAYS.has(d)));
  return { ...s, buckets, overrides };
}
export async function loadSettings(store) {
  return normalize((await store.readRecord(SETTINGS_PATH)) || defaultSettings());
}
export function daysFor(settings, unit) {
  if (unit in settings.overrides) return settings.overrides[unit];
  const b = settings.buckets.find((x) => x.units.includes(unit)) || settings.buckets.find((x) => x.default);
  return b ? b.days : null;
}

// Save the whole settings document. Locked buckets must come back unchanged; locking, unlocking and deleting
// buckets need their own switches (checked by the caller passing perms).
export async function saveSettings(session, input, { store, perms, now = Date.now() }) {
  const prev = await loadSettings(store);
  const clip = (v, n) => String(v ?? "").trim().slice(0, n);
  const next = normalize({
    buckets: (input.buckets || []).slice(0, 30).map((b) => ({
      id: /^[a-z0-9-]{2,40}$/.test(String(b.id || "")) ? b.id : `b-${randomUUID().slice(0, 8)}`,
      name: clip(b.name, 60) || "Untitled bucket", days: VALID_DAYS.has(b.days) ? b.days : 365, locked: Boolean(b.locked),
      default: Boolean(b.default), units: Array.isArray(b.units) ? b.units.map(String) : [],
    })),
    overrides: input.overrides || {},
  });
  if (!next.buckets.length) throw new LogSettingsError(400, "Keep at least one bucket.");
  if (next.buckets.filter((b) => b.default).length > 1) next.buckets.forEach((b, i) => (b.default = i === next.buckets.findIndex((x) => x.default)));
  const byId = (list) => Object.fromEntries(list.map((b) => [b.id, b]));
  const P = byId(prev.buckets), N = byId(next.buckets);
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  for (const p of prev.buckets) {
    const n = N[p.id];
    if (!n) {
      if (p.locked) throw new LogSettingsError(423, `"${p.name}" is locked. Unlock it before deleting it.`);
      if (!perms.has("logsettings.delete")) throw new LogSettingsError(403, "Your role can't delete buckets.");
      continue;
    }
    if (n.locked !== p.locked && !perms.has("logsettings.lock")) throw new LogSettingsError(403, "Your role can't lock or unlock buckets.");
    if (p.locked && n.locked) {
      const changed = n.name !== p.name || n.days !== p.days || n.default !== Boolean(p.default) || !same(n.units, p.units)
        || p.units.some((u) => prev.overrides[u] !== next.overrides[u]);
      if (changed) throw new LogSettingsError(423, `"${p.name}" is locked. Unlock it to change it or move things in or out.`);
    }
  }
  for (const n of next.buckets) if (!P[n.id] && n.locked && !perms.has("logsettings.lock")) throw new LogSettingsError(403, "Your role can't lock buckets.");
  // Keep who locked what.
  for (const n of next.buckets) {
    const p = P[n.id];
    if (n.locked && p?.locked) { n.locked_by = p.locked_by; n.locked_at = p.locked_at; }
    else if (n.locked) { n.locked_by = session.email; n.locked_at = new Date(now).toISOString(); }
  }
  const rec = { ...next, updated_by: session.email, updated_at: new Date(now).toISOString() };
  await store.writeRecord(SETTINGS_PATH, rec);
  return rec;
}

// ---------- cleanup ----------
const parse = (p) => { const [ms, ...rest] = p.split("/").pop().replace(/\.json$/, "").split("-"); rest.pop(); rest.pop(); return { ms: Number(ms), unit: rest.join("-") }; };
// Per log type: how many entries there are and how many are past their keep-for period.
export async function logStats(store, settings, now = Date.now()) {
  const stats = {};
  for (const b of await store.list("log/")) {
    const { ms, unit } = parse(b.pathname), days = daysFor(settings, unit), s = (stats[unit] ||= { total: 0, expired: 0 });
    s.total++;
    if (days !== null && ms < now - days * 864e5) s.expired++;
  }
  return stats;
}
// Deletes expired entries (at most `max` a run; the next run carries on). `remove` must bypass the master log.
export async function cleanup(store, { now = Date.now(), max = 5000 } = {}) {
  const settings = await loadSettings(store);
  let removed = 0, left = 0;
  for (const b of await store.list("log/")) {
    const { ms, unit } = parse(b.pathname), days = daysFor(settings, unit);
    if (days === null || ms >= now - days * 864e5) continue;
    if (removed >= max) { left++; continue; }
    await store.remove(b.pathname); removed++;
  }
  return { removed, left };
}
