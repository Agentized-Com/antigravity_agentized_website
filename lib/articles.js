// Agentized articles: core logic shared by the REST endpoints (api/*.js) and the MCP server (api/mcp.js).
//
// Publishing flow (no article goes live without a human-held code):
//   1. requestCode({ author_first_name, title })  -> emails a one-time code to that author's address
//   2. uploadImage({ request_id, author_first_name, ... }) -> optional, only while that request is open
//   3. publishArticle({ request_id, code, author_first_name, title, ... }) -> live at /articles/<slug>
// The code is bound to the author and the exact title, expires after 30 minutes and works once.
// There is no separate API key: the emailed code is the approval, and each author can have at most
// 5 open requests, so nobody can flood an inbox or fill storage.
//
// Environment (set in Vercel → Project → Settings → Environment Variables):
//   AUTHOR_<FIRSTNAME>_EMAIL where that author's codes are sent, e.g. AUTHOR_MARK_EMAIL
//   AUTHOR_<FIRSTNAME>_NAME  optional display name, e.g. AUTHOR_MARK_NAME="Mark Fidelman"
//   RESEND_API_KEY           Resend API key for sending the code emails
//   MAIL_FROM                sender, e.g. "Agentized <publish@agentized.com>" (domain verified in Resend)
//   BLOB_READ_WRITE_TOKEN    added automatically when a Vercel Blob store is connected to the project

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export const SITE = "https://www.agentized.com";
const CODE_TTL_MS = 30 * 60 * 1000;
const MAX_OPEN_CODES = 5; // per author, to stop a misbehaving agent from flooding someone's inbox
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // Vercel functions accept request bodies up to 4.5 MB
const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------- auth & authors ----------

function authorKey(firstName) {
  const key = String(firstName || "").trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!key) throw new ApiError(400, "author_first_name is required.");
  return key;
}

export function findAuthor(firstName, env = process.env) {
  const key = authorKey(firstName);
  const email = env[`AUTHOR_${key}_EMAIL`];
  if (!email) throw new ApiError(403, `No author named "${firstName}" is set up to publish.`);
  const name = env[`AUTHOR_${key}_NAME`] || key.charAt(0) + key.slice(1).toLowerCase();
  return { key, email, name };
}

function maskEmail(email) {
  const [user, domain] = email.split("@");
  return `${user.charAt(0)}${"*".repeat(Math.max(user.length - 1, 2))}@${domain}`;
}

const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const normTitle = (t) => String(t || "").trim().replace(/\s+/g, " ");

function newCode() {
  const bytes = randomBytes(8);
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

// ---------- step 1: request a code ----------

export async function requestCode({ author_first_name, title, summary }, { store, mailer, env = process.env, now = Date.now() }) {
  const author = findAuthor(author_first_name, env);
  const cleanTitle = normTitle(title);
  if (cleanTitle.length < 5 || cleanTitle.length > 160) throw new ApiError(400, "title is required (5–160 characters).");

  // Clear this author's expired codes, and refuse if too many are still open.
  const open = [];
  for (const blob of await store.list(`pending/${author.key}/`)) {
    const rec = await store.readPrivate(blob.pathname);
    if (!rec || rec.expires_at < now) await store.remove(blob.pathname);
    else open.push(rec);
  }
  if (open.length >= MAX_OPEN_CODES) throw new ApiError(429, "Too many unused codes for this author. Use or let one expire (30 minutes) first.");

  const request_id = randomUUID();
  const code = newCode();
  const expires_at = now + CODE_TTL_MS;
  await store.writePrivate(`pending/${author.key}/${request_id}.json`, {
    request_id, author: author.key, title: cleanTitle, code_hash: sha256(`${request_id}:${code}`), expires_at,
  });

  const lines = [
    `Hi ${author.name.split(" ")[0]},`,
    "",
    "An AI agent asked to publish this article on agentized.com under your name:",
    "",
    `  "${cleanTitle}"`,
    summary ? `  ${String(summary).trim().slice(0, 300)}` : null,
    "",
    `Approval code: ${code}`,
    "",
    "Give this code to the agent only if you want the article published. It works once, only for this title,",
    "and expires in 30 minutes. If you did not expect this, ignore this email and nothing will be published.",
    "",
    "---",
    `Limits: no more than ${MAX_OPEN_CODES} approval requests can be open for you at once, and each one expires`,
    "after 30 minutes, so you will never get a flood of these emails. Images can only be added to an article",
    "while its request is open. Nothing is ever published without the code in this email.",
  ].filter((l) => l !== null);
  await mailer.send({ to: author.email, subject: `Approve article: ${cleanTitle.slice(0, 80)}`, text: lines.join("\n") });

  return {
    request_id,
    sent_to: maskEmail(author.email),
    expires_at: new Date(expires_at).toISOString(),
    next_step: "Upload any images now with this request_id. Then ask the author for the approval code from their email and call publish_article with request_id, code and the same title.",
  };
}

// ---------- images ----------

function sniffImage(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buf.length > 6 && buf.toString("ascii", 0, 3) === "GIF") return "image/gif";
  return null;
}

// The request must still be open, so only an agent that has started a real post can upload.
async function openRequest(author_first_name, request_id, { store, env, now }) {
  const author = findAuthor(author_first_name, env);
  if (!request_id) throw new ApiError(400, "request_id is required. Call request_publish_code first.");
  const path = `pending/${author.key}/${String(request_id).replace(/[^a-f0-9-]/gi, "")}.json`;
  const rec = await store.readPrivate(path);
  if (!rec) throw new ApiError(403, "That request_id is unknown, already used, or belongs to another author.");
  if (rec.expires_at < now) { await store.remove(path); throw new ApiError(403, "That request has expired. Request a new code."); }
  return { author, path, rec };
}

export async function uploadImage({ request_id, author_first_name, data_base64, source_url, alt },
  { store, env = process.env, now = Date.now(), fetchImpl = fetch }) {
  await openRequest(author_first_name, request_id, { store, env, now });
  let buf;
  if (data_base64) {
    buf = Buffer.from(String(data_base64).replace(/^data:[^,]+,/, ""), "base64");
  } else if (source_url) {
    if (!/^https:\/\//i.test(source_url)) throw new ApiError(400, "source_url must be an https URL.");
    const res = await fetchImpl(source_url, { redirect: "follow" });
    if (!res.ok) throw new ApiError(400, `Could not download source_url (HTTP ${res.status}).`);
    buf = Buffer.from(await res.arrayBuffer());
  } else {
    throw new ApiError(400, "Send data_base64 (the image file, base64-encoded) or source_url (an https image link).");
  }
  if (buf.length === 0) throw new ApiError(400, "The image is empty.");
  if (buf.length > MAX_IMAGE_BYTES) throw new ApiError(413, "Images must be 4 MB or smaller.");
  const type = sniffImage(buf);
  if (!type) throw new ApiError(415, "Only PNG, JPEG, WebP and GIF images are accepted.");
  const url = await store.writePublic(`images/${randomUUID()}.${IMAGE_TYPES[type]}`, buf, type);
  return { url, content_type: type, bytes: buf.length, markdown: `![${String(alt || "").replace(/[\[\]]/g, "")}](${url})` };
}

// ---------- step 2: publish ----------

export function slugify(title) {
  return normTitle(title).toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "article";
}

export async function publishArticle(input, { store, env = process.env, now = Date.now() }) {
  const { request_id, code, author_first_name, title, summary, body_markdown, cover_image_url, tags } = input;
  if (!code) throw new ApiError(400, "code is required: the approval code from the author's email.");
  const { author, path, rec } = await openRequest(author_first_name, request_id, { store, env, now });
  const given = sha256(`${rec.request_id}:${String(code).trim().toUpperCase()}`);
  if (!timingSafeEqual(Buffer.from(given), Buffer.from(rec.code_hash))) throw new ApiError(403, "Wrong approval code.");
  if (normTitle(title) !== rec.title) throw new ApiError(403, `The code was issued for the title "${rec.title}". Publish with that exact title, or request a new code.`);

  const body = String(body_markdown || "").trim();
  if (body.length < 50) throw new ApiError(400, "body_markdown is required (at least 50 characters).");
  if (body.length > 100000) throw new ApiError(413, "body_markdown is too long (100,000 characters max).");
  if (cover_image_url && !/^https:\/\//i.test(cover_image_url)) throw new ApiError(400, "cover_image_url must be an https URL.");

  // Unique slug: add -2, -3 … if the title was used before.
  const taken = new Set((await store.list("articles/")).map((b) => b.pathname.replace(/^articles\/|\.json$/g, "")));
  let slug = slugify(rec.title), n = 2;
  while (taken.has(slug)) slug = `${slugify(rec.title)}-${n++}`;

  const article = {
    slug,
    title: rec.title,
    summary: String(summary || "").trim().slice(0, 300),
    author: { first_name: author.key.charAt(0) + author.key.slice(1).toLowerCase(), name: author.name },
    published_at: new Date(now).toISOString(),
    cover_image_url: cover_image_url || null,
    tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8) : [],
    body_markdown: body,
  };
  await store.writePublic(`articles/${slug}.json`, Buffer.from(JSON.stringify(article)), "application/json");
  await store.remove(path); // the code works once
  return { slug, url: `${SITE}/articles/${slug}`, published_at: article.published_at };
}

// ---------- reading ----------

export async function listArticles({ store }) {
  const blobs = await store.list("articles/");
  const all = await Promise.all(blobs.map((b) => store.readPublic(b)));
  return all.filter(Boolean)
    .map(({ body_markdown, ...meta }) => meta)
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export async function getArticle(slug, { store }) {
  const clean = String(slug || "").replace(/[^a-z0-9-]/g, "");
  const blob = (await store.list(`articles/${clean}.json`)).find((b) => b.pathname === `articles/${clean}.json`);
  return blob ? store.readPublic(blob) : null;
}
