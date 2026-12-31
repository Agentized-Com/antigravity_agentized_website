// The tabs of Marketing → Engagement, in one place. The dashboard's API ops (api/admin.js) and the MCP tools
// (api/mcp.js) both load their data from here, so the MCP tools return exactly what each tab shows: any metric added
// to a tab's loader is in its MCP tool automatically. tests/engagement-tabs.test.js fails if the dashboard gets a tab
// that isn't listed here.
import { engagement } from "./engagement.js";
import { trackStats } from "./track.js";
import { webAnalytics, webSources } from "./vercel-analytics.js";
import { indexingSummary, searchConsole } from "./search-console.js";

const clampDays = (d, max = 3650) => Math.min(Math.max(Number(d) || 90, 1), max);

export const ENGAGEMENT_TABS = [
  { id: "web", name: "Site analytics", tool: "get_site_analytics", perm: "engagement.view",
    about: "Website visits and visitors over time, top pages, referrers and countries (Vercel Web Analytics), button and link clicks, and AI crawler visits by bot and page.",
    load: async (ctx, { days, until = "" }) => {
      const d = clampDays(days);
      const [web, track] = await Promise.all([webAnalytics(ctx, { days: Math.min(d, 365) }), trackStats(ctx, { days: d, until })]);
      return { web, track };
    },
    // Shown only to people who can also see where visits come from.
    extras: [{ key: "sources", perm: "engagement.sources", about: "Page views by the site that sent each visitor, per page and over time.",
      load: (ctx, { days, until = "" }) => webSources(ctx, { days: clampDays(days, 365), until }) }] },
  { id: "site", name: "Frontend engagement", tool: "get_frontend_engagement", perm: "engagement.view",
    about: "Newsletter signups, quiz sessions and the quiz funnel (how far people got), website form submissions and Agent Readiness requests, with the names and emails people typed.",
    load: (ctx, { days }) => engagement(ctx, { days: clampDays(days) }) },
  { id: "search", name: "Search performance", tool: "get_search_performance", perm: "engagement.search",
    about: "Google search: clicks, impressions, click-through rate and average position per day and by search, page, country and device, plus page indexing (which pages Google has indexed, and why the rest aren't).",
    load: async (ctx, { days, until = "" }) => {
      const [s, indexing] = await Promise.all([searchConsole(ctx, { days: clampDays(days), until }), indexingSummary(ctx).catch((e) => ({ checked: false, error: e.message }))]);
      return { ...s, indexing };
    } },
];
export const TAB = Object.fromEntries(ENGAGEMENT_TABS.map((t) => [t.id, t]));

// One tab's data for someone with these permissions (a Set), including the extras they may see.
export async function loadTab(ctx, tab, opts, perms) {
  const extras = (tab.extras || []).filter((x) => perms.has(x.perm));
  const [main, ...more] = await Promise.all([tab.load(ctx, opts), ...extras.map((x) => x.load(ctx, opts).catch((e) => ({ error: e.message })))]);
  return { ...main, ...Object.fromEntries(extras.map((x, i) => [x.key, more[i]])) };
}
