// MCP server (Streamable HTTP, stateless JSON responses) at https://www.agentized.com/api/mcp
// No API key: publishing is approved by the one-time code emailed to the author.
import {
  ApiError, getArticle, listArticles, publishArticle, requestCode, uploadImage,
} from "../lib/articles.js";
import { CORS, json, mailer, store } from "../lib/runtime.js";

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `Publish articles to agentized.com/articles.
Every article needs approval from its human author by email:
1. request_publish_code with the author's first name and the final title. The author receives a one-time code by email.
2. (optional) upload_image with that request_id for any images; put the returned markdown in the body, or use the URL as cover_image_url.
3. Ask the author for the code. Never guess it.
4. publish_article with request_id, code, the same author_first_name and the exact same title, plus summary and body_markdown.
Codes expire after 30 minutes and work once, for that title only. Write in plain, factual language; do not invent client names,
results, statistics or testimonials.`;

const TOOLS = [
  {
    name: "request_publish_code",
    description: "Start publishing: emails a one-time approval code to the author. Call this with the final title before publish_article.",
    inputSchema: {
      type: "object",
      properties: {
        author_first_name: { type: "string", description: "First name of the author, e.g. \"Mark\". Must be set up on the server." },
        title: { type: "string", description: "The exact final title (5–160 characters). The code only works for this title." },
        summary: { type: "string", description: "One or two sentences, shown to the author in the approval email." },
      },
      required: ["author_first_name", "title"],
    },
  },
  {
    name: "upload_image",
    description: "Upload a PNG, JPEG, WebP or GIF (4 MB max) for an article you have started with request_publish_code. Returns a public URL and markdown to embed in body_markdown.",
    inputSchema: {
      type: "object",
      required: ["request_id", "author_first_name"],
      properties: {
        request_id: { type: "string", description: "From request_publish_code." },
        author_first_name: { type: "string" },
        data_base64: { type: "string", description: "The image file, base64-encoded (a data: URL prefix is fine)." },
        source_url: { type: "string", description: "Or an https link to an image to copy." },
        alt: { type: "string", description: "Alt text describing the image." },
      },
    },
  },
  {
    name: "publish_article",
    description: "Publish the article using the approval code the author received by email. Returns the live URL.",
    inputSchema: {
      type: "object",
      properties: {
        request_id: { type: "string", description: "From request_publish_code." },
        code: { type: "string", description: "The approval code from the author's email." },
        author_first_name: { type: "string" },
        title: { type: "string", description: "Exactly the title used in request_publish_code." },
        summary: { type: "string", description: "1–2 sentence summary for the article list and search results (300 characters max)." },
        body_markdown: { type: "string", description: "The article in Markdown. Headings (##), lists, links, quotes and images are supported; raw HTML is shown as text." },
        cover_image_url: { type: "string", description: "Optional https image URL, e.g. from upload_image." },
        tags: { type: "array", items: { type: "string" }, description: "Up to 8 short tags." },
      },
      required: ["request_id", "code", "author_first_name", "title", "summary", "body_markdown"],
    },
  },
  {
    name: "list_articles",
    description: "List published articles (title, slug, author, date, summary).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_article",
    description: "Get one published article, including its Markdown body.",
    inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
  },
];

const RUN = {
  request_publish_code: (a) => requestCode(a, { store, mailer }),
  upload_image: (a) => uploadImage(a, { store }),
  publish_article: (a) => publishArticle(a, { store }),
  list_articles: async () => ({ articles: await listArticles({ store }) }),
  get_article: async (a) => (await getArticle(a.slug, { store })) || Promise.reject(new ApiError(404, "No article with that slug.")),
};

const rpc = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handle(msg) {
  const { id, method, params = {} } = msg || {};
  if (id === undefined) return null; // notifications (e.g. notifications/initialized) need no reply
  switch (method) {
    case "initialize":
      return rpc(id, {
        protocolVersion: SUPPORTED.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "agentized-articles", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    case "ping":
      return rpc(id, {});
    case "tools/list":
      return rpc(id, { tools: TOOLS });
    case "tools/call": {
      const run = RUN[params.name];
      if (!run) return rpcError(id, -32602, `Unknown tool: ${params.name}`);
      try {
        const result = await run(params.arguments || {});
        return rpc(id, { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result });
      } catch (err) {
        const message = err instanceof ApiError ? err.message : "Server error.";
        if (!(err instanceof ApiError)) console.error(err);
        return rpc(id, { content: [{ type: "text", text: message }], isError: true });
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST", ...CORS } });
    let msg;
    try { msg = await request.json(); } catch { return json(rpcError(null, -32700, "Parse error"), 400); }
    if (Array.isArray(msg)) return json(rpcError(null, -32600, "Batch requests are not supported."), 400);
    const reply = await handle(msg);
    return reply ? json(reply) : new Response(null, { status: 202, headers: CORS });
  },
};
