// MCP server (Streamable HTTP, stateless JSON responses) at https://www.agentized.com/api/mcp
// No API key: every article waits for its author to click Publish on the emailed preview, unless the author has
// allowed that agent_id to publish without asking (see lib/articles.js).
import {
  ApiError, editArticle, getArticle, getSubmission, listArticles, requestDeletion, resetAgentKey, submitArticle, uploadImage,
} from "../lib/articles.js";
import { GUIDELINES } from "../lib/guidelines.js";
import { submitPresentation } from "../lib/pptx.js";
import { logCall, mcpSettings } from "../lib/mcp-admin.js";
import { CORS, json, mailer, store } from "../lib/runtime.js";
import { setActor, traced } from "../lib/master-log.js";

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `Publish articles to agentized.com/articles.
1. Call get_writing_guidelines first and follow them: every number and claim needs an inline link to its original
   source, every article ends with a "## Sources" section, and nothing about Agentized's clients, results or prices
   may be invented.
2. (optional) upload_image for any images; put the returned markdown in body_markdown, or use the URL as cover_image_url.
3. submit_article with dry_run: true to check the article; fix any warnings.
4. submit_article (without dry_run). It is saved as a draft and the author gets an email with a "Review and publish"
   button. Nothing more is needed from you or the author besides that click.
PowerPoint: to post a .pptx deck as an article, use submit_presentation instead of steps 2-4 (dry_run first). Each
   slide becomes a section under its slide title; pictures, tables, links and speaker notes carry over.
5. (optional) get_submission with the draft_id to see whether it has been published, and its URL.
To change a published article, call edit_article with its slug and only the fields to change (dry_run works too).
The author gets a preview of the new version with an Update button; the URL stays the same.
To remove a published article, call request_delete_article with its slug. The article's author gets an email with a
Delete button; it is removed only when they click it.
Approval links expire after 72 hours.
Auto-publish: send the same agent_id (a long random string you make once and keep private) with every submit_article.
If the author picks "Publish, and don't ask next time" on one preview, your later articles go live right away
(status "published" with its url), up to 5 a day. A dry run tells you whether auto_publish is on. Store the agent_id
somewhere you will find it again; a new one means asking again. The same agent_id also lets you edit (10 a day) and
delete (5 a day) that author's articles right away.
If the user asks to go back to approving everything by email (manual approval), call reset_agent_key. Only call it
when the user asks.`

export const TOOLS = [
  {
    name: "get_writing_guidelines",
    description: "Read first. Rules for sourcing, what makes a good Agentized article, style, titles, images, and a pre-submit checklist.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "upload_image",
    description: "Upload a PNG, JPEG, WebP or GIF (4 MB max). Returns an agentized.com URL and markdown to embed in body_markdown. 20 per author per day.",
    inputSchema: {
      type: "object",
      required: ["author_first_name"],
      properties: {
        author_first_name: { type: "string", description: "First name of the author, e.g. \"Mark\"." },
        data_base64: { type: "string", description: "The image file, base64-encoded (a data: URL prefix is fine)." },
        source_url: { type: "string", description: "Or an https link to an image to copy." },
        alt: { type: "string", description: "Alt text describing the image." },
      },
    },
  },
  {
    name: "submit_article",
    description: "Submit a finished article. It is saved as a draft and the author is emailed a preview with a Publish button; it goes live when they click it. If the author has allowed your agent_id to publish without asking, it goes live right away.",
    inputSchema: {
      type: "object",
      properties: {
        author_first_name: { type: "string", description: "First name of the author, e.g. \"Mark\". Must be set up on the server." },
        title: { type: "string", description: "The title (5–160 characters)." },
        summary: { type: "string", description: "1–2 sentence summary for the email, the article list and search results (300 characters max)." },
        body_markdown: { type: "string", description: "The article in Markdown. Headings (##), lists, links, quotes, tables and images are supported; raw HTML is shown as text." },
        cover_image_url: { type: "string", description: "Optional https image URL, e.g. from upload_image." },
        tags: { type: "array", items: { type: "string" }, description: "Up to 8 short tags." },
        dry_run: { type: "boolean", description: "true = only check the article against the guidelines and return warnings; nothing is saved or emailed." },
        agent_id: { type: "string", description: "Optional, for auto-publish. A long private string (24-200 characters) you make once, keep secret and send with every article. The author's preview then offers \"Publish, and don't ask next time\"; once they pick it, your later articles with this agent_id go live right away (up to 5 a day) and the author is emailed a link instead." },
      },
      required: ["author_first_name", "title", "summary", "body_markdown"],
    },
  },
  {
    name: "submit_presentation",
    description: "Post a PowerPoint deck (.pptx) as an article. Each slide becomes a section with the slide title as its heading, followed by its bullets, text, tables, pictures (PNG/JPEG/WebP/GIF) and speaker notes; links stay links. A title slide at the start is dropped because the article title and summary replace it. Requirements: an article title and summary, at least 2 content slides, and a title on every slide with content. The writing guidelines still apply (inline source links, a final slide titled \"Sources\"). Run with dry_run: true first: it returns the article Markdown and any warnings without saving anything. Then send it without dry_run; like submit_article, the author is emailed a preview with a Publish button.",
    inputSchema: {
      type: "object",
      properties: {
        author_first_name: { type: "string", description: "First name of the author, e.g. \"Mark\". Must be set up on the server." },
        title: { type: "string", description: "The article title (5–160 characters). Usually the deck's title, written as a headline." },
        summary: { type: "string", description: "1–2 sentences on what the presentation covers (300 characters max). Required." },
        data_base64: { type: "string", description: "The .pptx file, base64-encoded (a data: URL prefix is fine). About 3 MB max because of the request size limit; use source_url for bigger decks." },
        source_url: { type: "string", description: "Or an https direct-download link to the .pptx (50 MB max, no sign-in needed)." },
        intro_markdown: { type: "string", description: "Optional opening paragraph(s) in Markdown, shown before the first slide." },
        include_notes: { type: "boolean", description: "Include each slide's speaker notes as paragraphs under it. Default true." },
        cover_image_url: { type: "string", description: "Optional https cover image. Default: the first picture in the deck." },
        tags: { type: "array", items: { type: "string" }, description: "Up to 8 short tags." },
        dry_run: { type: "boolean", description: "true = convert and check only; returns body_markdown and warnings, nothing is uploaded, saved or emailed." },
        agent_id: { type: "string", description: "Optional, same as submit_article's agent_id (auto-publish)." },
      },
      required: ["author_first_name", "title", "summary"],
    },
  },
  {
    name: "get_submission",
    description: "Check a submitted article: awaiting_approval, published (with its URL), rejected, or expired.",
    inputSchema: {
      type: "object",
      properties: { author_first_name: { type: "string" }, draft_id: { type: "string", description: "From submit_article." } },
      required: ["author_first_name", "draft_id"],
    },
  },
  {
    name: "edit_article",
    description: "Change a published article. Send its slug and only the fields to change. The author is emailed a preview of the new version with an Update button, unless they already allowed your agent_id to act without asking: then it changes right away. The URL stays the same.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "The article's slug, from list_articles or its URL." },
        title: { type: "string" }, summary: { type: "string" },
        body_markdown: { type: "string", description: "The full new body (not a diff). Get the current one with get_article first." },
        cover_image_url: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        dry_run: { type: "boolean", description: "true = only check the new version and return warnings and what changed; nothing is saved or emailed." },
        agent_id: { type: "string", description: "The same agent_id you publish with." },
      },
      required: ["slug"],
    },
  },
  {
    name: "reset_agent_key",
    description: "Turn off auto-publishing for your agent_id, so every article, edit and delete needs the author's approval by email again. Call this ONLY when the user asks to switch back to manual approval. The author is emailed that it is off.",
    inputSchema: {
      type: "object",
      properties: { author_first_name: { type: "string" }, agent_id: { type: "string", description: "The agent_id you publish with." } },
      required: ["author_first_name", "agent_id"],
    },
  },
  {
    name: "request_delete_article",
    description: "Delete a published article. Its author is emailed a Delete button and it is removed when they click it, unless the author already allowed your agent_id to act without asking: then it is deleted right away.",
    inputSchema: { type: "object", properties: { slug: { type: "string", description: "The article's slug, from list_articles or its URL." }, agent_id: { type: "string", description: "Optional. The same agent_id you publish with. If the author already allowed it to act without asking, the article is deleted right away." } }, required: ["slug"] },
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
  get_writing_guidelines: async () => ({ guidelines: GUIDELINES }),
  upload_image: (a) => uploadImage(a, { store }),
  submit_article: (a) => submitArticle(a, { store, mailer }),
  submit_presentation: (a) => submitPresentation(a, { store, mailer }),
  get_submission: (a) => getSubmission(a, { store }),
  request_delete_article: (a) => requestDeletion(a, { store, mailer }),
  edit_article: (a) => editArticle(a, { store, mailer }),
  reset_agent_key: (a) => resetAgentKey(a, { store, mailer }),
  list_articles: async () => ({ articles: await listArticles({ store }) }),
  get_article: async (a) => (await getArticle(a.slug, { store })) || Promise.reject(new ApiError(404, "No article with that slug.")),
};

const rpc = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handle(msg, client) {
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
    case "tools/list": {
      // Tools switched off in the admin dashboard (MCP page) are hidden.
      const { disabled } = await mcpSettings(store);
      return rpc(id, { tools: TOOLS.filter((t) => !disabled.includes(t.name)) });
    }
    case "tools/call": {
      const run = RUN[params.name];
      if (!run) return rpcError(id, -32602, `Unknown tool: ${params.name}`);
      const args = params.arguments || {}, started = Date.now();
      setActor(`AI agent${args.author_first_name ? ` for ${String(args.author_first_name).slice(0, 40)}` : ""} (${params.name})`);
      const log = (entry) => logCall(store, { tool: params.name, args, client, ms: Date.now() - started, ...entry })
        .catch((e) => console.error("MCP log failed", e));
      if ((await mcpSettings(store)).disabled.includes(params.name)) {
        await log({ ok: false, error: "Tool is turned off." });
        return rpc(id, { content: [{ type: "text", text: "This tool is turned off right now." }], isError: true });
      }
      try {
        const result = await run(args);
        await log({ ok: true, result });
        return rpc(id, { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result });
      } catch (err) {
        const message = err instanceof ApiError ? err.message : "Server error.";
        if (!(err instanceof ApiError)) console.error(err);
        await log({ ok: false, error: err instanceof ApiError ? err.message : `Server error: ${err.message}` });
        return rpc(id, { content: [{ type: "text", text: message }], isError: true });
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export default traced("MCP server", {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST", ...CORS } });
    let msg;
    try { msg = await request.json(); } catch { return json(rpcError(null, -32700, "Parse error"), 400); }
    if (Array.isArray(msg)) return json(rpcError(null, -32600, "Batch requests are not supported."), 400);
    const reply = await handle(msg, request.headers.get("user-agent"));
    return reply ? json(reply) : new Response(null, { status: 202, headers: CORS });
  },
});
