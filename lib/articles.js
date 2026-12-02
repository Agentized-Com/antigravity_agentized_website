// Agentized articles: core logic shared by the REST endpoints (api/*.js) and the MCP server (api/mcp.js).
//
// Publishing flow (no article goes live until its author clicks Publish):
//   1. uploadImage({ author_first_name, ... })  -> optional; returns an agentized.com image URL
//   2. submitArticle({ author_first_name, title, body_markdown, ... }) -> saved as a private draft, and the
//      author gets an email with a "Review and publish" button
//   3. The author opens the preview page (/approve) and clicks Publish -> live at /articles/<slug>
// The approval link is random, works once and expires after 72 hours. Clicking the email link only opens the
// preview; publishing needs the Publish button, so email link-scanners can't publish anything by opening it.
// Deleting works the same way: requestDeletion({ slug }) emails the article's author a "Review and delete" button,
// and the article (and its uploaded images) are removed only when they click Delete.
// Limits: 5 requests waiting per author (articles and deletions together), 20 image uploads per author per day.
//
// Auto-publish: an agent can send agent_id (a long private string it makes once and reuses). The approval page then
// has a third button, "Publish, and don't ask next time". After the author clicks it once, that author + agent_id
// publishes straight away (up to 5 a day; after that it falls back to the email). Each auto-post emails the author
// a link to the article and a "Stop auto-publishing" link. The same trusted agent_id can also delete that author's
// articles right away (up to 5 a day), and the author is emailed each time.
//
// Environment (set in Vercel → Project → Settings → Environment Variables):
//   AUTHOR_<FIRSTNAME>_EMAIL where that author's approval emails go, e.g. AUTHOR_MARK_EMAIL
//   AUTHOR_<FIRSTNAME>_NAME  optional display name, e.g. AUTHOR_MARK_NAME="Mark Fidelman"
//   RESEND_API_KEY           Resend API key for sending the approval emails
//   MAIL_FROM                sender, e.g. "Agentized <publish@agentized.com>" (domain verified in Resend)
//   BLOB_READ_WRITE_TOKEN    added automatically when the (private) Vercel Blob store is connected

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { reviewArticle } from "./guidelines.js";
import { notifySearchEngines } from "./indexnow.js";

export const SITE = "https://www.agentized.com";
export const APPROVAL_TTL_HOURS = 72;
export const MAX_OPEN_DRAFTS = 5;
export const MAX_IMAGES_PER_DAY = 20;
export const MAX_AUTO_POSTS_PER_DAY = 5;
const DAY = 24 * 3600 * 1000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // Vercel functions accept request bodies up to 4.5 MB
const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------- authors ----------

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
const cleanId = (id) => String(id || "").replace(/[^a-f0-9-]/gi, "");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- trusted agents (auto-publish) ----------

// The agent_id works like a password the agent makes for itself, so it must be long and hard to guess.
function cleanAgentId(agent_id) {
  if (agent_id === undefined || agent_id === null || agent_id === "") return null;
  const id = String(agent_id).trim();
  if (id.length < 24 || id.length > 200) {
    throw new ApiError(400, "agent_id must be 24–200 characters. Make a long random string once, keep it private, and send the same one every time.");
  }
  return id;
}
const agentHash = (author, id) => sha256(`${author.key}:${id}`);
const trustPath = (key, hash) => `trust/${key}/${String(hash || "").replace(/[^a-f0-9]/g, "")}.json`;

// ---------- images ----------

function sniffImage(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buf.length > 6 && buf.toString("ascii", 0, 3) === "GIF") return "image/gif";
  return null;
}

export async function uploadImage({ author_first_name, data_base64, source_url, alt },
  { store, env = process.env, now = Date.now(), fetchImpl = fetch }) {
  const author = findAuthor(author_first_name, env);
  const today = (await store.list(`images/${author.key.toLowerCase()}/`))
    .filter((b) => now - new Date(b.uploadedAt).getTime() < 24 * 3600 * 1000);
  if (today.length >= MAX_IMAGES_PER_DAY) throw new ApiError(429, `Image limit reached (${MAX_IMAGES_PER_DAY} per author per day).`);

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
  const url = await store.writeFile(`images/${author.key.toLowerCase()}/${randomUUID()}.${IMAGE_TYPES[type]}`, buf, type);
  return { url, content_type: type, bytes: buf.length, markdown: `![${String(alt || "").replace(/[\[\]]/g, "")}](${url})` };
}

// ---------- submit: save a draft and email the author ----------

function validateArticle({ title, summary, body_markdown, cover_image_url, tags }) {
  const cleanTitle = normTitle(title);
  if (cleanTitle.length < 5 || cleanTitle.length > 160) throw new ApiError(400, "title is required (5–160 characters).");
  const body = String(body_markdown || "").trim();
  if (body.length < 50) throw new ApiError(400, "body_markdown is required (at least 50 characters).");
  if (body.length > 100000) throw new ApiError(413, "body_markdown is too long (100,000 characters max).");
  if (cover_image_url && !/^https:\/\//i.test(cover_image_url)) throw new ApiError(400, "cover_image_url must be an https URL.");
  return {
    title: cleanTitle,
    summary: String(summary || "").trim().slice(0, 300),
    body_markdown: body,
    cover_image_url: cover_image_url || null,
    tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8) : [],
  };
}

const EMAIL = {
  publish: {
    intro: "An AI agent submitted this article to publish on agentized.com under your name:",
    button: "Review and publish",
    after: "The button opens a preview with a Publish button. If you did not expect this, ignore this email and nothing will be published.",
    last: "Nothing is published unless you click Publish.",
  },
  delete: {
    intro: "An AI agent asked to delete this article from agentized.com:",
    button: "Review and delete",
    after: "The button opens the article with a Delete button. If you did not expect this, ignore this email and nothing will be deleted.",
    last: "Nothing is deleted unless you click Delete.",
  },
};

function approvalEmail(author, article, link, kind = "publish") {
  const w = EMAIL[kind];
  const first = author.name.split(" ")[0];
  const limits = `Limits: no more than ${MAX_OPEN_DRAFTS} requests can be waiting for your approval at once, and each link ` +
    `expires after ${APPROVAL_TTL_HOURS} hours, so you will never get a flood of these emails. ${w.last}`;
  const text = [
    `Hi ${first},`, "",
    w.intro, "",
    `  "${article.title}"`, article.summary ? `  ${article.summary}` : null, "",
    `${w.button}: ${link}`, "",
    w.after,
    "", "---", limits,
  ].filter((l) => l !== null).join("\n");
  const html = emailFrame(first, w.intro, article, link, w.button, w.after, esc(limits));
  return { text, html };
}

function emailFrame(first, intro, article, link, button, after, footerHtml) {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f7fa;font-family:Arial,Helvetica,sans-serif;color:#16222e;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="background:#0b1d33;padding:18px 28px;font-weight:800;letter-spacing:3px;color:#ffffff;font-size:15px;">AGENT<span style="color:#1e7fe0;">IZED</span></td></tr>
<tr><td style="padding:28px;">
<p style="margin:0 0 14px;font-size:16px;">Hi ${esc(first)},</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.5;">${esc(intro)}</p>
<p style="margin:0 0 6px;font-size:19px;font-weight:700;line-height:1.3;">${esc(article.title)}</p>
${article.summary ? `<p style="margin:0 0 22px;font-size:15px;line-height:1.5;color:#5a6e80;">${esc(article.summary)}</p>` : `<div style="height:16px"></div>`}
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:#f26a1b;">
<a href="${esc(link)}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${esc(button)}</a>
</td></tr></table>
<p style="margin:22px 0 0;font-size:14px;line-height:1.5;color:#5a6e80;">${esc(after)}</p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e3eaf1;font-size:12px;line-height:1.5;color:#8ca0b3;">${footerHtml}</td></tr>
</table></td></tr></table></body></html>`;
}

export async function submitArticle(input, { store, mailer, env = process.env, now = Date.now() }) {
  const author = findAuthor(input.author_first_name, env);
  const article = validateArticle(input);
  const warnings = reviewArticle(article);
  const agentId = cleanAgentId(input.agent_id);
  const hash = agentId && agentHash(author, agentId);
  const trust = hash ? await store.readRecord(trustPath(author.key, hash)) : null;
  const recent = trust ? (trust.posts || []).filter((t) => now - t < DAY) : [];
  const auto = Boolean(trust) && recent.length < MAX_AUTO_POSTS_PER_DAY;
  // dry_run: check the article against the guidelines without saving it or emailing the author.
  if (input.dry_run) return { status: "not_submitted", dry_run: true, warnings, ready: warnings.length === 0, auto_publish: auto };

  if (auto) {
    const draft_id = randomUUID();
    const result = await publish(author, article, { store, now });
    const revokeToken = randomBytes(24).toString("base64url");
    await store.writeRecord(trustPath(author.key, hash), {
      ...trust, posts: [...recent, now], revoke_hashes: [...(trust.revoke_hashes || []), sha256(revokeToken)].slice(-30),
    });
    await store.writeRecord(`drafts/${author.key}/${draft_id}.json`, {
      draft_id, author: author.key, status: "published", auto: true, url: result.url, published_at: result.published_at,
    });
    await notifySearchEngines([result.url, `${SITE}/articles`]);
    const revokeLink = `${SITE}/approve?a=${author.key.toLowerCase()}&g=${hash}&t=${revokeToken}`;
    const { text, html } = autoPostEmail(author, article, result.url, revokeLink);
    await mailer.send({ to: author.email, subject: `Published: ${article.title.slice(0, 80)}`, text, html });
    return {
      draft_id, status: "published", url: result.url, published_at: result.published_at, warnings,
      next_step: `Published. ${author.name} has allowed this agent to publish without asking, and got an email with the link.`,
    };
  }

  const fields = { kind: "publish", article, ...(hash ? { agent_hash: hash } : {}) };
  const { draft_id, expires_at } = await openApproval(author, fields, { store, mailer, now });
  return {
    draft_id,
    status: "awaiting_approval",
    sent_to: maskEmail(author.email),
    expires_at: new Date(expires_at).toISOString(),
    warnings,
    next_step: `${author.name} got an email with a "Review and publish" button. Nothing else is needed from you. ` +
      "Call get_submission with this draft_id to see whether it has been published." +
      (trust ? ` (This agent already published ${MAX_AUTO_POSTS_PER_DAY} articles in the last 24 hours, so this one needs a click.)`
        : hash ? ` If ${author.name} chooses "Publish, and don't ask next time", later articles sent with this agent_id go live right away.` : ""),
  };
}

function autoPostEmail(author, article, url, revokeLink) {
  const first = author.name.split(" ")[0];
  const intro = "Your AI agent published this article on agentized.com under your name. You allowed this agent to publish without asking.";
  const after = "If something is wrong, ask your agent to delete it. You will get an email with a Delete button.";
  const text = [`Hi ${first},`, "", intro, "", `  "${article.title}"`, article.summary ? `  ${article.summary}` : null, "",
    `Read it: ${url}`, "", after, "", "---", `To make this agent ask you first again: ${revokeLink}`]
    .filter((l) => l !== null).join("\n");
  const html = emailFrame(first, intro, article, url, "Read the article", after,
    `To make this agent ask you first again: <a href="${esc(revokeLink)}" style="color:#1e7fe0;">Stop auto-publishing</a>`);
  return { text, html };
}

// Saves a pending request and emails the author a button to the /approve page. Used for publishing and deleting.
async function openApproval(author, fields, { store, mailer, now }) {
  // Clear this author's expired requests, and refuse if too many are still waiting.
  let waiting = 0;
  for (const blob of await store.list(`drafts/${author.key}/`)) {
    const rec = await store.readRecord(blob.pathname);
    if (!rec || (rec.status === "pending" && rec.expires_at < now)) await store.remove(blob.pathname);
    else if (rec.status === "pending") waiting++;
  }
  if (waiting >= MAX_OPEN_DRAFTS) throw new ApiError(429, `${author.name} already has ${MAX_OPEN_DRAFTS} requests waiting for approval.`);

  const draft_id = randomUUID();
  const token = randomBytes(24).toString("base64url");
  const expires_at = now + APPROVAL_TTL_HOURS * 3600 * 1000;
  await store.writeRecord(`drafts/${author.key}/${draft_id}.json`, {
    draft_id, author: author.key, status: "pending", token_hash: sha256(token), submitted_at: now, expires_at, ...fields,
  });
  const link = `${SITE}/approve?a=${author.key.toLowerCase()}&d=${draft_id}&t=${token}`;
  const { text, html } = approvalEmail(author, fields.article, link, fields.kind);
  const subject = fields.kind === "delete" ? "Approve deleting" : "Approve article";
  await mailer.send({ to: author.email, subject: `${subject}: ${fields.article.title.slice(0, 80)}`, text, html });
  return { draft_id, expires_at };
}

// ---------- delete: email the article's author a Delete button ----------

export async function requestDeletion({ slug, agent_id }, { store, mailer, env = process.env, now = Date.now() }) {
  const article = await getArticle(slug, { store });
  if (!article) throw new ApiError(404, "No published article with that slug.");
  const author = findAuthor(article.author.first_name, env); // the article's own author approves

  // A trusted agent (see submitArticle) deletes straight away, up to 5 a day, and the author is emailed.
  const agentId = cleanAgentId(agent_id);
  const hash = agentId && agentHash(author, agentId);
  const trust = hash ? await store.readRecord(trustPath(author.key, hash)) : null;
  const recentDeletes = trust ? (trust.deletes || []).filter((t) => now - t < DAY) : [];
  if (trust && recentDeletes.length < MAX_AUTO_POSTS_PER_DAY) {
    await deleteArticle(article.slug, { store });
    const draft_id = randomUUID();
    const revokeToken = randomBytes(24).toString("base64url");
    await store.writeRecord(trustPath(author.key, hash), {
      ...trust, deletes: [...recentDeletes, now], revoke_hashes: [...(trust.revoke_hashes || []), sha256(revokeToken)].slice(-30),
    });
    await store.writeRecord(`drafts/${author.key}/${draft_id}.json`, {
      draft_id, author: author.key, kind: "delete", status: "deleted", auto: true, slug: article.slug, deleted_at: new Date(now).toISOString(),
    });
    await notifySearchEngines([`${SITE}/articles/${article.slug}`, `${SITE}/articles`]);
    const first = author.name.split(" ")[0];
    const revokeLink = `${SITE}/approve?a=${author.key.toLowerCase()}&g=${hash}&t=${revokeToken}`;
    const intro = "Your AI agent deleted this article from agentized.com. You allowed this agent to publish and delete without asking.";
    const after = "It has been removed from the site, the article list, the sitemap and the feeds.";
    const text = [`Hi ${first},`, "", intro, "", `  "${article.title}"`, "", after, "", "---",
      `To make this agent ask you first again: ${revokeLink}`].join("\n");
    const html = emailFrame(first, intro, { title: article.title, summary: article.summary }, `${SITE}/articles`, "See all articles", after,
      `To make this agent ask you first again: <a href="${esc(revokeLink)}" style="color:#1e7fe0;">Stop auto-publishing</a>`);
    await mailer.send({ to: author.email, subject: `Deleted: ${article.title.slice(0, 80)}`, text, html });
    return { draft_id, status: "deleted", slug: article.slug,
      next_step: `Deleted. ${author.name} has allowed this agent to act without asking, and got an email about it.` };
  }

  const { draft_id, expires_at } = await openApproval(author, { kind: "delete", slug: article.slug, article }, { store, mailer, now });
  return {
    draft_id,
    status: "awaiting_approval",
    sent_to: maskEmail(author.email),
    expires_at: new Date(expires_at).toISOString(),
    next_step: `${author.name} got an email with a "Review and delete" button. The article stays up until they click Delete. ` +
      "Call get_submission with this draft_id and the author's first name to check.",
  };
}

// Removes the article and any images it uploaded, unless another article still uses them.
async function deleteArticle(slug, { store }) {
  const article = await getArticle(slug, { store });
  if (!article) return;
  const media = (a) => [a.cover_image_url, ...(a.body_markdown || "").matchAll(/\((https:\/\/www\.agentized\.com\/media\/[^)\s]+)\)/g)]
    .map((m) => (Array.isArray(m) ? m[1] : m))
    .filter((u) => typeof u === "string" && u.startsWith(`${SITE}/media/`))
    .map((u) => u.slice(`${SITE}/media/`.length));
  const others = (await Promise.all((await store.list("articles/"))
    .filter((b) => b.pathname !== `articles/${slug}.json`).map((b) => store.readFile(b)))).filter(Boolean);
  const stillUsed = new Set(others.flatMap(media));
  for (const path of new Set(media(article))) if (!stillUsed.has(path)) await store.remove(path);
  await store.remove(`articles/${slug}.json`);
}

// ---------- approval (from the preview page) ----------

async function loadDraft({ a, d, t }, { store, now }) {
  const key = authorKey(a);
  const path = `drafts/${key}/${cleanId(d)}.json`;
  const rec = await store.readRecord(path);
  if (!rec) throw new ApiError(404, "This approval link is not valid. It may have been used already.");
  const ok = typeof t === "string" && t.length > 0 && typeof rec.token_hash === "string" &&
    timingSafeEqual(Buffer.from(sha256(t)), Buffer.from(rec.token_hash));
  if (!ok) throw new ApiError(404, "This approval link is not valid. It may have been used already.");
  if (rec.status === "published") throw new ApiError(410, `Already published: ${rec.url}`);
  if (rec.status === "rejected") throw new ApiError(410, "This article was declined, so it was not published.");
  if (rec.status === "deleted") throw new ApiError(410, "This article was already deleted.");
  if (rec.status === "kept") throw new ApiError(410, "You chose to keep this article, so it was not deleted.");
  if (rec.expires_at < now) throw new ApiError(410, "This approval link has expired. Ask the agent to submit the article again.");
  return { key, path, rec };
}

export async function previewDraft(params, { store, now = Date.now() }) {
  const { rec } = await loadDraft(params, { store, now });
  return rec;
}

export function slugify(title) {
  return normTitle(title).toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "article";
}

export async function approveDraft(params, { store, env = process.env, now = Date.now() }) {
  const { key, path, rec } = await loadDraft(params, { store, now });
  if (rec.kind === "delete") {
    await deleteArticle(rec.slug, { store });
    await store.writeRecord(path, { draft_id: rec.draft_id, author: key, kind: "delete", token_hash: rec.token_hash, status: "deleted",
      slug: rec.slug, deleted_at: new Date(now).toISOString() });
    return { status: "deleted", slug: rec.slug };
  }
  const result = await publish(findAuthor(key, env), rec.article, { store, now });
  const trusted = Boolean(params.trust && rec.agent_hash);
  if (trusted) {
    await store.writeRecord(trustPath(key, rec.agent_hash), { author: key, granted_at: new Date(now).toISOString(), posts: [], revoke_hashes: [] });
  }
  // Keep the token hash so the same link later shows "Already published" instead of "not valid".
  await store.writeRecord(path, { draft_id: rec.draft_id, author: key, token_hash: rec.token_hash, status: "published", url: result.url, published_at: result.published_at });
  return { ...result, trusted };
}

async function publish(author, article, { store, now }) {
  // Unique slug: add -2, -3 … if the title was used before.
  const taken = new Set((await store.list("articles/")).map((b) => b.pathname.replace(/^articles\/|\.json$/g, "")));
  let slug = slugify(article.title), n = 2;
  while (taken.has(slug)) slug = `${slugify(article.title)}-${n++}`;
  const published = {
    slug, ...article,
    author: { first_name: author.key.charAt(0) + author.key.slice(1).toLowerCase(), name: author.name },
    published_at: new Date(now).toISOString(),
  };
  await store.writeFile(`articles/${slug}.json`, Buffer.from(JSON.stringify(published)), "application/json");
  return { slug, url: `${SITE}/articles/${slug}`, published_at: published.published_at };
}

// ---------- stop auto-publishing (link in every auto-post email) ----------

async function loadTrust({ a, g, t }, { store }) {
  const key = authorKey(a);
  const path = trustPath(key, g);
  const rec = await store.readRecord(path);
  const h = typeof t === "string" && t ? sha256(t) : "";
  if (!rec || !h || !(rec.revoke_hashes || []).includes(h)) {
    throw new ApiError(404, "This link is not valid. Auto-publishing may already be off for this agent.");
  }
  return { key, path };
}

export async function checkRevokeLink(params, { store }) { await loadTrust(params, { store }); return true; }

export async function revokeTrust(params, { store }) {
  const { path } = await loadTrust(params, { store });
  await store.remove(path);
  return { status: "revoked" };
}

export async function rejectDraft(params, { store, now = Date.now() }) {
  const { key, path, rec } = await loadDraft(params, { store, now });
  const status = rec.kind === "delete" ? "kept" : "rejected";
  await store.writeRecord(path, { draft_id: rec.draft_id, author: key, kind: rec.kind, token_hash: rec.token_hash, status, decided_at: new Date(now).toISOString() });
  return { status };
}

export async function getSubmission({ author_first_name, draft_id }, { store, env = process.env, now = Date.now() }) {
  const author = findAuthor(author_first_name, env);
  const rec = await store.readRecord(`drafts/${author.key}/${cleanId(draft_id)}.json`);
  if (!rec) throw new ApiError(404, "No submission with that draft_id for this author.");
  if (rec.status === "pending") {
    return rec.expires_at < now
      ? { status: "expired" }
      : { status: "awaiting_approval", expires_at: new Date(rec.expires_at).toISOString() };
  }
  return rec.status === "published" ? { status: "published", url: rec.url, published_at: rec.published_at } : { status: rec.status };
}

// ---------- reading ----------

export async function listArticles({ store }) {
  const blobs = await store.list("articles/");
  const all = await Promise.all(blobs.map((b) => store.readFile(b)));
  return all.filter(Boolean)
    .map(({ body_markdown, ...meta }) => meta)
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export async function getArticle(slug, { store }) {
  const clean = String(slug || "").replace(/[^a-z0-9-]/g, "");
  const blob = (await store.list(`articles/${clean}.json`)).find((b) => b.pathname === `articles/${clean}.json`);
  return blob ? store.readFile(blob) : null;
}
