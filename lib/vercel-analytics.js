// Vercel Web Analytics for the Engagement page, read with the token saved in Settings → Integrations → Vercel.
// API: https://vercel.com/docs/analytics/web-analytics-api (GET /v1/query/web-analytics/visits/{count,aggregate}).
// Production traffic only. Nothing is stored; each page load asks Vercel.
const API = "https://api.vercel.com/v1/query/web-analytics/visits";

export async function webAnalytics({ store }, { days = 30, now = Date.now(), fetchImpl = fetch } = {}) {
  const rec = await store.readRecord("admin/integrations/vercel.json").catch(() => null);
  const v = rec?.values || {};
  if (!v.api_token || !v.project_id) return { connected: false };
  const until = new Date(now), since = new Date(now - (days - 1) * 864e5);
  const day = (d) => d.toISOString().slice(0, 10);
  const ask = async (path, params) => {
    const q = new URLSearchParams({ projectId: v.project_id, since: day(since), until: day(until), ...params });
    if (v.team_id) q.set("teamId", v.team_id);
    const res = await fetchImpl(`${API}/${path}?${q}`, { headers: { Authorization: `Bearer ${v.api_token}` } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `Vercel answered HTTP ${res.status}`);
    return body.data;
  };
  try {
    const step = days > 60 ? "week" : "day";
    const [total, overTime, pages, referrers, countries] = await Promise.all([
      ask("count", {}), ask("aggregate", { by: step, limit: "100" }),
      ask("aggregate", { by: "requestPath", limit: "15" }), ask("aggregate", { by: "referrerHostname", limit: "10" }),
      ask("aggregate", { by: "country", limit: "10" }),
    ]);
    const rows = (list, k) => (list || []).map((r) => ({ key: r[k] ?? "", pageviews: r.pageviews || 0, visitors: r.visitors || 0 }));
    return {
      connected: true, step,
      total: { pageviews: total?.pageviews || 0, visitors: total?.visitors || 0 },
      over_time: rows(overTime, "timestamp"), pages: rows(pages, "requestPath"),
      referrers: rows(referrers, "referrerHostname"), countries: rows(countries, "country"),
    };
  } catch (err) {
    return { connected: true, error: err.message };
  }
}
