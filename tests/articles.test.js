// End-to-end test of the articles API, MCP server and article pages, with Vercel Blob and Resend faked in memory.
// Run from the site root:  npm test
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";

// ---------- fakes ----------
const blobs = new Map(); // pathname -> { pathname, url, data, contentType, access, uploadedAt }
let n = 0;
mock.module("@vercel/blob", {
  namedExports: {
    async put(pathname, body, opts) {
      if (blobs.has(pathname) && !opts.allowOverwrite) throw new Error(`blob exists: ${pathname}`);
      const data = typeof body === "string" ? Buffer.from(body) : Buffer.from(body);
      const host = `x.${opts.access}.blob.vercel-storage.com`;
      const b = { pathname, url: `https://${host}/${pathname}`, downloadUrl: `https://${host}/${pathname}?download=1`, data, contentType: opts.contentType, access: opts.access, uploadedAt: new Date(Date.now() + n++) };
      blobs.set(pathname, b);
      return { pathname, url: b.url, downloadUrl: b.downloadUrl, contentType: b.contentType };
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
    async head() { throw new Error("not used"); },
  },
});

const emails = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url === "https://api.resend.com/emails") { emails.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: "e1" })); }
  const b = [...blobs.values()].find((x) => x.url === url);
  if (b && b.access === "public") return new Response(b.data, { headers: { "Content-Type": b.contentType } });
  return new Response("not found", { status: 404 });
};

Object.assign(process.env, {
  AUTHOR_MARK_EMAIL: "mark@example.com", AUTHOR_MARK_NAME: "Mark Fidelman",
  RESEND_API_KEY: "re_test", MAIL_FROM: "Agentized <publish@agentized.com>",
});

const req = (path, { method = "GET", body } = {}) => new Request(`https://www.agentized.com${path}`, {
  method, body: body === undefined ? undefined : JSON.stringify(body),
  headers: { "Content-Type": "application/json" },
});
const call = async (mod, r) => { const res = await mod.default.fetch(r); const text = await res.text(); let json; try { json = JSON.parse(text); } catch {} return { status: res.status, json, text }; };

let requestCode, images, articles, page, mcp, sitemap;
before(async () => {
  requestCode = await import("../api/request-code.js");
  images = await import("../api/images.js");
  articles = await import("../api/articles.js");
  page = await import("../api/article-page.js");
  mcp = await import("../api/mcp.js");
  sitemap = await import("../api/articles-sitemap.js");
});
after(() => { globalThis.fetch = realFetch; });

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const TITLE = "What Mid-Size Companies Get Wrong About AI Agents";
const BODY = "## The short version\n\nMost teams automate the wrong task first.\n\n<script>alert('x')</script>\n\n![chart](IMG)\n\n- Pick one workflow\n- Set a baseline\n\n[Read the scorecard](/scorecard) and [an outside link](https://example.com).";
const codeFrom = (email) => email.text.match(/Approval code: ([A-Z0-9]+)/)[1];

test("REST: author lookup, code email, image upload, publish, single use", async () => {
  // Images need an open publish request first.
  const early = await call(images, req("/api/images", { method: "POST", body: { author_first_name: "Mark", request_id: "nope", data_base64: PNG } }));
  assert.equal(early.status, 403);
  assert.equal((await call(requestCode, req("/api/request-code", { method: "POST", body: { author_first_name: "Zed", title: TITLE } }))).status, 403);

  const rc = await call(requestCode, req("/api/request-code", { method: "POST", body: { author_first_name: "mark", title: `  ${TITLE} `, summary: "Pick one workflow first." } }));
  assert.equal(rc.status, 200, rc.text);
  assert.equal(rc.json.sent_to, "m***@example.com");
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to[0], "mark@example.com");
  assert.match(emails[0].text, new RegExp(TITLE));
  const code = codeFrom(emails[0]);
  assert.match(code, /^[A-Z2-9]{8}$/);
  const pending = [...blobs.values()].find((b) => b.pathname.startsWith("pending/MARK/"));
  assert.ok([...blobs.values()].every((b) => b.access === "private"), "everything is stored privately");
  assert.ok(!pending.data.toString().includes(code), "the plain code must not be stored");

  const imgReq = { author_first_name: "Mark", request_id: rc.json.request_id };
  const bad = await call(images, req("/api/images", { method: "POST", body: { ...imgReq, data_base64: Buffer.from("not an image").toString("base64") } }));
  assert.equal(bad.status, 415);
  const img = await call(images, req("/api/images", { method: "POST", body: { ...imgReq, data_base64: `data:image/png;base64,${PNG}`, alt: "A [chart]" } }));
  assert.equal(img.status, 201, img.text);
  assert.equal(img.json.content_type, "image/png");
  assert.equal(img.json.markdown, `![A chart](${img.json.url})`);

  const base = { request_id: rc.json.request_id, author_first_name: "Mark", title: TITLE, summary: "Pick one workflow first.",
    body_markdown: BODY.replace("IMG", img.json.url), cover_image_url: img.json.url, tags: ["AI agents", "mid-size"] };
  assert.equal((await call(articles, req("/api/articles", { method: "POST", body: { ...base, code: "WRONG234" } }))).status, 403);
  const mismatch = await call(articles, req("/api/articles", { method: "POST", body: { ...base, code, title: "A different title here" } }));
  assert.equal(mismatch.status, 403);
  assert.match(mismatch.json.error, /issued for the title/);

  const pub = await call(articles, req("/api/articles", { method: "POST", body: { ...base, code: code.toLowerCase() } }));
  assert.equal(pub.status, 201, pub.text);
  assert.equal(pub.json.slug, "what-mid-size-companies-get-wrong-about-ai-agents");
  assert.equal(pub.json.url, "https://www.agentized.com/articles/what-mid-size-companies-get-wrong-about-ai-agents");

  const again = await call(articles, req("/api/articles", { method: "POST", body: { ...base, code } }));
  assert.equal(again.status, 403, "a code works once");
});

test("REST: reading, and the rendered article page", async () => {
  const list = await call(articles, req("/api/articles"));
  assert.equal(list.status, 200);
  assert.equal(list.json.articles.length, 1);
  assert.equal(list.json.articles[0].author.name, "Mark Fidelman");
  assert.equal(list.json.articles[0].body_markdown, undefined, "list omits bodies");
  const one = await call(articles, req("/api/articles?slug=what-mid-size-companies-get-wrong-about-ai-agents"));
  assert.equal(one.status, 200);
  assert.match(one.json.body_markdown, /## The short version/);
  assert.equal((await call(articles, req("/api/articles?slug=nope"))).status, 404);

  const html = await call(page, req("/api/article-page?slug=what-mid-size-companies-get-wrong-about-ai-agents"));
  assert.equal(html.status, 200);
  assert.match(html.text, /<title>What Mid-Size Companies Get Wrong About AI Agents \| Agentized<\/title>/);
  assert.match(html.text, /<link rel="canonical" href="https:\/\/www\.agentized\.com\/articles\/what-mid-size-companies-get-wrong-about-ai-agents">/);
  assert.match(html.text, /<h2>The short version<\/h2>/);
  assert.ok(!html.text.includes("<script>alert"), "raw HTML from markdown must not run");
  assert.match(html.text, /&lt;script&gt;alert/);
  assert.match(html.text, /<img src="https:\/\/www\.agentized\.com\/media\/images\/[^"]+\.png" alt="chart" loading="lazy">/);
  assert.match(html.text, /<a href="\/scorecard">Read the scorecard<\/a>/);
  assert.match(html.text, /<a href="https:\/\/example\.com" rel="noopener" target="_blank">/);
  assert.match(html.text, /"@type": "Article"/);
  assert.match(html.text, /By Mark Fidelman · /);
  assert.match(html.text, /<a href="\/articles" class="active">Articles<\/a>/);
  assert.equal((await call(page, req("/api/article-page?slug=missing"))).status, 404);

  const media = await import("../api/media.js");
  const imgPath = [...blobs.keys()].find((k) => k.startsWith("images/"));
  const m = await media.default.fetch(new Request(`https://www.agentized.com/api/media?path=${imgPath}`));
  assert.equal(m.status, 200);
  assert.equal(m.headers.get("content-type"), "image/png");
  assert.equal((await media.default.fetch(new Request("https://www.agentized.com/api/media?path=pending/MARK/x.json"))).status, 404, "only images are served");

  const sm = await call(sitemap, req("/api/articles-sitemap"));
  assert.match(sm.text, /<loc>https:\/\/www\.agentized\.com\/articles\/what-mid-size-companies-get-wrong-about-ai-agents<\/loc>/);
});

test("MCP: handshake, tools, full publish flow, duplicate titles get new slugs", async () => {
  const rpc = (body) => call(mcp, req("/api/mcp", { method: "POST", body }));

  const init = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  assert.equal(init.json.result.protocolVersion, "2025-06-18");
  assert.match(init.json.result.instructions, /request_publish_code/);
  const note = await mcp.default.fetch(req("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", method: "notifications/initialized" } }));
  assert.equal(note.status, 202);

  const tools = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(tools.json.result.tools.map((t) => t.name), ["request_publish_code", "upload_image", "publish_article", "list_articles", "get_article"]);

  const callTool = (id, name, args) => rpc({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  const rc = await callTool(3, "request_publish_code", { author_first_name: "Mark", title: TITLE, summary: "Second take." });
  assert.equal(rc.json.result.isError, undefined, rc.text);
  const code = codeFrom(emails.at(-1));
  const pub = await callTool(4, "publish_article", { request_id: rc.json.result.structuredContent.request_id, code, author_first_name: "Mark",
    title: TITLE, summary: "Second take.", body_markdown: "This is a second article with the same title, long enough to publish." });
  assert.equal(pub.json.result.isError, undefined, pub.text);
  assert.equal(pub.json.result.structuredContent.slug, "what-mid-size-companies-get-wrong-about-ai-agents-2");

  const wrong = await callTool(5, "publish_article", { request_id: "nope", code: "AAAAAAAA", author_first_name: "Mark", title: TITLE, summary: "x", body_markdown: "y".repeat(60) });
  assert.equal(wrong.json.result.isError, true);
  const list = await callTool(6, "list_articles", {});
  assert.equal(list.json.result.structuredContent.articles.length, 2);
  const unknown = await rpc({ jsonrpc: "2.0", id: 7, method: "nope" });
  assert.equal(unknown.json.error.code, -32601);
});

test("Rate limit: at most 5 open codes per author", async () => {
  for (let i = 0; i < 5; i++) {
    const r = await call(requestCode, req("/api/request-code", { method: "POST", body: { author_first_name: "Mark", title: `Draft number ${i} title` } }));
    assert.equal(r.status, 200, r.text);
  }
  const r = await call(requestCode, req("/api/request-code", { method: "POST", body: { author_first_name: "Mark", title: "One too many drafts" } }));
  assert.equal(r.status, 429);
});
