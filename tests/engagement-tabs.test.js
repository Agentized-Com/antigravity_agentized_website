// Engagement tabs: every tab on the dashboard has an MCP tool with the same permission, and the page indexing check
// saves a day's results and reads them back for the graph.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import { ENGAGEMENT_TABS } from "../lib/engagement-tabs.js";
import { checkIndexing, indexingSummary } from "../lib/search-console.js";

test("every Engagement tab in the dashboard is in lib/engagement-tabs.js, with an MCP tool", async () => {
  process.env.SITE_URL ||= "https://www.agentized.com";
  const app = readFileSync(new URL("../admin-app.js", import.meta.url), "utf8");
  const line = app.split("\n").find((l) => l.includes("const tabs = [[\"web\""));
  assert.ok(line, "couldn't find the Engagement tab list in admin-app.js");
  const ids = [...line.matchAll(/\["(\w+)", "[^"]+"\]/g)].map((m) => m[1]);
  assert.deepEqual(ids.sort(), ENGAGEMENT_TABS.map((t) => t.id).sort(), "a dashboard Engagement tab is missing from lib/engagement-tabs.js (add it there so it gets an MCP tool)");
  const { TOOLS, TOOL_PERM } = await import("../api/mcp.js");
  for (const t of ENGAGEMENT_TABS) {
    assert.ok(TOOLS.some((x) => x.name === t.tool), `no MCP tool ${t.tool}`);
    assert.equal(TOOL_PERM[t.tool], t.perm);
  }
  assert.ok(TOOLS.some((x) => x.name === "get_all_engagement"));
});

test("page indexing: checks every sitemap page, saves the day and reads it back", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const KEY = JSON.stringify({ client_email: "gsc@test.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
  const recs = new Map([["admin/integrations/google_search_console.json", { values: { site_url: "sc-domain:agentized.com", service_account_json: KEY } }]]);
  const store = { readRecord: async (p) => recs.get(p) ?? null, writeRecord: async (p, v) => void recs.set(p, v) };
  const fetchImpl = async (url, init = {}) => {
    if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }));
    if (url.endsWith("/sitemap.xml")) return new Response("<urlset><url><loc>https://www.agentized.com/</loc></url><url><loc>https://www.agentized.com/faq</loc></url></urlset>");
    if (url.endsWith("/articles-sitemap.xml")) return new Response("<urlset><url><loc>https://www.agentized.com/articles/a</loc></url></urlset>");
    if (url.includes("searchAnalytics")) return new Response(JSON.stringify({ rows: [{ keys: ["https://www.agentized.com/old"] }] }));
    const u = JSON.parse(init.body).inspectionUrl;
    const r = u.endsWith("/faq") ? { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed" }
      : u.endsWith("/old") ? { verdict: "NEUTRAL", coverageState: "Page with redirect" } : { verdict: "PASS", coverageState: "Submitted and indexed" };
    return new Response(JSON.stringify({ inspectionResult: { indexStatusResult: r } }));
  };
  const r = await checkIndexing({ store }, { now: Date.parse("2026-12-30T10:00:00Z"), fetchImpl });
  assert.equal(r.pages_checked, 4);
  assert.equal(r.indexed, 2);
  assert.equal(r.not_indexed, 2);
  assert.deepEqual(r.reasons, { "Crawled - currently not indexed": 1, "Page with redirect": 1 });
  const s = await indexingSummary({ store });
  assert.equal(s.checked, true);
  assert.deepEqual(s.history, { "2026-12-30": { indexed: 2, not_indexed: 2 } });
  assert.equal(s.pages.find((p) => p.url.endsWith("/old")).in_sitemap, false);
});
