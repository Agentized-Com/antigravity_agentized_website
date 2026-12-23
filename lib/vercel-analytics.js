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

// Article views for the Articles page: views of /articles/<slug> pages over time, and the most-read articles.
// since and until are YYYY-MM-DD; step is day, week or month. Read live from Vercel; nothing is stored.
export async function articleViews({ store }, { since, until, step = "day", fetchImpl = fetch } = {}) {
  const rec = await store.readRecord("admin/integrations/vercel.json").catch(() => null);
  const v = rec?.values || {};
  if (!v.api_token || !v.project_id) return { connected: false };
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (!ymd.test(since || "") || !ymd.test(until || "")) throw Object.assign(new Error("since and until must be YYYY-MM-DD."), { status: 400 });
  if (!["day", "week", "month"].includes(step)) step = "day";
  const filter = "startswith(requestPath,'/articles/')";
  const ask = async (params) => {
    const q = new URLSearchParams({ projectId: v.project_id, since, until, filter, limit: "100", ...params });
    if (v.team_id) q.set("teamId", v.team_id);
    const res = await fetchImpl(`${API}/aggregate?${q}`, { headers: { Authorization: `Bearer ${v.api_token}` } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `Vercel answered HTTP ${res.status}`);
    return body.data || [];
  };
  try {
    const [overTime, pages] = await Promise.all([ask({ by: step }), ask({ by: "requestPath" })]);
    const bySlug = new Map();
    for (const r of pages) {
      const slug = String(r.requestPath || "").replace(/^\/articles\//, "").replace(/\.md$/, "").replace(/\/+$/, "");
      if (!slug || slug.includes("/")) continue;
      const cur = bySlug.get(slug) || { slug, pageviews: 0, visitors: 0 };
      cur.pageviews += r.pageviews || 0; cur.visitors += r.visitors || 0; bySlug.set(slug, cur);
    }
    return {
      connected: true, step,
      over_time: overTime.map((r) => ({ at: r.timestamp, pageviews: r.pageviews || 0, visitors: r.visitors || 0 })),
      top: [...bySlug.values()].sort((a, b) => b.pageviews - a.pageviews),
    };
  } catch (err) {
    return { connected: true, error: err.message };
  }
}

// Where website visits come from, per page (Engagement → Site analytics): visits by referrer for each page, and the
// referrers' volume over time, for all pages or one page. Vercel folds rows past its 100-row limit into "Others".
const SOURCE_NAMES = [
  [/(^|\.)google\./, "Google"], [/(^|\.)bing\.com$/, "Bing"], [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"], [/(^|\.)yahoo\./, "Yahoo"],
  [/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/, "ChatGPT"], [/(^|\.)perplexity\.ai$/, "Perplexity"], [/(^|\.)claude\.ai$/, "Claude"],
  [/(^|\.)gemini\.google\.com$/, "Gemini"], [/(^|\.)copilot\.microsoft\.com$/, "Copilot"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "LinkedIn"], [/(^|\.)(x\.com|t\.co|twitter\.com)$/, "X"], [/(^|\.)(facebook\.com|fb\.com|l\.facebook\.com)$/, "Facebook"],
  [/(^|\.)instagram\.com$/, "Instagram"], [/(^|\.)reddit\.com$/, "Reddit"], [/(^|\.)youtube\.com$/, "YouTube"], [/(^|\.)agentized\.com$/, "Agentized (internal)"],
];
export function sourceName(host) {
  const h = String(host || "").toLowerCase().replace(/^www\./, "");
  if (!h) return "Direct or unknown";
  if (h === "others") return "Other sites";
  // gemini before google
  if (/(^|\.)gemini\.google\.com$/.test(h)) return "Gemini";
  for (const [re, name] of SOURCE_NAMES) if (re.test(h)) return name;
  return h;
}
export async function webSources({ store }, { days = 30, until = "", path = "", step = "", now = Date.now(), fetchImpl = fetch } = {}) {
  const rec = await store.readRecord("admin/integrations/vercel.json").catch(() => null);
  const v = rec?.values || {};
  if (!v.api_token || !v.project_id) return { connected: false };
  const end = /^\d{4}-\d{2}-\d{2}$/.test(until) ? new Date(until + "T00:00:00Z") : new Date(now);
  const since = new Date(end.getTime() - (Math.min(Math.max(days, 1), 365) - 1) * 864e5), day = (d) => d.toISOString().slice(0, 10);
  const by = ["day", "week", "month"].includes(step) ? step : days > 62 ? "month" : "day";
  const safePath = String(path || "").slice(0, 300).replace(/'/g, "");
  const ask = async (params) => {
    const q = new URLSearchParams({ projectId: v.project_id, since: day(since), until: day(end), limit: "100" });
    for (const [k, val] of params) q.append(k, val);
    if (v.team_id) q.set("teamId", v.team_id);
    const res = await fetchImpl(`${API}/aggregate?${q}`, { headers: { Authorization: `Bearer ${v.api_token}` } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `Vercel answered HTTP ${res.status}`);
    return body.data || [];
  };
  try {
    const filter = safePath ? [["filter", `requestPath eq '${safePath}'`]] : [];
    const [byPage, overTime] = await Promise.all([
      ask([["by", "requestPath"], ["by", "referrerHostname"], ...filter]),
      ask([["by", by], ["by", "referrerHostname"], ...filter]),
    ]);
    const merge = (rows, keyOf) => {
      const m = new Map();
      for (const r of rows) {
        const k = keyOf(r), cur = m.get(k.id) || { ...k, pageviews: 0, visitors: 0 };
        cur.pageviews += r.pageviews || 0; cur.visitors += r.visitors || 0; m.set(k.id, cur);
      }
      return [...m.values()];
    };
    return {
      connected: true, step: by, path: safePath,
      by_page: merge(byPage, (r) => { const page = r.requestPath === "Others" ? "Other pages" : r.requestPath, source = sourceName(r.referrerHostname); return { id: `${page}\n${source}`, page, source }; })
        .filter((r) => r.pageviews > 0).sort((a, b) => b.pageviews - a.pageviews),
      over_time: merge(overTime, (r) => { const source = sourceName(r.referrerHostname); return { id: `${r.timestamp}\n${source}`, at: r.timestamp, source }; }),
    };
  } catch (err) {
    return { connected: true, error: err.message };
  }
}
