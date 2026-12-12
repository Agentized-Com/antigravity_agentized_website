// Production adapters for lib/articles.js: Vercel Blob storage, Resend email, and JSON responses.
import { del, get, list, put } from "@vercel/blob";
import { ApiError, SITE } from "./articles.js";

// Everything lives in a private Blob store: nothing is readable without the server's token.
// Images reach visitors through /media/<pathname> (api/media.js), which streams them with CDN caching.
export const store = {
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
  async remove(pathname) {
    const found = (await list({ prefix: pathname })).blobs.find((b) => b.pathname === pathname);
    if (found) await del(found.url);
  },
};

export const mailer = {
  async send({ to, subject, text, html, replyTo, attachments }) {
    const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
    if (!key || !from) throw new ApiError(500, "Email is not configured (RESEND_API_KEY and MAIL_FROM).");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: Array.isArray(to) ? to : [to], subject, text, ...(html ? { html } : {}), ...(replyTo ? { reply_to: replyTo } : {}),
        ...(attachments ? { attachments } : {}) }),
    });
    if (!res.ok) throw new ApiError(502, `Could not send the email (Resend HTTP ${res.status}).`);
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
