// Production adapters for lib/articles.js: Vercel Blob storage, email (Nitrosend), and JSON responses.
import { del, get, list, put } from "@vercel/blob";
import { ApiError, SITE } from "./articles.js";
import { dynamoConfig, dynamoStore } from "./store-dynamo.js";
import { loggedStore } from "./master-log.js";

// The old private Vercel Blob store (no longer used; see `store` below). Nothing in it is readable without the token.
// Images reach visitors through /media/<pathname> (api/media.js), which streams them with CDN caching.
export const blobStore = {
  backend: "blob",
  async list(prefix) {
    const out = [];
    let cursor;
    do {
      const page = await list({ prefix, cursor, limit: 1000 });
      out.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  },
  async writeRecord(pathname, obj) {
    await put(pathname, JSON.stringify(obj), { access: "private", contentType: "application/json", allowOverwrite: true });
  },
  async readRecord(pathname) {
    const res = await get(pathname, { access: "private", useCache: false });
    if (!res || !res.stream) return null;
    return JSON.parse(await new Response(res.stream).text());
  },
  // Returns the public URL visitors use: agentized.com/media/... for images.
  async writeFile(pathname, buf, contentType, overwrite = false) {
    await put(pathname, buf, { access: "private", contentType, allowOverwrite: overwrite });
    return `${SITE}/media/${pathname}`;
  },
  async readFile(blob) {
    const res = await get(blob.pathname, { access: "private" });
    if (!res || !res.stream) return null;
    return JSON.parse(await new Response(res.stream).text());
  },
  // { buf, contentType } or null (used by /media and the copy to DynamoDB).
  async readBinary(pathname) {
    const res = await get(pathname, { access: "private" });
    if (!res || !res.stream) return null;
    return { buf: Buffer.from(await new Response(res.stream).arrayBuffer()), contentType: res.blob?.contentType || res.contentType };
  },
  async remove(pathname) {
    const found = (await list({ prefix: pathname })).blobs.find((b) => b.pathname === pathname);
    if (found) await del(found.url);
  },
};

// Everything is stored in AWS DynamoDB (see lib/store-dynamo.js). Vercel Blob is no longer used: on Vercel the site
// refuses to run without DynamoDB rather than quietly writing somewhere else. blobStore stays only as the source for
// the one-time copy on the Developer page, and as an in-memory stand-in for the tests (which mock @vercel/blob).
const dynamo = dynamoConfig();
const noStore = new Proxy({ backend: "none" }, { get: (t, k) => (k in t ? t[k] : async () => { throw new ApiError(503, "Storage isn't connected: the AWS DynamoDB integration is missing from this Vercel environment."); }) });
// Every create, change and delete is also written to the master log (lib/master-log.js).
export const store = loggedStore(dynamo ? dynamoStore(dynamo, { SITE }) : process.env.VERCEL ? noStore : blobStore);

// Env: NITROSEND_API_KEY and MAIL_FROM (a Nitrosend-verified sender).
// Nitrosend sends one recipient per request and needs an idempotency key. Its docs don't cover
// attachments, so attached files (the daily quiz CSV) go into the plain-text body instead.
async function sendNitrosend(key, { to, subject, text, html, replyTo, attachments }) {
  const from = process.env.MAIL_FROM;
  let body = text || "";
  for (const a of attachments || []) body += `\n\n--- ${a.filename} ---\n` + Buffer.from(a.content, "base64").toString("utf8");
  for (const addr of Array.isArray(to) ? to : [to]) {
    const res = await fetch("https://api.nitrosend.com/v1/my/messages", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ channel: "email", to: addr, subject, body, ...(html && !attachments ? { html } : {}),
        ...(from ? { from } : {}), ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!res.ok) {
      // Pass on Nitrosend's own reason (e.g. an unverified From address) so the cause is visible.
      const e = await res.json().catch(() => ({}));
      const why = [e.message, e.error_code, e.validation_errors && JSON.stringify(e.validation_errors), e.how_to_fix].filter(Boolean).join(" | ");
      console.error("Nitrosend refused", res.status, JSON.stringify(e));
      throw new ApiError(502, `Could not send the email (Nitrosend HTTP ${res.status}${why ? `: ${why.slice(0, 300)}` : ""}).`);
    }
  }
}

export const mailer = {
  async send(msg) {
    const key = process.env.NITROSEND_API_KEY;
    if (!key) throw new ApiError(500, "Email is not configured (NITROSEND_API_KEY).");
    return sendNitrosend(key, msg);
  },
};

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Mcp-Session-Id, Mcp-Protocol-Version",
};

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra },
  });
}

export function errorResponse(err) {
  if (err instanceof ApiError) return json({ error: err.message }, err.status);
  console.error(err);
  return json({ error: "Server error." }, 500);
}

export async function readJson(request) {
  try { return await request.json(); } catch { throw new ApiError(400, "Send a JSON body with Content-Type: application/json."); }
}
