// The News feed on the Overview page, and which log types show in it (Settings → News feed).
//   admin/news-settings.json  { units: [log type ids], updated_by, updated_at }
// Dashboard lists (product tracker, meetings, customers, outreach, solutions, developer notes) and published
// articles are drawn on the page from their own records, with status and notes. Every other log type chosen here
// comes from the master log. Each person only gets entries from areas their role can see.
import { AdminError } from "./admin.js";
import { typeImages } from "./type-images.js";
import { logTypes } from "./log-settings.js";
import { readLog } from "./master-log.js";
import { savedInstagramPosts } from "./social-sync.js";

const PATH = "admin/news-settings.json";
export const RICH = ["product", "meetings", "customers", "outreach", "solutions", "devnotes", "articles", "instagram_posts"];
export const DEFAULT_UNITS = [...RICH];
const NEW_ON = ["instagram_posts"]; // added later; on for everyone until they turn it off

// What someone needs to see a log type's entries in the feed.
const GROUP_PERM = { g_leads: ["leads.view", "engagement.view"], g_articles: ["articles.view"], g_mcp: ["mcp.view"], g_team: ["people.view"],
  g_social: ["social.view"], g_integrations: ["integrations.view"], g_history: ["masterlog.view"], g_outside: ["integrations.view"], other: ["masterlog.view"] };
export function canSeeUnit(t, perms) {
  if (!t) return false;
  const need = t.group === "g_business" ? [`${t.id}.view`] : GROUP_PERM[t.group] || ["masterlog.view"];
  return need.some((p) => perms.has(p));
}

export async function loadNews(store) {
  const s = await store.readRecord(PATH).catch(() => null);
  const ids = new Set(logTypes().map((t) => t.id));
  // Feed types added after the settings were last saved start switched on (they're in `known` once saved again).
  const known = new Set(s?.known || logTypes().map((t) => t.id).filter((u) => !NEW_ON.includes(u)));
  const units = s ? [...s.units, ...NEW_ON.filter((u) => !known.has(u) && !s.units.includes(u))] : DEFAULT_UNITS;
  return { units: units.filter((u) => ids.has(u)), updated_by: s?.updated_by || null, updated_at: s?.updated_at || null };
}

export async function saveNews(session, { units }, { store, now = Date.now() }) {
  if (!Array.isArray(units)) throw new AdminError(400, "Send the list of log types to show.");
  const ids = new Set(logTypes().map((t) => t.id)), clean = [...new Set(units.map(String))].filter((u) => ids.has(u));
  if (clean.length !== new Set(units.map(String)).size) throw new AdminError(400, "One of those log types doesn't exist.");
  const s = { units: clean, known: [...ids], updated_by: session.email, updated_at: new Date(now).toISOString() };
  await store.writeRecord(PATH, s);
  return s;
}

// For the Overview: the chosen types, and the last two weeks of master-log entries for the ones not drawn from their own records.
export async function newsFeed({ store }, perms, { days = 14, limit = 80 } = {}) {
  const s = await loadNews(store), types = Object.fromEntries(logTypes().map((t) => [t.id, t]));
  const fromLog = s.units.filter((u) => !RICH.includes(u) && canSeeUnit(types[u], perms));
  const entries = fromLog.length ? (await readLog({ store }, { days, units: fromLog, limit })).entries : [];
  return {
    units: s.units, rich: RICH,
    types: Object.fromEntries(s.units.map((u) => [u, { name: types[u]?.name || u, color: types[u]?.color || "#BDBDBD", group: types[u]?.group || "other" }])),
    pictures: Object.fromEntries(Object.entries(await typeImages({ store })).map(([u, m]) => [u, m.at])),
    // Instagram posts are drawn from their own records, with the post's picture.
    instagram: s.units.includes("instagram_posts") && perms.has("social.view") ? await savedInstagramPosts({ store }).catch(() => []) : [],
    entries: entries.map((e) => ({ at: e.at, unit: e.unit, action: e.action, what: e.what || null, label: e.label || null, actor: e.actor || null })),
  };
}
