// Master log: one entry for every record or file the site creates, changes or deletes, from any part of the site
// (dashboard, sign-in, website forms, the articles API, the MCP server, approvals, scheduled jobs).
// It hooks the store itself (lib/runtime.js wraps it with loggedStore), so new features are logged without extra code.
//
// Each request runs inside traced(), which records where it came from ("via") and, once known, who did it ("actor").
// Entries live at log/<YYYY-MM-DD>/<ms>-<unit>-<action>-<rand>.json, so filtering by day, unit and action needs no reads.
// An entry never holds the record's contents: only a short label (a name, title, slug or email), the path and who/how.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { DATA_MAP } from "./data-map.js";
import { daysFor, loadSettings } from "./log-settings.js";

const scope = new AsyncLocalStorage();

// Wraps an API module's default export: { fetch(request) }.
export function traced(via, handler) {
  return {
    ...handler,
    fetch(request, ...rest) {
      const u = new URL(request.url);
      return scope.run({ via, op: u.searchParams.get("op") || u.pathname.replace(/^\/api\//, ""), actor: null }, () => handler.fetch(request, ...rest));
    },
  };
}
// Say who is acting in the current request (an email, or a description like "AI agent for Mark").
export function setActor(actor, extra = {}) { const s = scope.getStore(); if (s) Object.assign(s, { actor }, extra); }
// Bulk jobs (the Blob -> DynamoDB copy) can switch logging off for their own writes.
export function quiet() { const s = scope.getStore(); if (s) s.quiet = true; }

// ---------- which Data map unit a path belongs to ----------
const UNITS = [];
(function walk(node, group) {
  if (node.prefixes) for (const p of node.prefixes) UNITS.push({ prefix: p, unit: node.id, group });
  (node.children || []).forEach((c) => walk(c, node === DATA_MAP ? c.id : group));
})(DATA_MAP, null);
UNITS.sort((a, b) => b.prefix.length - a.prefix.length);
export function unitOf(path) {
  const hit = UNITS.find((u) => (u.prefix.endsWith("/") ? path.startsWith(u.prefix) : path === u.prefix));
  return hit ? { unit: hit.unit, group: hit.group } : { unit: "other", group: "other" };
}

const LABEL_KEYS = ["title", "name", "slug", "item", "campaign", "kpi", "with", "tool", "form", "email", "work_email", "author", "bot", "step"];
function labelOf(obj) {
  if (!obj || typeof obj !== "object") return "";
  for (const k of LABEL_KEYS) if (typeof obj[k] === "string" && obj[k].trim()) return obj[k].trim().slice(0, 100);
  return "";
}
// track/ is visitor click and AI bot counts (lib/track.js): it changes on every click, so logging it would bury real activity.
const SKIP = (path) => path.startsWith("log/") || path.startsWith("_chunks/") || path.startsWith("track/");

// Log settings, re-read at most once a minute per server instance. A type set to "Don't keep" isn't logged.
let settingsCache = { at: 0, value: null };
export function forgetLogSettings() { settingsCache = { at: 0, value: null }; }
async function keep(base, unit, now) {
  if (now - settingsCache.at > 60e3) settingsCache = { at: now, value: await loadSettings(base).catch(() => null) };
  return !settingsCache.value || daysFor(settingsCache.value, unit) !== 0;
}

async function append(base, { action, path, label, fallbackActor }) {
  const s = scope.getStore() || {};
  if (s.quiet) return;
  const now = Date.now(), at = new Date(now).toISOString(), { unit, group } = unitOf(path);
  if (!(await keep(base, unit, now))) return;
  const visitor = s.via === "Website forms & submissions API" ? "Website visitor" : null;
  const entry = { at, action, path, unit, group, label, actor: s.actor || fallbackActor || visitor, via: s.via || "System", op: s.op || null };
  const key = `log/${at.slice(0, 10)}/${now}-${unit}-${action}-${randomUUID().slice(0, 6)}.json`;
  try {
    await base.writeRecord(key, entry);
    (s.logged ||= []).push({ key, entry });
  } catch (err) { console.error("master log", err); } // never break the real write
}

// The dashboard's one-line summary of a request ("Added customer: Acme"), put on every entry that request wrote.
// A request that wrote nothing loggable (for example the log cleanup) gets one entry of its own.
export async function describe(base, text, unit = "other") {
  const s = scope.getStore();
  if (!s || !text) return;
  try {
    if (s.logged?.length) { for (const l of s.logged) await base.writeRecord(l.key, { ...l.entry, what: text }); return; }
    const now = Date.now(), at = new Date(now).toISOString(), { group } = unitOf("");
    await base.writeRecord(`log/${at.slice(0, 10)}/${now}-${unit}-action-${randomUUID().slice(0, 6)}.json`,
      { at, action: "action", path: "", unit, group: UNITS.find((u) => u.unit === unit)?.group || group, label: "", what: text, actor: s.actor || null, via: s.via || "System", op: s.op || null });
  } catch (err) { console.error("master log", err); }
}

export function loggedStore(base) {
  return {
    ...base,
    async writeRecord(path, obj, ...rest) {
      if (SKIP(path)) return base.writeRecord(path, obj, ...rest);
      const prev = await base.readRecord(path).catch(() => null);
      const out = await base.writeRecord(path, obj, ...rest);
      // Who, when the request didn't say: the record's own editor, or for sign-in records the person signing in.
      // Website forms: the email the visitor typed in.
      const typed = typeof obj?.email === "string" && obj.email ? obj.email : typeof obj?.work_email === "string" && obj.work_email ? obj.work_email : null;
      const who = obj?.updated_by || obj?.created_by || typed;
      await append(base, { action: prev ? "update" : "create", path, label: labelOf(obj) || labelOf(prev), fallbackActor: who });
      return out;
    },
    async writeFile(path, buf, contentType, overwrite, ...rest) {
      const out = await base.writeFile(path, buf, contentType, overwrite, ...rest);
      if (!SKIP(path)) await append(base, { action: overwrite ? "update" : "create", path, label: path.split("/").pop() });
      return out;
    },
    async remove(path) {
      const prev = SKIP(path) || !path.endsWith(".json") ? null : await base.readRecord(path).catch(() => null);
      const out = await base.remove(path);
      if (!SKIP(path)) await append(base, { action: "delete", path, label: labelOf(prev) || path.split("/").pop() });
      return out;
    },
  };
}

// ---------- reading it back ----------
// Newest first. Filters by unit / group / action come from the file names; only the returned page is read.
export async function readLog({ store }, { days = 7, unit, units, group, action, before, limit = 200 } = {}) {
  const only = units ? new Set(units) : null;
  const groupOfUnit = Object.fromEntries(UNITS.map((u) => [u.unit, u.group]));
  const names = [];
  for (let i = 0; i < Math.min(Math.max(1, days), 90); i++) {
    const day = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
    names.push(...(await store.list(`log/${day}/`)).map((b) => b.pathname));
  }
  const parsed = names.map((p) => { const [ms, ...rest] = p.split("/").pop().replace(/\.json$/, "").split("-"); rest.pop(); const act = rest.pop(); return { p, ms: Number(ms), unit: rest.join("-"), action: act }; })
    .filter((x) => (!unit || x.unit === unit) && (!only || only.has(x.unit)) && (!group || (groupOfUnit[x.unit] || "other") === group) && (!action || x.action === action) && (!before || x.p < before))
    .sort((a, b) => b.ms - a.ms || b.p.localeCompare(a.p));
  const page = parsed.slice(0, Math.min(limit, 500));
  const entries = (await Promise.all(page.map((x) => store.readRecord(x.p)))).map((e, i) => e && { ...e, id: page[i].p }).filter(Boolean);
  const counts = {};
  for (const x of parsed) counts[x.unit] = (counts[x.unit] || 0) + 1;
  return { entries, total: parsed.length, more: parsed.length > page.length ? page[page.length - 1].p : null, counts };
}
