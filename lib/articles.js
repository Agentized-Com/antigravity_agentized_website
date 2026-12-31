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
// Editing (editArticle) uses the same cycle: the author gets a preview of the new version with an Update button.
//
// Auto-publish: an agent can send agent_id (a long private string it makes once and reuses). The approval page then
// has an extra button, e.g. "Publish, and don't ask next time". After the author clicks it once, that author + agent_id
// publishes, edits and deletes straight away (5 posts, 10 edits and 5 deletes a day; past that it falls back to the
// email). Each of those emails the author, with a "Stop auto-publishing" link. resetAgentKey turns it off from the
// agent's side when the user asks to go back to approving everything by email.
//
// Environment (set in Vercel → Project → Settings → Environment Variables):
//   AUTHOR_<FIRSTNAME>_EMAIL where that author's approval emails go, e.g. AUTHOR_MARK_EMAIL
//   AUTHOR_<FIRSTNAME>_NAME  optional display name, e.g. AUTHOR_MARK_NAME="Mark Fidelman"
//   RESEND_API_KEY        Resend API key for sending the approval emails
//   MAIL_FROM                sender, e.g. "Agentized <publish@agentized.com>" (verified in Resend)
//   AWS_STORAGE_*            added by the Vercel AWS (DynamoDB) integration; all records and files are stored there

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { reviewArticle } from "./guidelines.js";
import { notifySearchEngines } from "./indexnow.js";
import { TYPES, TypeError400, checkTyped, editRules, typedMarkdown } from "./article-types.js";

export const SITE = "https://www.agentized.com";
export const APPROVAL_TTL_HOURS = 72;
export const MAX_OPEN_DRAFTS = 5;
export const MAX_IMAGES_PER_DAY = 20;
export const MAX_AUTO_POSTS_PER_DAY = 5;
export const MAX_AUTO_EDITS_PER_DAY = 10;
const DAY = 24 * 3600 * 1000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // Vercel functions accept request bodies up to 4.5 MB
const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

export class ApiError extends Error {
  constructor(status, message, extra = null) { super(message); this.status = status; this.extra = extra; }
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

// Everyone set up to publish (AUTHOR_<FIRSTNAME>_EMAIL in Vercel), for the dashboard's Submit article form.
// `mine` marks the author whose email matches the signed-in person. Emails are not returned.
export function listAuthors(env = process.env, myEmail = "") {
  return Object.keys(env).map((k) => k.match(/^AUTHOR_([A-Z]+)_EMAIL$/)).filter(Boolean).map(([, key]) => ({
    first_name: key.charAt(0) + key.slice(1).toLowerCase(),
    name: env[`AUTHOR_${key}_NAME`] || key.charAt(0) + key.slice(1).toLowerCase(),
    mine: String(env[`AUTHOR_${key}_EMAIL`] || "").trim().toLowerCase() === String(myEmail || "").trim().toLowerCase(),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

function maskEmail(email) {
  const [user, domain] = email.split("@");
  return `${user.charAt(0)}${"*".repeat(Math.max(user.length - 1, 2))}@${domain}`;
}

const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const normTitle = (t) => String(t || "").trim().replace(/\s+/g, " ");
const cleanId = (id) => String(id || "").replace(/[^a-f0-9-]/gi, "");
// What an edit changed, kept on its submission record so the dashboard can show it later.
const EDIT_FIELDS = ["title", "summary", "body_markdown", "cover_image_url", "tags", "article_type", "type_fields", "skipped_sections"];
const editCopy = (before, article, changed) => ({
  slug: before.slug, title: article.title, changed, article,
  before: Object.fromEntries((changed || EDIT_FIELDS).map((k) => [k, before[k] ?? null])),
});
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

export function sniffImage(buf) {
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

function validateArticle({ title, summary, body_markdown, cover_image_url, tags }, { needBody = true } = {}) {
  const cleanTitle = normTitle(title);
  if (cleanTitle.length < 5 || cleanTitle.length > 160) throw new ApiError(400, "title is required (5–160 characters).");
  const body = String(body_markdown || "").trim();
  if (needBody && body.length < 50) throw new ApiError(400, "body_markdown is required (at least 50 characters).");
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

// The article to save: the shared fields, plus the type's fields when it has an article_type (lib/article-types.js).
// A typed article's body is built from its fields, so the page, the .md copy and search all say the same thing.
async function buildArticle(input, { store, now, fetchImpl, requireType = false }) {
  const type = TYPES[String(input.article_type || "").trim().toLowerCase()];
  const base = validateArticle(input, { needBody: !type || Boolean(type.freeBody) });
  let tr;
  try { tr = await checkTyped(input, base, { store, fetchImpl, now }, { requireType }); } catch (e) { if (e instanceof TypeError400) throw new ApiError(400, e.message); throw e; }
  if (!tr.typed) return { article: base, warnings: [] };
  const article = { ...base, ...tr.typed };
  if (!type.freeBody) article.body_markdown = typedMarkdown(article, new Date(now).toISOString());
  const lead = article.type_fields.figures?.[0] || article.type_fields.images?.[0];
  if (!article.cover_image_url && lead) article.cover_image_url = lead.image_url;
  return { article, warnings: tr.warnings };
}

const EMAIL = {
  publish: {
    intro: "An AI agent submitted this article to publish on agentized.com under your name:",
    button: "Review and publish",
    after: "The button opens a preview with a Publish button. If you did not expect this, ignore this email and nothing will be published.",
    last: "Nothing is published unless you click Publish.",
  },
  edit: {
    intro: "An AI agent wants to change this article on agentized.com:",
    button: "Review the changes",
    after: "The button opens a preview of the new version with an Update button. If you did not expect this, ignore this email and nothing will change.",
    last: "Nothing changes unless you click Update.",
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

// Checks whether this agent_id is trusted by the author and still under today's limit for this kind of action.
async function trustFor(author, agent_id, kind, { store, now }) {
  const id = cleanAgentId(agent_id);
  if (!id) return { hash: null, trust: null, ok: false };
  const hash = agentHash(author, id);
  const trust = await store.readRecord(trustPath(author.key, hash));
  const field = TRUST_FIELD[kind];
  const recent = trust ? (trust[field] || []).filter((t) => now - t < DAY) : [];
  return { hash, trust, recent, field, ok: Boolean(trust) && recent.length < DAILY_LIMIT[kind] };
}

// Records a trusted action and returns a fresh "Stop auto-publishing" link for the author's email.
async function useTrust(author, t, { store, now }) {
  const revokeToken = randomBytes(24).toString("base64url");
  await store.writeRecord(trustPath(author.key, t.hash), {
    ...t.trust, [t.field]: [...t.recent, now], revoke_hashes: [...(t.trust.revoke_hashes || []), sha256(revokeToken)].slice(-30),
  });
  return `${SITE}/approve?a=${author.key.toLowerCase()}&g=${t.hash}&t=${revokeToken}`;
}

// The email the author gets after a trusted agent acts without asking.
async function sendDoneEmail(author, kind, article, url, revokeLink, mailer) {
  const first = author.name.split(" ")[0];
  const w = DONE_EMAIL[kind];
  const text = [`Hi ${first},`, "", w.intro, "", `  "${article.title}"`, article.summary ? `  ${article.summary}` : null, "",
    `${w.button}: ${url}`, "", w.after, "", "---", `To make this agent ask you first again: ${revokeLink}`]
    .filter((l) => l !== null).join("\n");
  const html = emailFrame(first, w.intro, article, url, w.button, w.after,
    `To make this agent ask you first again: <a href="${esc(revokeLink)}" style="color:#1e7fe0;">Stop auto-publishing</a>`);
  await mailer.send({ to: author.email, subject: `${w.subject}: ${article.title.slice(0, 80)}`, text, html });
}

const TRUST_FIELD = { publish: "posts", edit: "edits", delete: "deletes" };
const DAILY_LIMIT = { publish: MAX_AUTO_POSTS_PER_DAY, edit: MAX_AUTO_EDITS_PER_DAY, delete: MAX_AUTO_POSTS_PER_DAY };
const DONE_EMAIL = {
  publish: { subject: "Published", button: "Read the article",
    intro: "Your AI agent published this article on agentized.com under your name. You allowed this agent to act without asking.",
    after: "If something is wrong, ask your agent to change or delete it." },
  edit: { subject: "Updated", button: "Read the article",
    intro: "Your AI agent changed this article on agentized.com. You allowed this agent to act without asking.",
    after: "If something is wrong, ask your agent to change it back." },
  delete: { subject: "Deleted", button: "See all articles",
    intro: "Your AI agent deleted this article from agentized.com. You allowed this agent to act without asking.",
    after: "It has been removed from the site, the article list, the sitemap and the feeds." },
};

const trustHint = (author, t, kind, button) => (t.trust
  ? ` (This agent already used its ${DAILY_LIMIT[kind]} ${kind === "edit" ? "edits" : kind === "delete" ? "deletes" : "posts"} for the last 24 hours, so this one needs a click.)`
  : t.hash ? ` If ${author.name} chooses "${button}, and don't ask next time", this agent_id can publish, edit and delete right away from then on.` : "");

export async function submitArticle(input, { store, mailer, env = process.env, now = Date.now() }) {
  const author = findAuthor(input.author_first_name, env);
  const built = await buildArticle(input, { store, now, fetchImpl: input._fetchImpl, requireType: true });
  const article = built.article, warnings = [...built.warnings, ...reviewArticle(article)], note = {};
  let t = await trustFor(author, input.agent_id, "publish", { store, now });
  // Sponsored articles are never auto-published: a person on our team clicks Publish.
  if (article.article_type === "sponsored") t = { ok: false, trust: false, person: true };
  // dry_run: check the article against the guidelines without saving it or emailing the author.
  if (input.dry_run) return { status: "not_submitted", dry_run: true, warnings, ready: warnings.length === 0, auto_publish: t.ok, ...note };

  if (t.ok) {
    const draft_id = randomUUID();
    const result = await publish(author, article, { store, now });
    const revokeLink = await useTrust(author, t, { store, now });
    await store.writeRecord(`drafts/${author.key}/${draft_id}.json`, {
      draft_id, author: author.key, status: "published", auto: true, url: result.url, published_at: result.published_at,
    });
    await notifySearchEngines([result.url, `${SITE}/articles`]);
    await sendDoneEmail(author, "publish", article, result.url, revokeLink, mailer);
    return {
      draft_id, status: "published", url: result.url, published_at: result.published_at, warnings, ...note,
      next_step: `Published. ${author.name} has allowed this agent to act without asking, and got an email with the link.`,
    };
  }

  const fields = { kind: "publish", article, ...(t.hash && !t.person ? { agent_hash: t.hash } : {}), ...(input.submitted_by ? { submitted_by: input.submitted_by, via: "dashboard" } : {}) };
  const { draft_id, expires_at } = await openApproval(author, fields, { store, mailer, now });
  return {
    draft_id,
    status: "awaiting_approval",
    sent_to: maskEmail(author.email),
    expires_at: new Date(expires_at).toISOString(),
    warnings, ...note,
    next_step: `${author.name} got an email with a "Review and publish" button. Nothing else is needed from you. ` +
      "Call get_submission with this draft_id to see whether it has been published." + (t.person ? " Sponsored articles always need a person on our team to approve them, even with an agent_id." : trustHint(author, t, "publish", "Publish")),
  };
}

// ---------- edit: same permission cycle as publishing ----------

// Fingerprint of a saved article. get_article returns it; send it back as base_version to make sure nobody changed
// the article in between.
export const articleVersion = (a) => createHash("sha256").update(JSON.stringify(a)).digest("hex").slice(0, 16);
const historyPrefix = (slug) => `articles-history/${String(slug).replace(/[^a-z0-9-]/g, "")}/`;

// Every saved version of an article before an edit replaced it, newest first.
export async function articleVersions(slug, { store }) {
  const blobs = await store.list(historyPrefix(slug));
  const recs = (await Promise.all(blobs.map((b) => store.readRecord(b.pathname)))).filter(Boolean);
  return recs.sort((a, b) => (a.saved_at < b.saved_at ? 1 : -1));
}

// Merge for edits: a field left out keeps its value; null clears it. Lists are replaced whole.
const mergeFields = (saved, sent) => {
  const out = { ...(saved || {}) };
  for (const [k, v] of Object.entries(sent && typeof sent === "object" && !Array.isArray(sent) ? sent : {})) { if (v === null) delete out[k]; else out[k] = v; }
  return out;
};

export async function editArticle(input, { store, mailer, env = process.env, now = Date.now() }) {
  const current = await getArticle(input.slug, { store });
  if (!current) throw new ApiError(404, "No published article with that slug.");
  const version = articleVersion(current);
  if (input.base_version && String(input.base_version) !== version) {
    throw new ApiError(409, "The article changed after you read it, so this edit wasn't made. Here is the current version: make your change to it and send base_version again.",
      { current_version: version, current: current });
  }
  // restore_version: put back a saved version (it goes through the same checks and approval as any edit).
  if (input.restore_version) {
    const old = (await articleVersions(current.slug, { store })).find((v) => v.version === String(input.restore_version));
    if (!old) throw new ApiError(404, "No saved version with that id. get_article lists them under versions.");
    for (const k of EDIT_FIELDS) if (input[k] === undefined) input = { ...input, [k]: old.article[k] ?? null };
  }
  const author = findAuthor(current.author.first_name, env); // the article's own author approves
  const pick = (k) => (input[k] !== undefined ? input[k] : current[k]);
  // Old articles with no type edit as before. Type fields merge with the saved ones (null clears one); a new type
  // starts empty, so all of its required fields must come in the same edit.
  // An old article that only has a type label (type_legacy) edits as before until its fields are sent.
  const legacy = Boolean(current.type_legacy) && input.type_fields === undefined && (input.article_type === undefined || input.article_type === current.article_type);
  const type = legacy ? null : input.article_type !== undefined ? input.article_type : current.article_type;
  const typedIn = type ? {
    article_type: type, skipped_sections: pick("skipped_sections"),
    type_fields: mergeFields(current.article_type === type && !input.restore_version ? current.type_fields : {}, input.type_fields),
  } : {};
  const blocks = [];
  let built = null;
  try {
    built = await buildArticle({
      title: pick("title"), summary: pick("summary"), body_markdown: pick("body_markdown"),
      cover_image_url: input.cover_image_url !== undefined ? input.cover_image_url : (type && !current.article_type ? undefined : current.cover_image_url), tags: pick("tags") ?? [], ...typedIn,
    }, { store, now: current.published_at ? Date.parse(current.published_at) : now, fetchImpl: input._fetchImpl });
  } catch (e) { if (!(e instanceof ApiError) || e.status !== 400) throw e; blocks.push(e.message); }
  const article = built?.article || { ...current, ...typedIn };
  if (legacy) Object.assign(article, { article_type: current.article_type, type_fields: current.type_fields ?? null, skipped_sections: current.skipped_sections ?? null });
  else if (built && current.type_legacy) article.type_legacy = false; // its fields are filled now
  const rules = legacy ? { blocks: [], needsPerson: false, correction: null } : editRules(current.type_legacy ? { ...current, article_type: null } : current, article, input, now);
  blocks.push(...rules.blocks);
  if (rules.correction && built) article.corrections = [...(current.corrections || []), { date: new Date(now).toISOString().slice(0, 10), ...rules.correction }];
  if (built && TYPES[article.article_type] && !TYPES[article.article_type].freeBody) article.body_markdown = typedMarkdown(article, current.published_at || new Date(now).toISOString());
  const changed = EDIT_FIELDS
    .filter((k) => JSON.stringify(article[k] ?? null) !== JSON.stringify(current[k] ?? (k === "tags" ? [] : null)));
  if (!changed.length && !blocks.length) throw new ApiError(400, "Nothing to change: send at least one field that is different from the live article.");
  const warnings = built ? [...built.warnings, ...reviewArticle(article)] : [];
  let t = await trustFor(author, input.agent_id, "edit", { store, now });
  if (rules.needsPerson) t = { ...t, ok: false, trust: false, person: true };
  const extra = { needs_person: rules.needsPerson, ...(rules.correction ? { correction: rules.correction } : {}) };
  if (input.dry_run) return { status: "not_submitted", dry_run: true, base_version: version, changed, blocks, warnings, ready: !blocks.length && warnings.length === 0, auto_publish: t.ok, ...extra };
  if (blocks.length) throw new ApiError(400, `This edit can't be made: ${blocks.join("; ")}.`, { blocks });

  if (t.ok) {
    const draft_id = randomUUID();
    const result = await applyEdit(current, article, { store, now, changed });
    const revokeLink = await useTrust(author, t, { store, now });
    await store.writeRecord(`drafts/${author.key}/${draft_id}.json`, {
      draft_id, author: author.key, kind: "edit", status: "updated", auto: true, url: result.url, updated_at: result.updated_at,
      submitted_at: now, ...editCopy(current, article, changed),
    });
    await notifySearchEngines([result.url, `${SITE}/articles`]);
    await sendDoneEmail(author, "edit", article, result.url, revokeLink, mailer);
    return { draft_id, status: "updated", url: result.url, updated_at: result.updated_at, changed, warnings, ...extra,
      next_step: `Updated. ${author.name} has allowed this agent to act without asking, and got an email with the link.` };
  }

  const fields = { kind: "edit", slug: current.slug, article, changed, base_version: version, ...(t.hash && !t.person ? { agent_hash: t.hash } : {}) };
  const { draft_id, expires_at } = await openApproval(author, fields, { store, mailer, now });
  return {
    draft_id, status: "awaiting_approval", sent_to: maskEmail(author.email), expires_at: new Date(expires_at).toISOString(), changed, warnings, ...extra,
    next_step: `${author.name} got an email with a "Review the changes" button. The live article does not change until they click Update. ` +
      "Call get_submission with this draft_id to check." + (t.person ? " This kind of edit always needs a person on our team to approve it, even with an agent_id." : trustHint(author, t, "edit", "Update")),
  };
}

// Overwrites the live article in place: same slug and publish date, plus updated_at. Images it no longer uses are removed.
async function applyEdit(current, article, { store, now, changed = null }) {
  // Keep the version being replaced, so it can be compared and restored (edit_article with restore_version).
  await store.writeRecord(`${historyPrefix(current.slug)}${now}.json`, { version: articleVersion(current), saved_at: new Date(now).toISOString(),
    changed: changed || EDIT_FIELDS.filter((k) => JSON.stringify(article[k] ?? null) !== JSON.stringify(current[k] ?? null)), article: current });
  const updated = { ...current, ...article, slug: current.slug, author: current.author, published_at: current.published_at,
    updated_at: new Date(now).toISOString() };
  await store.writeFile(`articles/${current.slug}.json`, Buffer.from(JSON.stringify(updated)), "application/json", true);
  const others = (await Promise.all((await store.list("articles/")).map((b) => store.readFile(b)))).filter(Boolean);
  const saved = (await articleVersions(current.slug, { store })).map((v) => v.article);
  const stillUsed = new Set([...others, ...saved].flatMap(mediaPaths));
  for (const path of new Set(mediaPaths(current))) if (!stillUsed.has(path)) await store.remove(path);
  return { slug: current.slug, url: `${SITE}/articles/${current.slug}`, updated_at: updated.updated_at };
}

// ---------- reset: the agent switches its author back to approving everything by email ----------

export async function resetAgentKey({ author_first_name, agent_id }, { store, mailer, env = process.env }) {
  const author = findAuthor(author_first_name, env);
  const id = cleanAgentId(agent_id);
  if (!id) throw new ApiError(400, "agent_id is required: send the agent_id you publish with.");
  const path = trustPath(author.key, agentHash(author, id));
  if (!(await store.readRecord(path))) {
    return { status: "not_trusted", next_step: `This agent_id was not allowed to act without asking for ${author.name}. Nothing changed; everything already needs approval by email.` };
  }
  await store.remove(path);
  const first = author.name.split(" ")[0];
  const intro = "At your request, your AI agent turned off its permission to publish, edit and delete without asking.";
  const after = "From now on, everything it sends will come to you by email first, with a button to approve it.";
  await mailer.send({
    to: author.email, subject: "Auto-publishing is off",
    text: [`Hi ${first},`, "", intro, "", after].join("\n"),
    html: emailFrame(first, intro, { title: "Manual approval is back on" }, `${SITE}/articles`, "See all articles", after, "Agentized articles"),
  });
  return { status: "reset", next_step: `Done. Every article, edit and delete from this agent_id now needs ${author.name}'s approval by email. ` +
    `To turn auto-publishing back on, ${author.name} picks "don't ask next time" on a future preview.` };
}

// Saves a pending request and emails the author a button to the /approve page. Used for publishing, editing and deleting.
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
  const subject = { delete: "Approve deleting", edit: "Approve changes", publish: "Approve article" }[fields.kind];
  await mailer.send({ to: author.email, subject: `${subject}: ${fields.article.title.slice(0, 80)}`, text, html });
  return { draft_id, expires_at };
}

// ---------- delete: email the article's author a Delete button ----------

export async function requestDeletion({ slug, agent_id }, { store, mailer, env = process.env, now = Date.now() }) {
  const article = await getArticle(slug, { store });
  if (!article) throw new ApiError(404, "No published article with that slug.");
  const author = findAuthor(article.author.first_name, env); // the article's own author approves
  const t = await trustFor(author, agent_id, "delete", { store, now });

  if (t.ok) {
    await deleteArticle(article.slug, { store });
    const draft_id = randomUUID();
    const revokeLink = await useTrust(author, t, { store, now });
    await store.writeRecord(`drafts/${author.key}/${draft_id}.json`, {
      draft_id, author: author.key, kind: "delete", status: "deleted", auto: true, slug: article.slug, deleted_at: new Date(now).toISOString(),
    });
    await notifySearchEngines([`${SITE}/articles/${article.slug}`, `${SITE}/articles`]);
    await sendDoneEmail(author, "delete", { title: article.title, summary: article.summary }, `${SITE}/articles`, revokeLink, mailer);
    return { draft_id, status: "deleted", slug: article.slug,
      next_step: `Deleted. ${author.name} has allowed this agent to act without asking, and got an email about it.` };
  }

  const fields = { kind: "delete", slug: article.slug, article, ...(t.hash ? { agent_hash: t.hash } : {}) };
  const { draft_id, expires_at } = await openApproval(author, fields, { store, mailer, now });
  return {
    draft_id,
    status: "awaiting_approval",
    sent_to: maskEmail(author.email),
    expires_at: new Date(expires_at).toISOString(),
    next_step: `${author.name} got an email with a "Review and delete" button. The article stays up until they click Delete. ` +
      "Call get_submission with this draft_id and the author's first name to check." + trustHint(author, t, "delete", "Delete"),
  };
}

// Paths of the agentized.com/media images an article uses (cover and body).
const mediaPaths = (a) => [a.cover_image_url, a.type_fields?.raw_data_url, ...(a.type_fields?.figures || []).map((g) => g?.image_url),
  ...[...(a.body_markdown || "").matchAll(/\((https:\/\/www\.agentized\.com\/media\/[^)\s]+)\)/g)].map((m) => m[1])]
  .filter((u) => typeof u === "string" && u.startsWith(`${SITE}/media/`))
  .map((u) => u.slice(`${SITE}/media/`.length));

// Removes the article and any images it uploaded, unless another article still uses them.
// Dashboard: delete articles right away (permission articles.delete). Removes the page, the article, its saved versions
// and the images no other article uses, and tells search engines.
export async function deleteArticlesNow(slugs, { store }) {
  const done = [], missing = [];
  for (const raw of [...new Set((Array.isArray(slugs) ? slugs : [slugs]).map((x) => String(x || "").replace(/[^a-z0-9-]/g, "")).filter(Boolean))].slice(0, 100)) {
    const a = await getArticle(raw, { store });
    if (!a) { missing.push(raw); continue; }
    await deleteArticle(raw, { store });
    done.push({ slug: raw, title: a.title });
  }
  if (!done.length && !missing.length) throw new ApiError(400, "Pick at least one article.");
  if (done.length) await notifySearchEngines([...done.map((x) => `${SITE}/articles/${x.slug}`), `${SITE}/articles`]);
  return { deleted: done, missing };
}

// Type labels for old articles (permission articles.settype): the label and the /articles filter only. The article keeps
// its page and edits as before until its type fields are sent with edit_article. The old version is saved as with edits.
export async function setTypeLabels(items, { store, now = Date.now() }) {
  const out = { set: [], skipped: [] };
  for (const it of (Array.isArray(items) ? items : []).slice(0, 200)) {
    const slug = String(it?.slug || "").replace(/[^a-z0-9-]/g, ""), type = String(it?.article_type || "").toLowerCase();
    if (!TYPES[type]) { out.skipped.push({ slug, reason: "unknown type" }); continue; }
    const a = slug ? await getArticle(slug, { store }) : null;
    if (!a) { out.skipped.push({ slug, reason: "no article with that slug" }); continue; }
    if (a.type_fields) { out.skipped.push({ slug, reason: `it already has its ${a.article_type} fields` }); continue; }
    if (a.article_type === type) { out.skipped.push({ slug, reason: "already set" }); continue; }
    await store.writeRecord(`${historyPrefix(slug)}${now}.json`, { version: articleVersion(a), saved_at: new Date(now).toISOString(), changed: ["article_type"], article: a });
    await store.writeFile(`articles/${slug}.json`, Buffer.from(JSON.stringify({ ...a, article_type: type, type_legacy: true })), "application/json", true);
    out.set.push({ slug, article_type: type, title: a.title });
  }
  return out;
}

async function deleteArticle(slug, { store }) {
  const article = await getArticle(slug, { store });
  if (!article) return;
  const others = (await Promise.all((await store.list("articles/"))
    .filter((b) => b.pathname !== `articles/${slug}.json`).map((b) => store.readFile(b)))).filter(Boolean);
  const stillUsed = new Set(others.flatMap(mediaPaths));
  const saved = await articleVersions(slug, { store });
  for (const path of new Set([article, ...saved.map((v) => v.article)].flatMap(mediaPaths))) if (!stillUsed.has(path)) await store.remove(path);
  for (const b of await store.list(historyPrefix(slug))) await store.remove(b.pathname);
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
  if (rec.status === "updated") throw new ApiError(410, `Already published: ${rec.url}`);
  if (rec.status === "rejected") throw new ApiError(410, "This article was declined, so it was not published.");
  if (rec.status === "unchanged") throw new ApiError(410, "You chose not to make these changes, so the article was not changed.");
  if (rec.status === "deleted") throw new ApiError(410, "This article was already deleted.");
  if (rec.status === "kept") throw new ApiError(410, "You chose to keep this article, so it was not deleted.");
  if (rec.expires_at < now) throw new ApiError(410, "This approval link has expired. Ask the agent to send it again.");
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
  return applyApproval({ key, path, rec, trusted: Boolean(params.trust && rec.agent_hash) }, { store, env, now });
}

async function applyApproval({ key, path, rec, trusted, by = null }, { store, env = process.env, now }) {
  const who = by ? { decided_by: by, decided_at: new Date(now).toISOString() } : {};
  const grant = async () => {
    if (trusted) await store.writeRecord(trustPath(key, rec.agent_hash), { author: key, granted_at: new Date(now).toISOString(), posts: [], edits: [], deletes: [], revoke_hashes: [] });
  };
  // Keep the token hash on every status record so the same link later shows what happened instead of "not valid".
  if (rec.kind === "delete") {
    await deleteArticle(rec.slug, { store });
    await grant();
    await store.writeRecord(path, { draft_id: rec.draft_id, author: key, kind: "delete", token_hash: rec.token_hash, status: "deleted",
      slug: rec.slug, deleted_at: new Date(now).toISOString(), ...who });
    return { status: "deleted", slug: rec.slug, trusted };
  }
  if (rec.kind === "edit") {
    const current = await getArticle(rec.slug, { store });
    if (!current) throw new ApiError(410, "This article was deleted after the change was requested, so there is nothing to update.");
    if (rec.base_version && articleVersion(current) !== rec.base_version) throw new ApiError(409, "The article was changed by another edit after this one was sent, so this one would undo it. Ask for the change again.");
    const result = await applyEdit(current, rec.article, { store, now, changed: rec.changed });
    await grant();
    await store.writeRecord(path, { draft_id: rec.draft_id, author: key, kind: "edit", token_hash: rec.token_hash, status: "updated",
      url: result.url, updated_at: result.updated_at, submitted_at: rec.submitted_at, ...editCopy(current, rec.article, rec.changed), ...who });
    return { status: "updated", ...result, trusted };
  }
  const result = await publish(findAuthor(key, env), rec.article, { store, now });
  await grant();
  await store.writeRecord(path, { draft_id: rec.draft_id, author: key, token_hash: rec.token_hash, status: "published", url: result.url, published_at: result.published_at,
    submitted_at: rec.submitted_at, title: rec.article?.title || null, ...who });
  return { status: "published", ...result, trusted };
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
  return applyRejection({ key, path, rec }, { store, now });
}
async function applyRejection({ key, path, rec, by = null }, { store, now }) {
  const status = rec.kind === "delete" ? "kept" : rec.kind === "edit" ? "unchanged" : "rejected";
  await store.writeRecord(path, { draft_id: rec.draft_id, author: key, kind: rec.kind, token_hash: rec.token_hash, status, decided_at: new Date(now).toISOString(),
    submitted_at: rec.submitted_at, ...(rec.slug ? { slug: rec.slug } : {}), ...(rec.article ? { article: rec.article, title: rec.article.title } : {}), ...(rec.changed ? { changed: rec.changed } : {}), ...(by ? { decided_by: by } : {}) });
  return { status };
}

// ---------- the dashboard's Submissions list: approve, deny or edit a pending request (permission articles.review) ----------
// No email link needed: the signed-in person's role allows it. Edits change the waiting copy; it stays pending.
export async function reviewDraft(session, { author, id, action, article }, { store, env = process.env, now = Date.now() }) {
  const key = authorKey(author), path = `drafts/${key}/${cleanId(id)}.json`;
  const rec = await store.readRecord(path);
  if (!rec) throw new ApiError(404, "That submission isn't there any more.");
  if (rec.status !== "pending") throw new ApiError(409, "This request was already decided.");
  if (rec.expires_at < now) throw new ApiError(410, "This request has expired. Ask the agent to send it again.");
  if (article && rec.kind !== "delete") {
    // A typed article keeps its type fields; its body is rebuilt from them (the dashboard edits the shared fields).
    const typed = rec.article?.article_type;
    const shared = validateArticle({ ...rec.article, ...article }, { needBody: !typed });
    const merged = typed ? { ...shared, article_type: typed, type_fields: rec.article.type_fields, skipped_sections: rec.article.skipped_sections || [] } : shared;
    if (typed) merged.body_markdown = typedMarkdown(merged, new Date(now).toISOString());
    const edited = Object.keys(merged).filter((f) => JSON.stringify(merged[f]) !== JSON.stringify(rec.article?.[f]));
    rec.article = merged;
    if (rec.kind === "edit" && edited.length) rec.changed = [...new Set([...(rec.changed || []), ...edited])];
    if (edited.length) { rec.reviewed_by = session.email; rec.reviewed_at = new Date(now).toISOString(); }
    if (action === "save") { await store.writeRecord(path, rec); return { status: "pending", edited }; }
  }
  if (action === "approve") return applyApproval({ key, path, rec, trusted: false, by: session.email }, { store, env, now });
  if (action === "deny") return applyRejection({ key, path, rec, by: session.email }, { store, now });
  if (action === "save") return { status: "pending", edited: [] };
  throw new ApiError(400, "Choose approve, deny or save.");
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
  if (rec.status === "published") return { status: "published", url: rec.url, published_at: rec.published_at };
  if (rec.status === "updated") return { status: "updated", url: rec.url, updated_at: rec.updated_at };
  return { status: rec.status };
}

// ---------- reading ----------

export async function listArticles({ store }) {
  const blobs = await store.list("articles/");
  const all = await Promise.all(blobs.map((b) => store.readFile(b)));
  return all.filter(Boolean)
    // Lists carry the type and its label flags, not the full type fields.
    .map(({ body_markdown, type_fields, skipped_sections, corrections, updates, ...meta }) => ({ ...meta,
      ...(meta.article_type === "blog" ? { opinion: Boolean(type_fields?.is_opinion) } : {}),
      ...(meta.article_type === "sponsored" ? { sponsor: type_fields?.sponsor_name || null, paid: Boolean(type_fields?.was_paid) } : {}) }))
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export async function getArticle(slug, { store }) {
  const clean = String(slug || "").replace(/[^a-z0-9-]/g, "");
  const blob = (await store.list(`articles/${clean}.json`)).find((b) => b.pathname === `articles/${clean}.json`);
  return blob ? store.readFile(blob) : null;
}
