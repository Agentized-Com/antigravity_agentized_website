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

const emails = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  if (String(url) === "https://api.resend.com/emails") { emails.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: "e1" })); }
  return new Response("not found", { status: 404 });
};

Object.assign(process.env, {
  AUTHOR_MARK_EMAIL: "mark@example.com", AUTHOR_MARK_NAME: "Mark Fidelman",
  RESEND_API_KEY: "re_test", MAIL_FROM: "Agentized <publish@agentized.com>",
});

const SITE = "https://www.agentized.com";
const req = (path, { method = "GET", body } = {}) => new Request(`${SITE}${path}`, {
  method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" },
});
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
  assert.match(html.text, /By Mark Fidelman · /);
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
  assert.deepEqual(tools.json.result.tools.map((t) => t.name), ["get_writing_guidelines", "upload_image", "submit_article", "get_submission", "request_delete_article", "list_articles", "get_article"]);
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
