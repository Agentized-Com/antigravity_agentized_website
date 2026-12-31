// Google Search Console for Engagement → Search performance, read with the service account saved in
// Settings → Integrations → Google Search Console. Search numbers are read live each time; the page indexing check
// (which pages Google has indexed and why the rest aren't) runs once a day and is saved under admin/search/.
// API: https://developers.google.com/webmaster-tools/v1/searchanalytics/query
// Google keeps about 16 months of data and the last 2-3 days are still filling in.
import { createSign } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const tokens = new Map(); // client_email -> { token, exp } (warm instances reuse it for its hour)

const b64url = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

export function parseServiceAccount(raw) {
  let sa;
  try { sa = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { throw new Error("The service account key isn't valid JSON. Paste the whole downloaded .json file."); }
  if (!sa?.client_email || !sa?.private_key) throw new Error("The service account key is missing client_email or private_key.");
  return { client_email: sa.client_email, private_key: String(sa.private_key).replace(/\\n/g, "\n") };
}

async function accessToken(sa, fetchImpl, now) {
  const hit = tokens.get(sa.client_email);
  if (hit && hit.exp - 60 > now / 1000) return hit.token;
  const iat = Math.floor(now / 1000);
  const unsigned = `${b64url({ alg: "RS256", typ: "JWT" })}.${b64url({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  const res = await fetchImpl(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(`Google refused the service account: ${body.error_description || body.error || `HTTP ${res.status}`}`);
  tokens.set(sa.client_email, { token: body.access_token, exp: iat + (body.expires_in || 3600) });
  return body.access_token;
}

async function settings(store) {
  const rec = await store.readRecord("admin/integrations/google_search_console.json").catch(() => null);
  return rec?.values || {};
}

const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const row = (r) => ({ key: r.keys?.[0] ?? "", clicks: r.clicks || 0, impressions: r.impressions || 0,
  ctr: r.ctr || 0, position: Math.round((r.position || 0) * 10) / 10 });

export async function searchConsole({ store }, { days = 90, until = "", now = Date.now(), fetchImpl = fetch } = {}) {
  const v = await settings(store);
  if (!v.service_account_json || !v.site_url) return { connected: false };
  try {
    const sa = parseServiceAccount(v.service_account_json);
    const token = await accessToken(sa, fetchImpl, now);
    const end = /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : day(now);
    const start = day(Math.max(Date.parse(end) - (Math.min(days, 490) - 1) * 864e5, now - 490 * 864e5));
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(v.site_url)}/searchAnalytics/query`;
    const ask = async (dimensions, rowLimit) => {
      const res = await fetchImpl(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ startDate: start, endDate: end, dimensions, rowLimit, dataState: "all" }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = body?.error?.message || `HTTP ${res.status}`;
        throw new Error(res.status === 403 ? `${msg} Add ${sa.client_email} as a user on the Search Console property.` : msg);
      }
      return (body.rows || []).map(row);
    };
    const [over, queries, pages, countries, devices, total] = await Promise.all([
      ask(["date"], 500), ask(["query"], 50), ask(["page"], 50), ask(["country"], 15), ask(["device"], 5), ask([], 1),
    ]);
    const t = total[0] || { clicks: 0, impressions: 0, ctr: 0, position: 0 };
    return { connected: true, site: v.site_url, start, end, total: { clicks: t.clicks, impressions: t.impressions, ctr: t.ctr, position: t.position },
      over_time: over, queries, pages, countries, devices };
  } catch (err) {
    return { connected: true, error: err.message };
  }
}

// ---------- Page indexing ----------
// Google has no API for its Page indexing report, so the site builds the same picture itself: every page in the
// sitemaps (plus any page that showed up in Google's results) goes through the URL Inspection API, which says whether
// Google indexed it and, if not, why ("Crawled - currently not indexed" and so on). Google allows 2,000 checks a day
// per property; one run uses about one per page. Google's own report also counts addresses that aren't in our
// sitemaps (old links, redirects), so its totals can be higher.
const INSPECT_URL = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
export const INDEX_DIR = "admin/search/indexing/", INDEX_HISTORY = "admin/search/indexing-history.json";
const SITE_BASE = "https://www.agentized.com", MAX_PAGES = 400;

export async function sitemapUrls({ base = SITE_BASE, fetchImpl = fetch } = {}) {
  const out = new Set();
  for (const path of ["/sitemap.xml", "/articles-sitemap.xml"]) {
    const res = await fetchImpl(base + path).catch(() => null);
    if (!res || !res.ok) continue;
    for (const m of (await res.text()).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) out.add(m[1].replace(/&amp;/g, "&"));
  }
  return [...out];
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export async function checkIndexing({ store }, { now = Date.now(), fetchImpl = fetch, base = SITE_BASE } = {}) {
  const v = await settings(store);
  if (!v.service_account_json || !v.site_url) return { connected: false };
  const sa = parseServiceAccount(v.service_account_json), token = await accessToken(sa, fetchImpl, now);
  const inMap = await sitemapUrls({ base, fetchImpl });
  // Pages Google showed in results over the last 90 days, in case some aren't in a sitemap.
  const shown = await fetchImpl(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(v.site_url)}/searchAnalytics/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ startDate: day(now - 90 * 864e5), endDate: day(now), dimensions: ["page"], rowLimit: 500 }) })
    .then((r) => (r.ok ? r.json() : {})).then((b) => (b.rows || []).map((r) => r.keys[0])).catch(() => []);
  const sitemap = new Set(inMap), urls = [...new Set([...inMap, ...shown])].slice(0, MAX_PAGES);
  let stop = "";
  const pages = await pool(urls, 16, async (url) => {
    if (stop) return { url, error: stop };
    const res = await fetchImpl(INSPECT_URL, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ inspectionUrl: url, siteUrl: v.site_url, languageCode: "en-US" }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body?.error?.message || `HTTP ${res.status}`;
      if (res.status === 403 || res.status === 429) stop = res.status === 403 ? `${msg} Add ${sa.client_email} as a user on the Search Console property.` : msg;
      return { url, error: msg };
    }
    const r = body.inspectionResult?.indexStatusResult || {};
    return { url, indexed: r.verdict === "PASS", state: r.coverageState || (r.verdict === "PASS" ? "Indexed" : "Unknown"), in_sitemap: sitemap.has(url),
      last_crawl: r.lastCrawlTime || "", google_canonical: r.googleCanonical || "", user_canonical: r.userCanonical || "",
      robots: r.robotsTxtState || "", fetch: r.pageFetchState || "", indexing: r.indexingState || "" };
  });
  const done = pages.filter((p) => !p.error);
  if (!done.length) throw new Error(stop || pages[0]?.error || "No pages to check: the sitemaps were empty.");
  const reasons = {};
  for (const p of done) if (!p.indexed) reasons[p.state] = (reasons[p.state] || 0) + 1;
  const date = day(now), indexed = done.filter((p) => p.indexed).length;
  const snap = { at: new Date(now).toISOString(), site: v.site_url, pages_checked: done.length, indexed, not_indexed: done.length - indexed,
    errors: pages.length - done.length, reasons, pages };
  await store.writeRecord(`${INDEX_DIR}${date}.json`, snap);
  const hist = (await store.readRecord(INDEX_HISTORY).catch(() => null)) || { days: {} };
  hist.days[date] = { indexed, not_indexed: snap.not_indexed };
  await store.writeRecord(INDEX_HISTORY, hist);
  return { connected: true, ...snap, pages: undefined };
}

// The latest check plus one count per day from every earlier check (for the graph).
export async function indexingSummary({ store }) {
  const hist = await store.readRecord(INDEX_HISTORY).catch(() => null);
  const dates = Object.keys(hist?.days || {}).sort();
  if (!dates.length) return { checked: false };
  const snap = await store.readRecord(`${INDEX_DIR}${dates[dates.length - 1]}.json`).catch(() => null);
  if (!snap) return { checked: false };
  return { checked: true, ...snap, history: hist.days };
}
