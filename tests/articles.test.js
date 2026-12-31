// End-to-end test of the articles API, the approval page, the MCP server and article pages,
// with Vercel Blob and Resend faked in memory. Run from the site root:  npm test
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";

// ---------- fakes ----------
const blobs = new Map(); // pathname -> { pathname, url, data, contentType, access, uploadedAt }
mock.module("@vercel/blob", {
  namedExports: {
    async put(pathname, body, opts) {
      if (blobs.has(pathname) && !opts.allowOverwrite) throw new Error(`blob exists: ${pathname}`);
      const host = `x.${opts.access}.blob.vercel-storage.com`;
      blobs.set(pathname, { pathname, url: `https://${host}/${pathname}`, data: Buffer.from(body), contentType: opts.contentType, access: opts.access, uploadedAt: new Date() });
      return { pathname, url: `https://${host}/${pathname}` };
    },
    async list({ prefix = "" } = {}) {
      return { blobs: [...blobs.values()].filter((b) => b.pathname.startsWith(prefix)).map(({ data, ...b }) => b), hasMore: false };
    },
    async get(pathname, { access }) {
      const b = blobs.get(pathname);
      if (!b || b.access !== access) return null;
      return { statusCode: 200, stream: new Response(b.data).body, blob: { pathname, contentType: b.contentType } };
    },
    async del(url) { for (const [k, b] of blobs) if (b.url === url) blobs.delete(k); },
  },
});

const emails = [], pings = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  if (String(url) === "https://api.resend.com/emails") { const b = JSON.parse(init.body), to = b.to[0], last = emails.at(-1);
    // The mailer sends one recipient per request; group a multi-recipient send back into one email.
    if (last && last.subject === b.subject && last.text === b.text && !last.to.includes(to)) last.to.push(to); else emails.push({ ...b, to: [to] }); return new Response(JSON.stringify({ id: "e1" })); }
  if (String(url) === "https://api.indexnow.org/indexnow") { pings.push(JSON.parse(init.body)); return new Response(null, { status: 202 }); }
  return new Response("not found", { status: 404 });
};

Object.assign(process.env, {
  AUTHOR_MARK_EMAIL: "mark@example.com", AUTHOR_MARK_NAME: "Mark Fidelman",
  RESEND_API_KEY: "re_test", MAIL_FROM: "Agentized <publish@agentized.com>",
});

const SITE = "https://www.agentized.com";
// Every new article needs a type. Older tests here send plain articles, so they go in as blog posts.
const BLOG = { article_type: "blog", type_fields: { main_point: "The main point of this test article, in a sentence.", is_opinion: "no", takeaway: "What to remember." } };
const typed = (b) => (b && typeof b === "object" && b.title && b.author_first_name && !b.article_type && !b.slug ? { ...BLOG, ...b } : b);
const withType = (path, body) => {
  if (!body || typeof body !== "object") return body;
  if (path === "/api/articles" && body.title) return typed(body);
  if (path === "/api/mcp" && body.params?.name === "submit_article") return { ...body, params: { ...body.params, arguments: typed(body.params.arguments) } };
  return body;
};
const req = (path, { method = "GET", body } = {}) => (body = withType(path, body), new Request(`${SITE}${path}`, {
  method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" },
}));
const form = (fields) => new Request(`${SITE}/api/approve`, { method: "POST", body: new URLSearchParams(fields) });
const call = async (mod, r) => { const res = await mod.default.fetch(r); const text = await res.text(); let json; try { json = JSON.parse(text); } catch {} return { status: res.status, json, text, headers: res.headers }; };

let images, articles, approve, submissions, page, mcp, sitemap, media, del;
before(async () => {
  images = await import("../api/images.js");
  articles = await import("../api/articles.js");
  approve = await import("../api/approve.js");
  submissions = await import("../api/submissions.js");
  page = await import("../api/article-page.js");
  mcp = await import("../api/mcp.js");
  sitemap = await import("../api/articles-sitemap.js");
  media = await import("../api/media.js");
  del = await import("../api/delete.js");
});
after(() => { globalThis.fetch = realFetch; });

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const TITLE = "What Mid-Size Companies Get Wrong About AI Agents";
const BODY = "## The short version\n\nMost teams automate the wrong task first.\n\n<script>alert('x')</script>\n\n![chart](IMG)\n\n- Pick one workflow\n- Set a baseline\n\n[Read the scorecard](/scorecard) and [an outside link](https://example.com).";
const linkFrom = (email) => new URL(email.text.match(/Review and publish: (\S+)/)[1]);
const paramsFrom = (u) => ({ a: u.searchParams.get("a"), d: u.searchParams.get("d"), t: u.searchParams.get("t") });

test("submit → email with button → preview (changes nothing) → Publish → live", async () => {
  assert.equal((await call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Zed", title: TITLE, summary: "x", body_markdown: BODY } }))).status, 403);

  const bad = await call(images, req("/api/images", { method: "POST", body: { author_first_name: "Mark", data_base64: Buffer.from("not an image").toString("base64") } }));
  assert.equal(bad.status, 415);
  const img = await call(images, req("/api/images", { method: "POST", body: { author_first_name: "Mark", data_base64: `data:image/png;base64,${PNG}`, alt: "A [chart]" } }));
  assert.equal(img.status, 201, img.text);
  assert.match(img.json.url, /^https:\/\/www\.agentized\.com\/media\/images\/mark\/[a-f0-9-]+\.png$/);
  const imgPath = img.json.url.replace(`${SITE}/media/`, "");
  const m = await media.default.fetch(new Request(`${SITE}/api/media?path=${imgPath}`));
  assert.equal(m.status, 200);
  assert.equal(m.headers.get("content-type"), "image/png");
  assert.equal((await media.default.fetch(new Request(`${SITE}/api/media?path=drafts/MARK/x.json`))).status, 404, "only images are served");

  const sub = await call(articles, req("/api/articles", { method: "POST", body: {
    author_first_name: "mark", title: `  ${TITLE} `, summary: "Pick one workflow first.",
    body_markdown: BODY.replace("IMG", img.json.url), cover_image_url: img.json.url, tags: ["AI agents"] } }));
  assert.equal(sub.status, 202, sub.text);
  assert.equal(sub.json.status, "awaiting_approval");
  assert.equal(sub.json.sent_to, "m***@example.com");
  assert.ok([...blobs.values()].every((b) => b.access === "private"), "everything is stored privately");

  const email = emails.at(-1);
  assert.equal(email.to[0], "mark@example.com");
  assert.match(email.html, /Review and publish<\/a>/, "email has a button");
  assert.match(email.html, new RegExp(TITLE));
  assert.match(email.text, /no more than 5 requests can be waiting/);
  const link = linkFrom(email);
  assert.equal(link.origin + link.pathname, `${SITE}/approve`);
  assert.ok(!JSON.stringify([...blobs.values()].map((b) => b.data.toString())).includes(link.searchParams.get("t")), "the token itself is not stored");

  // Opening the preview publishes nothing, and shows the article with Publish / Don't publish.
  const prev = await call(approve, new Request(link));
  assert.equal(prev.status, 200);
  assert.match(prev.text, /Preview — not published yet/);
  assert.match(prev.text, /<button type="submit" class="btn btn-primary">Publish<\/button>/);
  assert.match(prev.text, /Don't publish/);
  assert.match(prev.text, /<h2>The short version<\/h2>/);
  assert.match(prev.text, /noindex/);
  assert.match(prev.text, /href="\/style\.css/, "asset paths are absolute");
  assert.equal((await call(articles, req("/api/articles"))).json.articles.length, 0, "nothing published by opening the link");

  const st = await call(submissions, req(`/api/submissions?author_first_name=Mark&draft_id=${sub.json.draft_id}`));
  assert.equal(st.json.status, "awaiting_approval");

  // Wrong token is refused.
  const p = paramsFrom(link);
  assert.equal((await call(approve, form({ ...p, t: "wrong", action: "publish" }))).status, 404);

  // Click Publish → redirect to the live article.
  const pub = await approve.default.fetch(form({ ...p, action: "publish" }));
  assert.equal(pub.status, 303);
  assert.equal(pub.headers.get("location"), `${SITE}/articles/what-mid-size-companies-get-wrong-about-ai-agents`);

  const again = await call(approve, form({ ...p, action: "publish" }));
  assert.match(again.text, /Already published/, "the link works once");
  const done = await call(submissions, req(`/api/submissions?author_first_name=Mark&draft_id=${sub.json.draft_id}`));
  assert.equal(done.json.status, "published");
  assert.equal(done.json.url, `${SITE}/articles/what-mid-size-companies-get-wrong-about-ai-agents`);
});

test("live article page, list and sitemap", async () => {
  const list = await call(articles, req("/api/articles"));
  assert.equal(list.json.articles.length, 1);
  assert.equal(list.json.articles[0].author.name, "Mark Fidelman");
  assert.equal(list.json.articles[0].body_markdown, undefined, "list omits bodies");

  const html = await call(page, req("/api/article-page?slug=what-mid-size-companies-get-wrong-about-ai-agents"));
  assert.equal(html.status, 200);
  assert.match(html.text, /<title>What Mid-Size Companies Get Wrong About AI Agents \| Agentized<\/title>/);
  assert.match(html.text, /href="\/style\.css\?v=\d+"/, "stylesheet path is absolute");
  assert.match(html.text, /src="\/script\.js\?v=\d+"/, "script path is absolute");
  assert.ok(!html.text.includes("<script>alert"), "raw HTML from markdown must not run");
  assert.match(html.text, /<img src="https:\/\/www\.agentized\.com\/media\/images\/mark\/[^"]+\.png" alt="chart" loading="lazy">/);
  assert.match(html.text, /<a href="\/scorecard">Read the scorecard<\/a>/);
  assert.match(html.text, /By <b>Mark Fidelman<\/b>/);
  assert.equal((await call(page, req("/api/article-page?slug=missing"))).status, 404);

  const sm = await call(sitemap, req("/api/articles-sitemap"));
  assert.match(sm.text, /<loc>https:\/\/www\.agentized\.com\/articles\/what-mid-size-companies-get-wrong-about-ai-agents<\/loc>/);
});

test("Don't publish declines the draft", async () => {
  const sub = await call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Mark", title: "An article Mark declines", summary: "x", body_markdown: "y".repeat(80) } }));
  const p = paramsFrom(linkFrom(emails.at(-1)));
  const res = await call(approve, form({ ...p, action: "decline" }));
  assert.match(res.text, /Not published/);
  assert.match((await call(approve, form({ ...p, action: "publish" }))).text, /declined/);
  assert.equal((await call(submissions, req(`/api/submissions?author_first_name=Mark&draft_id=${sub.json.draft_id}`))).json.status, "rejected");
  assert.equal((await call(articles, req("/api/articles"))).json.articles.length, 1);
});

test("MCP: handshake, tools, submit and publish; duplicate titles get new slugs", async () => {
  const rpc = (body) => call(mcp, req("/api/mcp", { method: "POST", body }));
  const init = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(init.json.result.protocolVersion, "2025-06-18");
  assert.match(init.json.result.instructions, /submit_article/);
  assert.equal((await mcp.default.fetch(req("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", method: "notifications/initialized" } }))).status, 202);

  const tools = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(tools.json.result.tools.map((t) => t.name), ["get_writing_guidelines", "upload_image", "upload_data_file", "submit_article", "submit_presentation", "get_submission", "edit_article", "reset_agent_key", "request_delete_article", "list_articles", "set_article_types", "get_article", "list_product_tracker", "add_product_tracker_item", "update_product_tracker_item", "list_leads", "get_lead", "add_lead", "update_lead", "move_lead", "delete_lead", "add_lead_note", "add_lead_document", "import_leads", "create_customer_from_lead", "get_site_analytics", "get_frontend_engagement", "get_search_performance", "get_all_engagement"]);
  const g = await rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "get_writing_guidelines", arguments: {} } });
  assert.match(g.json.result.structuredContent.guidelines, /## 1\. Sources and facts/);

  const tool = (id, name, args) => rpc({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  const sub = await tool(3, "submit_article", { author_first_name: "Mark", title: TITLE, summary: "Second take.", body_markdown: "A second article with the same title, long enough to publish." });
  assert.equal(sub.json.result.isError, undefined, sub.text);
  await approve.default.fetch(form({ ...paramsFrom(linkFrom(emails.at(-1))), action: "publish" }));
  const st = await tool(4, "get_submission", { author_first_name: "Mark", draft_id: sub.json.result.structuredContent.draft_id });
  assert.equal(st.json.result.structuredContent.url, `${SITE}/articles/what-mid-size-companies-get-wrong-about-ai-agents-2`);
  assert.equal((await tool(5, "submit_article", { author_first_name: "Nobody", title: TITLE, summary: "x", body_markdown: "y".repeat(60) })).json.result.isError, true);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 6, method: "nope" })).json.error.code, -32601);
});

test("Guidelines: dry run checks without saving or emailing; warnings returned", async () => {
  const before = emails.length, drafts = [...blobs.keys()].filter((k) => k.startsWith("drafts/")).length;
  const dry = await call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Mark", dry_run: true,
    title: "A Revolutionary Guide That Is Far Too Long To Be A Good Title For Anyone Reading It",
    summary: "", body_markdown: "Teams save 40% with agents. This is a seamless game-changing approach. ![](https://example.com/x.png)" } }));
  assert.equal(dry.status, 200);
  assert.equal(dry.json.status, "not_submitted");
  assert.equal(dry.json.ready, false);
  const w = dry.json.warnings.join(" | ");
  for (const re of [/Sources/, /numbers but no linked sources/, /short/, /over 70 characters/, /no summary/, /idioms, slang and buzzwords.*seamless/, /no alt text/]) assert.match(w, re);
  assert.equal(emails.length, before, "dry run sends no email");
  assert.equal([...blobs.keys()].filter((k) => k.startsWith("drafts/")).length, drafts, "dry run saves nothing");

  const good = "Answer first. ".repeat(300) + "Costs rose 40% ([Gartner, 2025](https://www.gartner.com/x)).\n\n## Sources\n\n- [Gartner, 2025](https://www.gartner.com/x)";
  const ok = await call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Mark", dry_run: true, title: "AI Agent Costs for Small Businesses (2026)", summary: "What it costs.", body_markdown: good } }));
  assert.deepEqual(ok.json.warnings, []);
  assert.equal(ok.json.ready, true);
  const gl = await (await import("../api/guidelines.js")).default.fetch(new Request(`${SITE}/api/guidelines`));
  assert.match(gl.headers.get("content-type"), /text\/markdown/);
  assert.match(await gl.text(), /Never invent anything about Agentized/);
});

test("AEO: Markdown copy, FAQ + breadcrumb markup, RSS, crawlable hub, llms.txt, search engines notified", async () => {
  const body = [
    "Start with the task that takes the most hours each week. Measure it before you add an agent.",
    "## How do I pick the first task?", "List your repeated tasks and count the hours.",
    "## FAQ", "### How long does a first pilot take?", "Usually 12 to 14 weeks.",
    "### Do I need a developer?", "Not for the first test.",
    "## Sources", "- [Agentized scorecard](https://www.agentized.com/scorecard)",
  ].join("\n\n");
  const before = pings.length;
  await call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Mark", title: "How to Pick Your First AI Agent Task", summary: "Start with the task that takes the most hours.", body_markdown: body, tags: ["AI agents"] } }));
  await approve.default.fetch(form({ ...paramsFrom(linkFrom(emails.at(-1))), action: "publish" }));
  const slug = "how-to-pick-your-first-ai-agent-task", url = `${SITE}/articles/${slug}`;

  assert.equal(pings.length, before + 1, "search engines are notified on publish");
  assert.deepEqual(pings.at(-1).urlList, [url, `${SITE}/articles`]);
  assert.equal(pings.at(-1).host, "www.agentized.com");
  const { INDEXNOW_KEY } = await import("../lib/indexnow.js");
  const fs = await import("node:fs");
  assert.equal(fs.readFileSync(`${INDEXNOW_KEY}.txt`, "utf8").trim(), INDEXNOW_KEY, "key file is in the site root");

  const html = await call(page, req(`/api/article-page?slug=${slug}`));
  const ld = JSON.parse(html.text.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n    <\/script>/)[1]);
  const types = ld["@graph"].map((x) => x["@type"]);
  assert.deepEqual(types, ["BlogPosting", "BreadcrumbList", "FAQPage"]);
  const faq = ld["@graph"][2].mainEntity;
  assert.equal(faq.length, 2);
  assert.equal(faq[0].name, "How long does a first pilot take?");
  assert.equal(faq[0].acceptedAnswer.text, "Usually 12 to 14 weeks.");
  assert.ok(ld["@graph"][0].wordCount > 20);
  assert.ok(html.text.includes(`<link rel="alternate" type="text/markdown" href="${url}.md"`));

  const md = await page.default.fetch(req(`/api/article-page?slug=${slug}.md`));
  assert.match(md.headers.get("content-type"), /text\/markdown/);
  assert.equal(md.headers.get("link"), `<${url}>; rel="canonical"`);
  const mdText = await md.text();
  assert.match(mdText, /^# How to Pick Your First AI Agent Task/);
  assert.match(mdText, /By Mark Fidelman · Published \d{4}-\d{2}-\d{2}/);
  assert.match(mdText, /### How long does a first pilot take\?/);

  const feed = await call(await import("../api/articles-feed.js"), req("/articles/feed.xml"));
  assert.match(feed.text, new RegExp(`<link>${url}</link>`));
  assert.match(feed.text, /<dc:creator>Mark Fidelman<\/dc:creator>/);

  const hub = await call(await import("../api/articles-index.js"), req("/articles"));
  assert.match(hub.text, new RegExp(`<a class="news-link article-card" href="/articles/${slug}">`), "article links are in the HTML");
  assert.doesNotMatch(hub.text, /Latest articles/);
  assert.ok(!hub.text.includes('id="latest" data-reveal hidden'), "the list is visible without JavaScript");
  assert.ok(!hub.text.includes("fetch('/api/articles')"), "no client-side loading needed");
  assert.match(hub.text, /"@type": "CollectionPage"/);
  assert.match(hub.text, /href="\/style\.css/);

  const llms = await call(await import("../api/llms.js"), req("/llms.txt"));
  assert.match(llms.text, /^# Agentized/);
  assert.match(llms.text, /## Articles/);
  assert.ok(llms.text.includes(`[How to Pick Your First AI Agent Task](${url}.md)`));
});

test("Delete: request → email to the article's author → Keep it / Delete → removed with its images", async () => {
  const slug = "what-mid-size-companies-get-wrong-about-ai-agents";
  assert.equal((await call(del, req("/api/delete", { method: "POST", body: { slug: "no-such-article" } }))).status, 404);
  const imgBefore = [...blobs.keys()].filter((k) => k.startsWith("images/mark/")).length;
  assert.ok(imgBefore > 0);

  // First request: the author keeps it.
  await call(del, req("/api/delete", { method: "POST", body: { slug } }));
  let email = emails.at(-1);
  assert.equal(email.to[0], "mark@example.com", "the article's own author approves");
  assert.match(email.subject, /^Approve deleting: /);
  assert.match(email.html, /Review and delete<\/a>/);
  let p = paramsFrom(new URL(email.text.match(/Review and delete: (\S+)/)[1]));
  const prev = await call(approve, new Request(`${SITE}/approve?a=${p.a}&d=${p.d}&t=${p.t}`));
  assert.match(prev.text, /Delete this article\?/);
  assert.match(prev.text, />Delete<\/button>/);
  assert.match(prev.text, />Keep it<\/button>/);
  assert.match((await call(approve, form({ ...p, action: "keep" }))).text, /Kept/);
  assert.equal((await call(page, req(`/api/article-page?slug=${slug}`))).status, 200, "kept articles stay up");

  // Second request: the author deletes it.
  const r = await call(del, req("/api/delete", { method: "POST", body: { slug } }));
  assert.equal(r.status, 202);
  email = emails.at(-1);
  p = paramsFrom(new URL(email.text.match(/Review and delete: (\S+)/)[1]));
  assert.equal((await call(page, req(`/api/article-page?slug=${slug}`))).status, 200, "nothing removed before the click");
  const done = await call(approve, form({ ...p, action: "delete" }));
  assert.match(done.text, /Deleted/);
  assert.deepEqual(pings.at(-1).urlList, [`${SITE}/articles/${slug}`, `${SITE}/articles`], "search engines are told it is gone");
  assert.equal((await call(page, req(`/api/article-page?slug=${slug}`))).status, 404);
  assert.ok(!(await call(articles, req("/api/articles"))).json.articles.some((a) => a.slug === slug));
  assert.equal([...blobs.keys()].filter((k) => k.startsWith("images/mark/")).length, imgBefore - 1, "its uploaded image was removed");
  assert.match((await call(approve, form({ ...p, action: "delete" }))).text, /already deleted/);
  assert.equal((await call(submissions, req(`/api/submissions?author_first_name=Mark&draft_id=${r.json.draft_id}`))).json.status, "deleted");
});

test("Limits: 5 drafts waiting per author", async () => {
  for (const b of [...blobs.keys()]) if (b.startsWith("drafts/")) blobs.delete(b);
  for (let i = 0; i < 5; i++) {
    const r = await call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Mark", title: `Waiting draft ${i}`, summary: "x", body_markdown: "y".repeat(80) } }));
    assert.equal(r.status, 202, r.text);
  }
  const r = await call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Mark", title: "One too many", summary: "x", body_markdown: "y".repeat(80) } }));
  assert.equal(r.status, 429);
});

test("Auto-publish: approve once with \"don't ask next time\", then the agent posts directly; 5 a day; can be turned off", async () => {
  for (const b of [...blobs.keys()]) if (b.startsWith("drafts/")) blobs.delete(b);
  const AGENT = "k3J9-private-agent-id-for-mark-0001";
  const post = (title, extra = {}) => call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Mark", title, summary: "x", body_markdown: "y".repeat(80), agent_id: AGENT, ...extra } }));

  assert.equal((await post("Short id", { agent_id: "abc" })).status, 400, "agent_id must be long");
  assert.equal((await post("Dry run check", { dry_run: true })).json.auto_publish, false);

  // An article without an agent_id never offers the trust button.
  const plain = await call(articles, req("/api/articles", { method: "POST", body: { author_first_name: "Mark", title: "No agent id", summary: "x", body_markdown: "y".repeat(80) } }));
  assert.equal(plain.status, 202);
  assert.doesNotMatch((await call(approve, new Request(linkFrom(emails.at(-1))))).text, /don't ask next time/);

  // First post: email as usual, and the preview offers the trust button.
  const first = await post("Auto first post");
  assert.equal(first.status, 202, first.text);
  const p = paramsFrom(linkFrom(emails.at(-1)));
  const preview = await call(approve, new Request(linkFrom(emails.at(-1))));
  assert.match(preview.text, /Publish, and don&#39;t ask next time|Publish, and don't ask next time/);
  const ok = await call(approve, form({ ...p, action: "publish_trust" }));
  assert.equal(ok.status, 303);
  assert.equal([...blobs.keys()].filter((k) => k.startsWith("trust/MARK/")).length, 1);

  // A different agent_id is not trusted; the trusted one publishes straight away.
  assert.equal((await post("Other agent", { agent_id: "a-different-private-agent-id-0002" })).status, 202);
  assert.equal((await post("Dry run check", { dry_run: true })).json.auto_publish, true);
  const mailsBefore = emails.length, pingsBefore = pings.length;
  const auto = await post("Auto second post");
  assert.equal(auto.status, 201, auto.text);
  assert.equal(auto.json.status, "published");
  assert.equal(auto.json.url, `${SITE}/articles/auto-second-post`);
  assert.equal((await call(page, req("/api/article-page?slug=auto-second-post"))).status, 200);
  assert.equal(emails.length, mailsBefore + 1);
  assert.match(emails.at(-1).subject, /^Published: Auto second post/);
  assert.equal(pings.length, pingsBefore + 1, "search engines told");
  assert.equal((await call(submissions, req(`/api/submissions?author_first_name=Mark&draft_id=${auto.json.draft_id}`))).json.status, "published");

  // The trusted agent_id also deletes right away; without it, a delete still needs the email.
  const delMails = emails.length;
  assert.equal((await call(del, req("/api/delete", { method: "POST", body: { slug: "auto-second-post" } }))).status, 202);
  const gone = await call(del, req("/api/delete", { method: "POST", body: { slug: "auto-second-post", agent_id: AGENT } }));
  assert.equal(gone.status, 200, gone.text);
  assert.equal(gone.json.status, "deleted");
  assert.equal((await call(page, req("/api/article-page?slug=auto-second-post"))).status, 404);
  assert.match(emails.at(-1).subject, /^Deleted: Auto second post/);
  assert.equal(emails.length, delMails + 2);

  // Daily cap: 5 auto-posts, then it falls back to the email.
  for (let i = 0; i < 4; i++) assert.equal((await post(`Auto batch ${i}`)).status, 201);
  assert.equal((await post("Sixth today")).status, 202);

  // The "Stop auto-publishing" link in the email turns it off.
  const stop = new URL(emails.filter((e) => e.subject.startsWith("Published:")).at(-1).text.match(/ask you first again: (\S+)/)[1]);
  assert.match((await call(approve, new Request(stop))).text, /Stop auto-publishing/);
  assert.equal((await call(approve, new Request(`${SITE}/approve?a=mark&g=${stop.searchParams.get("g")}&t=wrong`))).status, 404);
  const off = await call(approve, form({ a: "mark", g: stop.searchParams.get("g"), t: stop.searchParams.get("t"), action: "revoke" }));
  assert.match(off.text, /Auto-publishing is off/);
  assert.equal([...blobs.keys()].filter((k) => k.startsWith("trust/")).length, 0);
});

test("Edit: email preview → Update (same URL, updated date); trusted agent edits directly; reset_agent_key; videos", async () => {
  for (const b of [...blobs.keys()]) if (b.startsWith("drafts/") || b.startsWith("trust/")) blobs.delete(b);
  const AGENT = "edit-test-private-agent-id-000000001";
  const body = (extra = "") => "## Intro\n\nA plain article about agents.\n\n" + extra + "\n\n## Sources\n\n- [Example](https://example.com)";
  const pub = await call(mcp, req("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "submit_article",
    arguments: { author_first_name: "Mark", title: "Edit Me Article", summary: "Before.", body_markdown: body(), agent_id: AGENT } } } }));
  assert.ok(!pub.json.result.isError, pub.text);
  await call(approve, form({ ...paramsFrom(linkFrom(emails.at(-1))), action: "publish" })); // plain Publish: not trusted
  const slug = "edit-me-article";
  const editReq = (fields) => call(articles, req("/api/articles?op=edit", { method: "POST", body: { slug, ...fields } }));

  assert.equal((await editReq({ summary: "Before." })).status, 400, "nothing changed");
  assert.equal((await editReq({ summary: "x", dry_run: true })).json.changed[0], "summary");

  // Not trusted: email with a preview of the new version; the live page does not change until Update.
  const video = "https://www.youtube.com/watch?v=dQw4w9WgXcQ\n\n<iframe src=\"https://evil.example/x\"></iframe>";
  const e1 = await editReq({ summary: "After.", body_markdown: body(video), agent_id: AGENT });
  assert.equal(e1.status, 202, e1.text);
  assert.match(e1.json.warnings.join(" "), /Only YouTube, Vimeo and Loom/);
  assert.match(emails.at(-1).subject, /^Approve changes: Edit Me Article/);
  const link = new URL(emails.at(-1).text.match(/Review the changes: (\S+)/)[1]);
  const preview = await call(approve, new Request(link));
  assert.match(preview.text, /Update this article\? Changed: summary, text\./);
  assert.match(preview.text, /Update, and don&#39;t ask next time|Update, and don't ask next time/);
  assert.match(preview.text, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/, "the preview shows the video");
  assert.match((await call(page, req(`/api/article-page?slug=${slug}`))).text, /Before\./, "live page unchanged before Update");
  const ok = await call(approve, form({ ...paramsFrom(link), action: "publish_trust" }));
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get("location"), `${SITE}/articles/${slug}`, "same URL");
  const live = await call(page, req(`/api/article-page?slug=${slug}`));
  assert.match(live.text, /After\./);
  assert.match(live.text, /<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ"/);
  assert.match(live.text, /&lt;iframe src=&quot;https:\/\/evil\.example/, "other iframes are text");
  assert.match(live.text, /"dateModified": "20/);
  assert.match((await call(page, req(`/api/article-page?slug=${slug}.md`))).text, /\[YouTube video\]|https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ/);
  assert.match((await call(approve, new Request(link))).text, /already live/, "used link");

  // Trusted now (picked "don't ask next time"): edits go live right away.
  const e2 = await editReq({ title: "Edit Me Article, Revised", agent_id: AGENT });
  assert.equal(e2.status, 200, e2.text);
  assert.equal(e2.json.status, "updated");
  assert.match(emails.at(-1).subject, /^Updated: Edit Me Article, Revised/);
  assert.match((await call(page, req(`/api/article-page?slug=${slug}`))).text, /Edit Me Article, Revised/);

  // reset_agent_key (MCP): back to manual approval; the author is told.
  const reset = await call(mcp, req("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "reset_agent_key",
    arguments: { author_first_name: "Mark", agent_id: AGENT } } } }));
  assert.equal(reset.json.result.structuredContent.status, "reset", reset.text);
  assert.equal(emails.at(-1).subject, "Auto-publishing is off");
  assert.equal((await editReq({ summary: "Again.", agent_id: AGENT })).status, 202, "needs approval again");
  const again = await call(submissions, new Request(`${SITE}/api/submissions?op=reset`, { method: "POST", body: JSON.stringify({ author_first_name: "Mark", agent_id: AGENT }) }));
  assert.equal(again.json.status, "not_trusted");
});

test("Quote request API: validates, emails Jas and Mark, spam trap, 5 per hour per IP", async () => {
  const q = (body, ip = "203.0.113.7") => call(submissions, new Request(`${SITE}/api/submissions?op=quote`, { method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  const good = { name: "Pat Example", email: "pat@example.com", company: "Example Co", offer: "Agentic Value Assessment",
    scope: "We want an agent to qualify inbound leads for our sales team.", timeline: "3–6 months", consent: true };
  const n = emails.length;
  const r = await q(good);
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { ok: true, message: "Received. Mark Fidelman or Jas Dhillon will reply with a quote." });
  const m = emails.at(-1);
  assert.deepEqual(m.to, ["jdhillon@pivotalvc.com", "cole@agentized.com", "mark@agentized.com"]);
  assert.equal(m.reply_to, "pat@example.com");
  assert.match(m.text, /qualify inbound leads/);
  assert.doesNotMatch(m.text, /\$\d/);
  for (const [bad, re] of [[{ ...good, consent: false }, /consent/], [{ ...good, offer: "Cheap pilot" }, /offer must be/], [{ ...good, email: "nope" }, /email/],
    [{ ...good, scope: "x".repeat(1001) }, /scope/], [{ ...good, timeline: "tomorrow" }, /timeline/], ["not json", /JSON/]]) {
    const b = await q(bad); assert.equal(b.status, 400, b.text); assert.equal(b.json.ok, false); assert.match(b.json.error, re);
  }
  assert.equal((await q("x".repeat(6000))).status, 413);
  const spam = await q({ ...good, website: "http://spam.example" });
  assert.equal(spam.status, 200); assert.equal(emails.length, n + 1, "spam trap sends nothing");
  for (let i = 0; i < 4; i++) assert.equal((await q(good)).status, 200);
  assert.equal((await q(good)).status, 429, "sixth in an hour");
  assert.equal((await q(good, "198.51.100.2")).status, 200, "another IP is fine");
  assert.equal((await call(submissions, new Request(`${SITE}/api/submissions?op=quote`))).status, 405);
});

test("Subscribe API: form post emails Cole and Mark and redirects; JSON; spam trap; bad email; 5 per hour per IP", async () => {
  const form = (body, ip = "203.0.113.9") => call(submissions, new Request(`${SITE}/api/submissions?op=subscribe`, { method: "POST", redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "x-forwarded-for": ip }, body }));
  const n = emails.length;
  const r = await form("email=reader%40example.com&website=");
  assert.equal(r.status, 303, r.text); assert.equal(r.headers.get("location"), "/thanks.html");
  const m = emails.at(-1);
  assert.deepEqual(m.to, ["cole@agentized.com", "mark@agentized.com"]);
  assert.equal(m.reply_to, "reader@example.com"); assert.match(m.text, /reader@example\.com/);
  assert.equal((await form("email=reader%40example.com&website=http%3A%2F%2Fspam")).status, 303);
  assert.equal(emails.length, n + 1, "spam trap sends nothing");
  assert.equal((await form("email=nope")).status, 400);
  const j = await call(submissions, new Request(`${SITE}/api/submissions?op=subscribe`, { method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.9" }, body: JSON.stringify({ email: "json@example.com" }) }));
  assert.equal(j.status, 200); assert.equal(j.json.ok, true);
  for (let i = 0; i < 4; i++) assert.equal((await form("email=a%40example.com")).status, 303);
  assert.equal((await form("email=a%40example.com")).status, 429, "sixth in an hour");
  assert.equal((await call(submissions, new Request(`${SITE}/api/submissions?op=subscribe`))).status, 405);
});

test("Scorecard API: emails Cole and Mark the result; validates; 5 per hour per IP", async () => {
  const sc = (body, ip = "203.0.113.11") => call(submissions, new Request(`${SITE}/api/submissions?op=scorecard`, { method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  const r = await sc({ scores: [2, 1, 0, 2, 2, 1, 2] });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.ok, true);
  const m = emails.at(-1);
  assert.deepEqual(m.to, ["cole@agentized.com", "mark@agentized.com"]);
  assert.match(m.subject, /10\/14/); assert.match(m.text, /Highest area: Sales follow-up/);
  for (const bad of [{ scores: [2, 1] }, { scores: [3, 0, 0, 0, 0, 0, 0] }, {}, "nope"]) assert.equal((await sc(bad)).status, 400);
  for (let i = 0; i < 4; i++) assert.equal((await sc({ scores: [0, 0, 0, 0, 0, 0, 0] })).status, 200);
  assert.equal((await sc({ scores: [0, 0, 0, 0, 0, 0, 0] })).status, 429, "sixth in an hour");
  assert.equal((await call(submissions, new Request(`${SITE}/api/submissions?op=scorecard`))).status, 405);
});

test("Study: upload raw data → missing field refused by name → submit → publish → Report page, download, Markdown; samples need sign-in", async () => {
  const rpc = (id, name, args) => call(mcp, req("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } } }));
  const up = await rpc(1, "upload_data_file", { author_first_name: "Mark", filename: "answers.csv", text: "assistant,first_firm\nChatGPT,Acme\nClaude,Acme" });
  assert.equal(up.json.result.isError, undefined, up.text);
  const raw = up.json.result.structuredContent.url;
  const file = await media.default.fetch(new Request(`${SITE}/api/media?path=${raw.replace(`${SITE}/media/`, "")}`));
  assert.equal(file.status, 200);
  assert.match(file.headers.get("content-disposition"), /^attachment/);
  assert.equal(file.headers.get("x-content-type-options"), "nosniff");
  const bad = await rpc(2, "upload_data_file", { author_first_name: "Mark", filename: "k.csv", text: "k\nsk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789" });
  assert.equal(bad.json.result.isError, true);

  const { SAMPLES } = await import("../lib/article-samples.js");
  const tf = structuredClone(SAMPLES.study.type_fields);
  tf.figures = tf.figures.map((g, i) => ({ ...g, image_url: `${SITE}/media/images/mark/fig${i}.png` }));
  tf.raw_data_url = raw;
  const body = { author_first_name: "Mark", title: "Which AI assistants agree on the first firm?", summary: SAMPLES.study.summary, article_type: "study" };

  const { method, ...noMethod } = tf;
  const miss = await call(articles, req("/api/articles", { method: "POST", body: { ...body, type_fields: noMethod } }));
  assert.equal(miss.status, 400);
  assert.match(miss.json.error, /method/);
  const news = await call(articles, req("/api/articles", { method: "POST", body: { ...body, article_type: "news", type_fields: tf } }));
  assert.equal(news.status, 400);

  const sub = await call(articles, req("/api/articles", { method: "POST", body: { ...body, type_fields: tf } }));
  assert.equal(sub.status, 202, sub.text);
  assert.deepEqual(sub.json.warnings, [], "a complete study has no warnings");
  await approve.default.fetch(form({ ...paramsFrom(linkFrom(emails.at(-1))), action: "publish" }));
  const slug = "which-ai-assistants-agree-on-the-first-firm";
  const html = await call(page, req(`/api/article-page?slug=${slug}`));
  assert.equal(html.status, 200);
  const types = JSON.parse(html.text.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n    <\/script>/)[1])["@graph"].map((x) => x["@type"]);
  assert.ok(types.includes("Report") && types.includes("Dataset"), types.join());
  assert.ok(html.text.includes(raw), "download link to the raw data");
  assert.match(html.text, /Method, limits and disclosures/);
  const md = await (await page.default.fetch(req(`/api/article-page?slug=${slug}.md`))).text();
  assert.match(md, /Appendix D/i);

  const sample = await call(page, req("/api/article-page?sample=study"));
  assert.equal(sample.status, 401, "samples are only for signed-in dashboard users");
});

test("Editing a study: partial merge, null clears, correction notes, base_version, saved versions and restore", async () => {
  const slug = "which-ai-assistants-agree-on-the-first-firm";
  const rpc = (id, name, args) => call(mcp, req("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } } }));
  const edit = (args) => call(articles, req("/api/articles?op=edit", { method: "POST", body: { slug, ...args } }));
  const approveLast = () => approve.default.fetch(form({ ...paramsFrom(new URL(emails.at(-1).text.match(/Review the changes: (\S+)/)[1])), action: "publish" }));
  const got = (await rpc(1, "get_article", { slug })).json.result.structuredContent;
  assert.match(got.version, /^[a-f0-9]{16}$/);
  assert.deepEqual(got.versions, []);
  assert.ok(Array.isArray(got.type_fields.findings), "get_article returns the current lists");

  // A data change without a correction_note is blocked; the dry run lists blocks and what changed.
  const dry = await edit({ type_fields: { total_answers: 21, failed_answers: 3 }, dry_run: true });
  assert.equal(dry.status, 200, dry.text);
  assert.deepEqual(dry.json.changed, ["body_markdown", "type_fields"]);
  assert.match(dry.json.blocks.join(" "), /correction_note.*total_answers, failed_answers/);
  assert.equal((await edit({ type_fields: { total_answers: 21, failed_answers: 3 } })).status, 400);
  // null clears a field; a fill-or-skip section then has to be filled or skipped.
  assert.match((await edit({ type_fields: { scope_note: null }, dry_run: true })).json.blocks.join(" "), /scope_note/);
  // A typo fix needs no note.
  const typo = await edit({ type_fields: { what_this_means: "Sample text. This section says what readers should take from the findings, and what they should not." }, dry_run: true });
  assert.deepEqual(typo.json.blocks, []);
  // Stale base_version: refused, with the current version.
  const stale = await edit({ summary: "x".repeat(40), base_version: "0000000000000000" });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.current_version, got.version);
  assert.equal(stale.json.current.slug, slug);

  // With the note: approved, shown on the page with the date, old version saved.
  const ok = await edit({ type_fields: { total_answers: 21, failed_answers: 3 }, correction_note: "One answer was counted twice; it is now counted as failed.", base_version: got.version });
  assert.equal(ok.status, 202, ok.text);
  await approveLast();
  const html = await call(page, req(`/api/article-page?slug=${slug}`));
  assert.match(html.text, /Correction, [A-Z][a-z]+ \d+, \d{4}:<\/strong> One answer was counted twice/);
  const after = (await rpc(2, "get_article", { slug })).json.result.structuredContent;
  assert.equal(after.type_fields.total_answers, 21);
  assert.equal(after.type_fields.findings.length, got.type_fields.findings.length, "fields left out are kept");
  assert.equal(after.versions.length, 1);
  assert.equal(after.versions[0].version, got.version);

  // Restore the saved version (needs a note too, since the counts change back).
  const back = await edit({ restore_version: got.version, correction_note: "Put back the original counts after rechecking the raw data." });
  assert.equal(back.status, 202, back.text);
  await approveLast();
  assert.equal((await rpc(3, "get_article", { slug })).json.result.structuredContent.type_fields.total_answers, 22);

  // Changing the type always needs a person, and a typed article can't drop its type.
  assert.match((await edit({ article_type: null, dry_run: true })).json.blocks.join(" "), /can't go back to having no type/);
  const typeless = "how-to-pick-your-first-ai-agent-task";
  const add = await call(articles, req("/api/articles?op=edit", { method: "POST", body: { slug: typeless, article_type: "study", dry_run: true } }));
  assert.equal(add.json.needs_person, true);
  assert.match(add.json.blocks.join(" "), /research_question/, "adding a type runs the full check");
});

test("Type labels on old articles; their edits work as before; delete now removes page, article and versions", async () => {
  const { setTypeLabels, deleteArticlesNow } = await import("../lib/articles.js");
  const { store } = await import("../lib/runtime.js");
  const slug = "how-to-pick-your-first-ai-agent-task";
  // An old article with no type (as published before types existed).
  const raw = JSON.parse(blobs.get(`articles/${slug}.json`).data.toString());
  for (const k of ["article_type", "type_fields", "skipped_sections"]) delete raw[k];
  blobs.get(`articles/${slug}.json`).data = Buffer.from(JSON.stringify(raw));
  const r = await setTypeLabels([{ slug, article_type: "guide" }, { slug: "nope", article_type: "guide" }, { slug, article_type: "essay" }], { store });
  assert.deepEqual(r.set.map((x) => x.slug), [slug]);
  assert.equal(r.skipped.length, 2);
  const hub = await call(await import("../api/articles-index.js"), req("/articles?type=guide"));
  assert.match(hub.text, /class="news-filter"/);
  assert.match(hub.text, /<span class="news-kicker">Guide<\/span>/);
  const pageHtml = await call(page, req(`/api/article-page?slug=${slug}`));
  assert.equal(pageHtml.status, 200, "label only: the old page still renders");
  assert.doesNotMatch(pageHtml.text, /class="ty /);
  const ed = await call(articles, req("/api/articles?op=edit", { method: "POST", body: { slug, summary: "A new summary for the old article.", dry_run: true } }));
  assert.equal(ed.status, 200, ed.text);
  assert.deepEqual(ed.json.blocks, [], "label-only articles edit as before");
  assert.deepEqual(ed.json.changed, ["summary"]);

  const del = await deleteArticlesNow([slug, "missing-one"], { store });
  assert.deepEqual(del.deleted.map((x) => x.slug), [slug]);
  assert.deepEqual(del.missing, ["missing-one"]);
  assert.equal((await call(page, req(`/api/article-page?slug=${slug}`))).status, 404);
  assert.equal([...blobs.keys()].filter((k) => k.startsWith(`articles-history/${slug}/`)).length, 0, "saved versions removed");
});
