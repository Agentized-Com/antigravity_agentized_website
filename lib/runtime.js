// Production adapters for lib/articles.js: Vercel Blob storage, Resend email, and JSON responses.
import { del, get, list, put } from "@vercel/blob";
import { ApiError } from "./articles.js";

// Codes live in private blobs (never readable by URL); articles and images are public.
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
  async writePrivate(pathname, obj) {
    await put(pathname, JSON.stringify(obj), { access: "private", contentType: "application/json", allowOverwrite: true });
  },
  async readPrivate(pathname) {
    const res = await get(pathname, { access: "private", useCache: false });
    if (!res || !res.stream) return null;
    return JSON.parse(await new Response(res.stream).text());
  },
  async writePublic(pathname, buf, contentType) {
    const blob = await put(pathname, buf, { access: "public", contentType, cacheControlMaxAge: 60 });
    return blob.url;
  },
  async readPublic(blob) {
    const res = await fetch(blob.url);
    return res.ok ? res.json() : null;
  },
  async remove(pathname) {
    const found = (await list({ prefix: pathname })).blobs.find((b) => b.pathname === pathname);
    if (found) await del(found.url);
  },
};

export const mailer = {
  async send({ to, subject, text }) {
    const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
    if (!key || !from) throw new ApiError(500, "Email is not configured (RESEND_API_KEY and MAIL_FROM).");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!res.ok) throw new ApiError(502, `Could not send the approval email (Resend HTTP ${res.status}).`);
  },
};

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version",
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
