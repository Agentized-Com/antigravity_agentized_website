// Google Search Console for Engagement → Search performance, read with the service account saved in
// Settings → Integrations → Google Search Console. Nothing is stored; each page load asks Google.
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

const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const row = (r) => ({ key: r.keys?.[0] ?? "", clicks: r.clicks || 0, impressions: r.impressions || 0,
  ctr: r.ctr || 0, position: Math.round((r.position || 0) * 10) / 10 });

export async function searchConsole({ store }, { days = 90, until = "", now = Date.now(), fetchImpl = fetch } = {}) {
  const rec = await store.readRecord("admin/integrations/google_search_console.json").catch(() => null);
  const v = rec?.values || {};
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
