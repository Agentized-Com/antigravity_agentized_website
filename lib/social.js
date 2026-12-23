// Social media numbers for Marketing → Social media, read live with the keys saved in Settings → Integrations.
// Instagram: Meta's Instagram API (graph.facebook.com, or graph.instagram.com for "Instagram Login" tokens that start "IG").
// X: API v2 (api.x.com). The bearer token reads public numbers; the four OAuth 1.0a keys add link and profile clicks
// for posts from the last 30 days (X only gives those to the account's own keys).
// Nothing is stored: results are kept in memory for 10 minutes so page reloads don't burn API limits.
import crypto from "node:crypto";

// X charges per request, so its numbers are kept for 6 hours; Instagram's for 10 minutes.
const CACHE = new Map(), TTL = 10 * 60e3, TTL_X = 6 * 3600e3;
const cached = async (key, fn, fresh = false) => {
  const hit = !fresh && CACHE.get(key);
  if (hit && Date.now() - hit.at < (key.startsWith("x|") ? TTL_X : TTL)) return hit.v;
  const v = await fn();
  if (!v.error) CACHE.set(key, { at: Date.now(), v });
  return v;
};
const keys = async (store, id) => (await store.readRecord(`admin/integrations/${id}.json`).catch(() => null))?.values || {};
const rangeOf = (days, until) => {
  const end = until ? new Date(`${until}T23:59:59Z`) : new Date();
  const d = Math.min(Math.max(Number(days) || 30, 1), 730);
  return { since: new Date(end.getTime() - d * 864e5), end: end > new Date() ? new Date() : end };
};

// ---------- Instagram ----------
// media: the sync job's quick read (posts with their picture link; no per-post stats or daily reach).
export async function instagram({ store }, { days = 30, until = "", fetchImpl = fetch, fresh = false, media = false } = {}) {
  const v = await keys(store, "instagram");
  if (!v.ig_user_id || !v.access_token) return { connected: false };
  return cached(`ig|${media ? "m" : ""}|${days}|${until}|${v.ig_user_id}|${v.access_token.slice(-6)}`, async () => {
    const host = v.access_token.startsWith("IG") ? "https://graph.instagram.com/v23.0" : "https://graph.facebook.com/v23.0";
    const get = async (path, params = {}) => {
      const q = new URLSearchParams({ ...params, access_token: v.access_token });
      const res = await fetchImpl(`${host}/${path}?${q}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.error) throw new Error(body.error?.message || `Instagram answered HTTP ${res.status}`);
      return body;
    };
    const { since, end } = rangeOf(days, until);
    try {
      // The saved ID may be the Instagram account itself, or (a common mix-up) a Facebook Page ID or the app ID.
      // Find the Instagram account: the ID as given, then a Page's linked account, then the token's own account.
      const FIELDS = { fields: "id,username,name,followers_count,follows_count,media_count" };
      const resolve = async () => {
        try { return await get(v.ig_user_id, FIELDS); } catch (first) {
          const tries = [
            async () => (await get(v.ig_user_id, { fields: "instagram_business_account" })).instagram_business_account?.id,
            async () => (await get("me/accounts", { fields: "instagram_business_account", limit: "50" })).data?.find((pg) => pg.instagram_business_account)?.instagram_business_account.id,
            async () => { const me = await get("me", { fields: "user_id,id" }); return me.user_id || me.id; },
          ];
          for (const t of tries) {
            const id = await t().catch(() => null);
            if (id && id !== v.ig_user_id) { const acc = await get(id, FIELDS).catch(() => null); if (acc?.username) return acc; }
          }
          throw new Error(`${first.message}. The saved "Instagram business account ID" isn't an Instagram account (it may be the app ID or a Facebook Page ID), and no Instagram account linked to this token was found. In Settings → Integrations → Instagram, use the Instagram account's ID, and a token with the instagram_basic, instagram_manage_insights and pages_show_list permissions.`);
        }
      };
      const account = await resolve();
      v.ig_user_id = account.id;
      // Posts newest first; stop paging once past the start of the range.
      const posts = [];
      let next = null, page = 0;
      do {
        const body = next ? await (async () => { const r = await fetchImpl(next); const b = await r.json(); if (!r.ok || b.error) throw new Error(b.error?.message || `HTTP ${r.status}`); return b; })()
          : await get(`${v.ig_user_id}/media`, { fields: `id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count${media ? ",media_url,thumbnail_url" : ""}`, limit: "50" });
        for (const m of body.data || []) if (new Date(m.timestamp) <= end) posts.push(m);
        const last = body.data?.[body.data.length - 1];
        next = last && new Date(last.timestamp) >= since ? body.paging?.next : null;
      } while (next && ++page < 10);
      const inRange = posts.filter((m) => new Date(m.timestamp) >= since);
      // Per-post reach, views, saves and shares (some post types don't have every metric, so fall back to fewer).
      // Meta's refusal is kept (not hidden) so the page can say why reach or views are missing.
      let postErr = "", dailyErr = "";
      const insight = async (m) => {
        for (const metric of ["reach,views,saved,shares", "reach,saved,shares", "reach"]) {
          try { const b = await get(`${m.id}/insights`, { metric }); return Object.fromEntries((b.data || []).map((x) => [x.name, x.values?.[0]?.value ?? x.total_value?.value ?? 0])); }
          catch (e) { postErr = postErr || e.message; }
        }
        return {};
      };
      const stats = [];
      if (media) stats.push(...inRange.map(() => ({})));
      else for (let i = 0; i < inRange.length; i += 10) stats.push(...(await Promise.all(inRange.slice(i, i + 10).map(insight))));
      // Account reach per day (Meta allows 30 days per request; go back at most a year).
      const daily = [];
      for (let to = end, n = 0; !media && to > since && n < 13; n++) {
        const from = new Date(Math.max(since.getTime(), to.getTime() - 30 * 864e5));
        const q = { metric: "reach", period: "day", since: String(Math.floor(from / 1000)), until: String(Math.floor(to / 1000) - 1) };
        let b = null;
        for (const extra of [{}, { metric_type: "time_series" }]) {
          try { b = await get(`${v.ig_user_id}/insights`, { ...q, ...extra }); break; } catch (e) { dailyErr = dailyErr || e.message; }
        }
        if (!b) break;
        dailyErr = "";
        for (const x of b.data?.[0]?.values || []) daily.push({ day: String(x.end_time).slice(0, 10), reach: x.value || 0 });
        to = from;
      }
      return {
        connected: true,
        account: { username: account.username, name: account.name || "", followers: account.followers_count ?? null, following: account.follows_count ?? null, posts: account.media_count ?? null, url: `https://www.instagram.com/${account.username}/` },
        posts: inRange.map((m, i) => ({
          id: m.id, at: m.timestamp, text: m.caption || "", url: m.permalink, type: m.media_product_type === "REELS" ? "Reel" : { CAROUSEL_ALBUM: "Carousel", VIDEO: "Video", IMAGE: "Photo" }[m.media_type] || m.media_type,
          likes: m.like_count || 0, comments: m.comments_count || 0, reach: stats[i].reach ?? null, views: stats[i].views ?? null, saves: stats[i].saved ?? null, shares: stats[i].shares ?? null,
          ...(media ? { picture: m.thumbnail_url || m.media_url || null } : {}),
        })),
        post_insights_error: stats.some((x) => Object.keys(x).length) ? "" : postErr, daily_error: dailyErr,
        daily: [...new Map(daily.map((d) => [d.day, d])).values()].sort((a, b) => a.day.localeCompare(b.day)),
      };
    } catch (err) {
      return { connected: true, error: err.message };
    }
  }, fresh);
}

// ---------- X ----------
// OAuth 1.0a signature (HMAC-SHA1), for the account's own keys.
const pct = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
export function oauth1Header(method, url, params, { api_key, api_secret, access_token, access_token_secret }, { nonce = crypto.randomBytes(16).toString("hex"), ts = Math.floor(Date.now() / 1000) } = {}) {
  const o = { oauth_consumer_key: api_key, oauth_nonce: nonce, oauth_signature_method: "HMAC-SHA1", oauth_timestamp: String(ts), oauth_token: access_token, oauth_version: "1.0" };
  const all = { ...params, ...o };
  const base = [method.toUpperCase(), pct(url), pct(Object.keys(all).sort().map((k) => `${pct(k)}=${pct(all[k])}`).join("&"))].join("&");
  const sig = crypto.createHmac("sha1", `${pct(api_secret)}&${pct(access_token_secret)}`).update(base).digest("base64");
  return "OAuth " + Object.entries({ ...o, oauth_signature: sig }).map(([k, val]) => `${pct(k)}="${pct(val)}"`).join(", ");
}

// accountOnly: just the account's numbers (the sync job's follower count).
export async function xStats({ store }, { days = 30, until = "", fetchImpl = fetch, fresh = false, accountOnly = false } = {}) {
  const v = await keys(store, "x");
  const handle = String(v.username || "").replace(/^@/, "").trim();
  if (!handle || !v.bearer_token) return { connected: false };
  return cached(`x|${accountOnly ? "a" : ""}|${days}|${until}|${handle}|${v.bearer_token.slice(-6)}`, async () => {
    const API = "https://api.x.com/2";
    const user = Boolean(v.api_key && v.api_secret && v.access_token && v.access_token_secret);
    const get = async (path, params, asUser = false) => {
      const url = `${API}/${path}`, q = new URLSearchParams(params);
      const auth = asUser ? oauth1Header("GET", url, params, v) : `Bearer ${decodeURIComponent(v.bearer_token)}`;
      const res = await fetchImpl(`${url}?${q}`, { headers: { Authorization: auth } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || body.title || body.errors?.[0]?.message || `X answered HTTP ${res.status}`);
      return body;
    };
    const { since, end } = rangeOf(days, until);
    try {
      const me = (await get(`users/by/username/${encodeURIComponent(handle)}`, { "user.fields": "public_metrics,name" })).data;
      if (!me) throw new Error(`X has no account @${handle}.`);
      // Posts in the range (X keeps the latest 3,200 in this list), retweets and replies left out.
      const posts = [];
      let token = "", page = 0;
      if (!accountOnly) do {
        const p = { max_results: "100", exclude: "retweets,replies", "tweet.fields": "created_at,public_metrics", start_time: since.toISOString(), end_time: new Date(Math.min(end.getTime(), Date.now() - 15e3)).toISOString() };
        if (token) p.pagination_token = token;
        const b = await get(`users/${me.id}/tweets`, p);
        posts.push(...(b.data || []));
        token = b.meta?.next_token || "";
      } while (token && ++page < 8);
      // Link and profile clicks: only with the account's own keys, and only for the last 30 days.
      const clicks = new Map();
      let clicksNote = user ? "" : "Add the API key, API key secret, access token and access token secret in Settings → Integrations → X to see link clicks.";
      if (user) {
        const recent = posts.filter((t) => Date.now() - Date.parse(t.created_at) < 29 * 864e5).map((t) => t.id);
        try {
          for (let i = 0; i < recent.length; i += 100) {
            const b = await get("tweets", { ids: recent.slice(i, i + 100).join(","), "tweet.fields": "non_public_metrics" }, true);
            for (const t of b.data || []) clicks.set(t.id, t.non_public_metrics || {});
          }
        } catch (err) { clicksNote = `Link clicks unavailable: ${err.message}`; }
      }
      const m = me.public_metrics || {};
      return {
        connected: true, clicks: user && !clicksNote, clicks_note: clicksNote,
        account: { username: me.username, name: me.name, followers: m.followers_count ?? null, following: m.following_count ?? null, posts: m.tweet_count ?? null, url: `https://x.com/${me.username}` },
        posts: posts.map((t) => {
          const p = t.public_metrics || {}, c = clicks.get(t.id);
          return { id: t.id, at: t.created_at, text: t.text || "", url: `https://x.com/${me.username}/status/${t.id}`,
            views: p.impression_count ?? null, likes: p.like_count || 0, reposts: p.retweet_count || 0, replies: p.reply_count || 0, quotes: p.quote_count || 0, bookmarks: p.bookmark_count || 0,
            link_clicks: c ? c.url_link_clicks ?? 0 : null, profile_clicks: c ? c.user_profile_clicks ?? 0 : null };
        }),
      };
    } catch (err) {
      return { connected: true, error: err.message };
    }
  }, fresh);
}
