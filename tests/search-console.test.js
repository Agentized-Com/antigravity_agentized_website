// Google Search Console reader: signs a service-account token, asks Google once per breakdown, and reports errors plainly.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { searchConsole, parseServiceAccount } from "../lib/search-console.js";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEY = JSON.stringify({ type: "service_account", client_email: "gsc@test.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
const store = (values) => ({ readRecord: async () => (values ? { values } : null) });

test("not connected until the property and key are saved", async () => {
  assert.deepEqual(await searchConsole({ store: store(null) }), { connected: false });
  assert.deepEqual(await searchConsole({ store: store({ site_url: "sc-domain:agentized.com" }) }), { connected: false });
});

test("bad key JSON gives a plain error", () => {
  assert.throws(() => parseServiceAccount("{not json"), /valid JSON/);
  assert.throws(() => parseServiceAccount("{}"), /client_email/);
});

test("reads totals, days and breakdowns for the range", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: init.body });
    if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }));
    assert.equal(init.headers.Authorization, "Bearer tok");
    const { dimensions } = JSON.parse(init.body);
    const rows = { date: [{ keys: ["2026-12-01"], clicks: 3, impressions: 40, ctr: 0.075, position: 8.26 }],
      query: [{ keys: ["agentic ai consulting"], clicks: 2, impressions: 10, ctr: 0.2, position: 4 }] }[dimensions[0]]
      || (dimensions.length ? [] : [{ clicks: 3, impressions: 40, ctr: 0.075, position: 8.26 }]);
    return new Response(JSON.stringify({ rows }));
  };
  const r = await searchConsole({ store: store({ site_url: "sc-domain:agentized.com", service_account_json: KEY }) },
    { days: 30, until: "2026-12-26", now: Date.parse("2026-12-27"), fetchImpl });
  assert.equal(r.error, undefined);
  assert.equal(r.start, "2026-11-27");
  assert.equal(r.end, "2026-12-26");
  assert.deepEqual(r.total, { clicks: 3, impressions: 40, ctr: 0.075, position: 8.3 });
  assert.equal(r.over_time[0].key, "2026-12-01");
  assert.equal(r.queries[0].key, "agentic ai consulting");
  assert.ok(calls.some((c) => c.url.includes(encodeURIComponent("sc-domain:agentized.com"))));
  // The signed assertion is a three-part JWT.
  const assertion = new URLSearchParams(calls.find((c) => c.url.includes("oauth2")).body).get("assertion");
  assert.equal(assertion.split(".").length, 3);
});

test("a 403 says to add the service account to the property", async () => {
  const fetchImpl = async (url) => url.includes("oauth2")
    ? new Response(JSON.stringify({ access_token: "tok2", expires_in: 3600 }))
    : new Response(JSON.stringify({ error: { message: "User does not have sufficient permission." } }), { status: 403 });
  const key = KEY.replace("gsc@", "gsc2@");
  const r = await searchConsole({ store: store({ site_url: "https://www.agentized.com/", service_account_json: key }) }, { fetchImpl });
  assert.match(r.error, /Add gsc2@test\.iam\.gserviceaccount\.com as a user/);
});
