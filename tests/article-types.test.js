// Article types (stage 1: study): required fields, skip rules, raw data links and raw data uploads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTyped, checkPublicUrl, TypeError400, typedMarkdown } from "../lib/article-types.js";
import { scanData, uploadDataFile } from "../lib/data-files.js";
import { SAMPLES } from "../lib/article-samples.js";
import { editRules } from "../lib/article-types.js";
import { articlePage } from "../lib/render.js";

const RAW = "https://www.agentized.com/media/data/mark/00000000-0000-0000-0000-000000000000/sample.csv";
const store = { async readBinary(p) { return p === "data/mark/00000000-0000-0000-0000-000000000000/sample.csv" ? Buffer.from("a,b\n1,2") : null; } };
const fields = () => {
  const f = structuredClone(SAMPLES.study.type_fields);
  f.figures = f.figures.map((g, i) => ({ ...g, image_url: `https://www.agentized.com/media/images/mark/fig${i + 1}.png` }));
  return f;
};
const base = { title: SAMPLES.study.title, summary: SAMPLES.study.summary };
const run = (over = {}, ctx = { store }) => checkTyped({ article_type: "study", type_fields: fields(), skipped_sections: [], ...over }, base, ctx);
const rejects = async (p, re) => { await assert.rejects(p, (e) => { assert.ok(e instanceof TypeError400, e.message); assert.match(e.message, re); return true; }); };

test("a complete study passes and builds its Markdown", async () => {
  const r = await run();
  assert.equal(r.typed.article_type, "study");
  const md = typedMarkdown({ ...base, slug: "s", ...r.typed }, "2027-01-15T00:00:00Z");
  for (const re of [/Appendix D/i, /Suggested citation/i, /Raw data/i]) assert.match(md, re);
});

test("no type: old articles still edit; new articles must have one; unknown types are refused", async () => {
  const r = await checkTyped({}, base);
  assert.equal(r.typed, null);
  await rejects(checkTyped({}, base, {}, { requireType: true }), /article_type is required/);
  await rejects(checkTyped({ article_type: "essay" }, base), /must be one of/);
});

test("a missing required field is refused, and the error names it", async () => {
  for (const k of ["research_question", "method", "limitations", "funded_by", "conflicts", "suggested_citation", "raw_data_url", "counting_method"]) {
    const f = fields(); delete f[k];
    await rejects(run({ type_fields: f }), new RegExp(k));
  }
  const f = fields(); f.figures = f.figures.slice(0, 1);
  await rejects(run({ type_fields: f }), /figures/);
  const g = fields(); g.figures[1].usage_basis = "own_work"; g.figures[1].made_from = [];
  await rejects(run({ type_fields: g }), /figures\[1\]\.made_from/);
});

test("skips: a fill-or-skip section can be skipped with a reason; method, limits and disclosures never can", async () => {
  const f = fields(); delete f.collection;
  await rejects(run({ type_fields: f }), /collection/);
  const ok = await run({ type_fields: f, skipped_sections: [{ section: "appendix_c", reason: "Nothing beyond the dates and services to report." }] });
  assert.deepEqual(ok.typed.skipped_sections.map((x) => x.section), ["appendix_c"]);
  await rejects(run({ type_fields: f, skipped_sections: [{ section: "appendix_c", reason: "short" }] }), /reason/);
  await rejects(run({ skipped_sections: [{ section: "appendix_d", reason: "We would rather not say who paid for this." }] }), /can never be skipped/);
  await rejects(run({ skipped_sections: [{ section: "nope", reason: "Not a real section, should be refused." }] }), /isn't a study section/);
});

test("raw_data_url: own uploads are checked in storage; private, internal and non-https links are blocked", async () => {
  await rejects(run({ type_fields: { ...fields(), raw_data_url: RAW.replace("sample", "missing") } }), /no file was uploaded/);
  const noFetch = async () => { throw new Error("must not fetch"); };
  const lookup = (ips) => async () => ips.map((address) => ({ address }));
  for (const [url, ips] of [["https://10.0.0.5/x.csv", null], ["https://169.254.169.254/latest", null], ["https://[::1]/x", null],
    ["https://evil.example/x.csv", ["192.168.1.4"]], ["https://evil.example/x.csv", ["8.8.8.8", "127.0.0.1"]], ["https://foo.internal/x", ["8.8.8.8"]]]) {
    const r = await checkPublicUrl(url, { fetchImpl: noFetch, lookup: lookup(ips || []) });
    assert.equal(r.ok, false, url);
    assert.match(r.reason, /private or internal/, url);
  }
  assert.match((await checkPublicUrl("http://example.com/x.csv", { fetchImpl: noFetch })).reason, /https/);
  assert.match((await checkPublicUrl("https://example.com:8443/x", { fetchImpl: noFetch })).reason, /port/);
  assert.match((await checkPublicUrl("https://u:p@example.com/x", { fetchImpl: noFetch })).reason, /username/);
  // A public link that redirects to a private address is blocked at the redirect.
  const hops = { "https://data.example/x.csv": "https://inside.example/x.csv" };
  const fetchImpl = async (u) => new Response(null, { status: 302, headers: { location: hops[u] } });
  const dns = async (h) => [{ address: h === "inside.example" ? "10.1.1.1" : "93.184.216.34" }];
  assert.match((await checkPublicUrl("https://data.example/x.csv", { fetchImpl, lookup: dns })).reason, /private or internal/);
  // Too many redirects.
  const loop = async (u) => new Response(null, { status: 302, headers: { location: u + "x" } });
  assert.match((await checkPublicUrl("https://data.example/a", { fetchImpl: loop, lookup: dns })).reason, /more than 3/);
  // A good public link.
  assert.equal((await checkPublicUrl("https://data.example/ok.csv", { fetchImpl: async () => new Response("a,b"), lookup: dns })).ok, true);
});

test("raw data uploads: keys rejected, emails and phone numbers warned, size and type limits", async () => {
  assert.throws(() => scanData("name,key\nbot,sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789"), /line 2/);
  assert.throws(() => scanData("x\nAKIAABCDEFGHIJKLMNOP"), /looks like/);
  assert.throws(() => scanData('{"k":"agz_Abcdefghijklmnopqrstuvwxyz012345"}'), /looks like/);
  const w = scanData("who,phone\nann@example.com,(555) 123-4567");
  assert.match(w.join(" "), /email/);
  assert.match(w.join(" "), /phone/);
  assert.deepEqual(scanData("assistant,first_firm\nChatGPT,Acme"), []);

  const files = new Map();
  const mem = { async list(p) { return [...files.keys()].filter((k) => k.startsWith(p)).map((k) => ({ pathname: k, uploadedAt: new Date() })); },
    async writeFile(p, buf) { files.set(p, buf); return `https://www.agentized.com/media/${p}`; } };
  const env = { AUTHOR_MARK_EMAIL: "mark@example.com", AUTHOR_MARK_NAME: "Mark Fidelman" };
  const up = await uploadDataFile({ author_first_name: "Mark", filename: "results.csv", text: "assistant,first_firm\nChatGPT,Acme" }, { store: mem, env });
  assert.match(up.url, /^https:\/\/www\.agentized\.com\/media\/data\/mark\/[0-9a-f-]{36}\/results\.csv$/);
  await assert.rejects(uploadDataFile({ author_first_name: "Mark", filename: "x.exe", text: "a" }, { store: mem, env }), /filename must end/);
  await assert.rejects(uploadDataFile({ author_first_name: "Mark", filename: "x.json", text: "{bad" }, { store: mem, env }), /valid JSON/);
  await assert.rejects(uploadDataFile({ author_first_name: "Mark", filename: "x.csv", text: "a".repeat(3 * 1024 * 1024 + 1) }, { store: mem, env }), /3 MB/);
  await assert.rejects(uploadDataFile({ author_first_name: "Mark", filename: "x.csv", text: "k\nsk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789" }, { store: mem, env }), /looks like/);
});

// ---------- the other types ----------
const NOW = Date.parse("2027-01-16T12:00:00Z");
const https = (t) => { const f = structuredClone(SAMPLES[t].type_fields); return f; };
const fixImgs = (f) => { for (const k of ["images", "figures"]) if (f[k]) f[k] = f[k].map((g, i) => ({ ...g, image_url: `https://www.agentized.com/media/images/mark/${k}${i}.png` })); if (f.diagram) f.diagram = { ...f.diagram, image_url: "https://www.agentized.com/media/images/mark/d.png" }; return f; };
const tcheck = (t, tf, extra = {}) => checkTyped({ article_type: t, type_fields: tf, ...extra }, { title: "A title", summary: "A one-line summary." }, { now: NOW });

test("every sample passes its own type check (with real image links)", async () => {
  for (const t of ["news", "ranking", "guide", "blog", "sponsored"]) {
    const r = await tcheck(t, fixImgs(https(t)));
    assert.equal(r.typed.article_type, t, t);
  }
});

test("news: original source, 2 independent outlets, sourced image, image rules, age warning, update_note", async () => {
  const f = fixImgs(https("news"));
  await rejects(tcheck("news", { ...f, primary_sources: [] }), /primary_sources/);
  const ok = await tcheck("news", { ...f, primary_sources: [], no_primary_reason: "The company has not posted anything; only the outlets have it." });
  assert.match(ok.typed.type_fields.no_primary_reason, /company/);
  await rejects(tcheck("news", { ...f, secondary_sources: [{ title: "A", url: "https://a.example/1" }, { title: "A2", url: "https://news.a.example/2" }] }), /independent/);
  await rejects(tcheck("news", { ...f, images: f.images.map((g) => ({ ...g, usage_basis: "own_work", kind: "chart", reason: "We drew the timeline ourselves.", made_from: ["https://example.com/x"] })) }), /at least 1 from a source/);
  await rejects(tcheck("news", { ...f, images: [{ ...f.images[0], credit: "", source_url: "" }, f.images[1]] }), /images\[0\]\.source_url/);
  await rejects(tcheck("news", { ...f, images: [f.images[0], { ...f.images[1], kind: "photo" }] }), /chart, diagram, map or screenshot/);
  await rejects(tcheck("news", { ...f, unconfirmed: [] }), /unconfirmed/);
  await rejects(tcheck("news", f, { skipped_sections: [{ section: "unconfirmed", reason: "Nothing to say about this part at all." }] }), /can never be skipped/);
  assert.match((await tcheck("news", { ...f, event_date: "2027-01-01" })).warnings.join(" "), /15 days ago/);
  const cur = { article_type: "news", type_fields: f, updates: [] }, next = { article_type: "news", type_fields: { ...f, background: "New." } };
  assert.match(editRules(cur, next, {}, NOW).blocks.join(" "), /update_note/);
  const r = editRules(cur, next, { update_note: "Added background." }, NOW);
  assert.deepEqual(r.blocks, []);
  assert.equal(next.updates[0].note, "Added background.");
});

test("ranking: every entry needs a con; tests need a study or data; paid entries; price changes need a new date", async () => {
  const f = https("ranking");
  await rejects(tcheck("ranking", { ...f, entries: f.entries.map((x, i) => (i ? x : { ...x, con: "" })) }), /entries\[0\]\.con/);
  await rejects(tcheck("ranking", { ...f, selection_method: "We asked ChatGPT the same 20 questions about each tool and counted answers." }), /linked_study or raw_data_url/);
  await rejects(tcheck("ranking", { ...f, entries: [...f.entries, { ...f.entries[0], name: "Agentized", url: "https://www.agentized.com" }] }), /agentized_included/);
  await rejects(tcheck("ranking", f, { skipped_sections: [{ section: "disclosure", reason: "We would rather not say anything." }] }), /can never be skipped/);
  const html = articlePage({ ...SAMPLES.ranking, body_markdown: "" });
  assert.match(html, /rel="sponsored noopener"/);
  assert.match(html, /Sponsored entries are not ranked/);
  assert.match(articlePage({ ...SAMPLES.ranking, body_markdown: "", type_fields: { ...f, agentized_included: true } }), /Agentized publishes this guide and is on the list/);
  const moved = { ...f, entries: f.entries.map((x, i) => (i ? x : { ...x, price: "$109/month" })) };
  assert.match(editRules({ article_type: "ranking", type_fields: f }, { article_type: "ranking", type_fields: moved }, {}).blocks.join(" "), /prices_checked_date/);
  assert.deepEqual(editRules({ article_type: "ranking", type_fields: f }, { article_type: "ranking", type_fields: { ...moved, prices_checked_date: "2027-01-20" } }, {}).blocks, []);
});

test("guide, blog, sponsored: required fields; opinion label; sponsored bar, rel=sponsored and no type switch when paid", async () => {
  const g = fixImgs(https("guide"));
  await rejects(tcheck("guide", { ...g, diagram: null }), /diagram/);
  await rejects(tcheck("guide", { ...g, key_parts: g.steps }), /not both/);
  await rejects(tcheck("guide", { ...g, last_checked_date: "" }), /last_checked_date/);
  await rejects(tcheck("blog", { main_point: "x" }), /main_point.*is_opinion/);
  await rejects(tcheck("sponsored", { ...https("sponsored"), reviewed_by: "" }), /reviewed_by/);
  assert.match(articlePage(SAMPLES.blog), /class="ty-kicker op">Opinion/);
  const sp = articlePage(SAMPLES.sponsored);
  assert.match(sp, /<title>Sponsored: /);
  assert.match(sp, /class="ty-bar"/);
  assert.match(sp, /<a href="https:\/\/sponsor\.example\/product" rel="sponsored noopener"[^>]*>/);
  assert.match(editRules(SAMPLES.sponsored, { article_type: "blog", type_fields: {} }, {}).blocks.join(" "), /paid sponsored article/);
  assert.equal(editRules(SAMPLES.sponsored, SAMPLES.sponsored, {}).needsPerson, true);
  assert.match(articlePage({ ...SAMPLES.guide, body_markdown: "" }), /class="ty-toc steps"/);
  assert.match(articlePage({ ...SAMPLES.news, body_markdown: "" }), /"@type": "NewsArticle"/);
});
