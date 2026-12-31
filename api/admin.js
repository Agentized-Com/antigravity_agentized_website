// /api/admin?op=... (vercel.json rewrites /api/admin/:op here). The admin dashboard's API; see lib/admin.js.
// Sign-in ops are open (they only accept @agentized.com addresses); everything else needs the session cookie,
// and the person's role must allow the op (lib/permissions.js OP_PERMS; every op below must be listed there).
// POSTs must be JSON from this same site (Origin check), and nothing here sends CORS headers.
import {
  passwordLogin, passwordSet, passwordStatus, selfSetupBegin, setupPassword, setupSendCode, setupVerifyCode, setupTotpFinish, setupTotpStart, setupFinishWithoutKey, totpConfirm, totpLogin, totpRemove, totpStart, totpStatus,
  articleDetails, draftDetails, itemImage, saveItemImage, clearIntegration, lockIntegration, integrations, saveIntegration,
  AdminError, clearCookie, createSetupLink, setupInfo, setupKeyOk, setupOptions, setupVerify, deleteItem, leads, listCollection, passkeyList, passkeyLoginOptions, passkeyLoginVerify,
  passkeyRegisterOptions, passkeyRegisterVerify, passkeyRemove, saveItem, sendCode, sessionCookie, sessionFor, signOut,
  startSignIn, verifyCode,
} from "../lib/admin.js";
import { COLLECTIONS } from "../lib/admin-schema.js";
import { customerFromLead, importLeads, profileDoc, profileDocFile, profileNote } from "../lib/profiles.js";
import { TYPE_IDS, typeGuidelines } from "../lib/article-types.js";
import { uploadDataFile } from "../lib/data-files.js";
import { ApiError, deleteArticlesNow, listArticles, listAuthors, reviewDraft, setTypeLabels, submitArticle, uploadImage } from "../lib/articles.js";
import { copyBlobPage } from "../lib/migrate.js";
import { presentationDraft } from "../lib/pptx.js";
import { loadNews, newsFeed, saveNews, RICH } from "../lib/news.js";
import { createAgentKey, listAgentKeys, removeAgentKey } from "../lib/agent-keys.js";
import { AGENT_TOOLS, logCounts, mcpSettings, removeTrustedAgent, setToolEnabled, toolLogs, trustedAgents } from "../lib/mcp-admin.js";
import { TOOLS } from "./mcp.js";
import { DATA_MAP, dataMapCounts } from "../lib/data-map.js";
import { blobStore, mailer, store } from "../lib/runtime.js";
import { PERMISSION_GROUPS, TIERS, allowed, requiredPerm } from "../lib/permissions.js";
import {
  accessFor, deleteRole, listPeople, listRoles, presetPerson, profiles, publicPerson, rolesConfig, saveProfile, saveRole,
  setDefaultRole, updatePerson, saveBackground, myBackground,
} from "../lib/roles.js";
import { describe, forgetLogSettings, quiet, readLog, setActor, traced } from "../lib/master-log.js";
import { checkIndexing } from "../lib/search-console.js";
import { TAB } from "../lib/engagement-tabs.js";
import { trackStats } from "../lib/track.js";
import { saveTypeImage, typeImage, typeImages } from "../lib/type-images.js";
import { firewallStatus } from "../lib/vercel-firewall.js";
import { webAnalytics, articleViews, webSources, articleStats } from "../lib/vercel-analytics.js";
import { instagram, xStats } from "../lib/social.js";
import { socialSync, followerHistory, saveFollowers } from "../lib/social-sync.js";
import { DURATIONS, LogSettingsError, cleanup, loadSettings, logStats, logTypes, saveSettings } from "../lib/log-settings.js";

const STAGING = "https://antigravityagentizedwebsite-git-staging-wasin23s-projects.vercel.app";

function reply(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...headers },
  });
}
function siteOf(request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") || url.host;
  const proto = (request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "")).split(",")[0];
  return { rp: { id: host.split(":")[0], origin: `${proto}://${host}` }, secure: proto === "https" };
}

const OPEN = {
  start: (b, ctx) => startSignIn(b, ctx),
  code: (b, ctx) => sendCode(b, ctx),
  "passkey-login-options": (b, ctx) => passkeyLoginOptions(b, ctx),
  "setup-info": (b, ctx) => setupInfo(b, ctx),
  "setup-options": (b, ctx) => setupOptions(b, ctx),
  "setup-totp-start": (b, ctx) => setupTotpStart(b, ctx),
  "setup-finish-nokey": (b, ctx) => setupFinishWithoutKey(b, ctx),
  "setup-code": (b, ctx) => setupSendCode(b, ctx),
  "setup-code-verify": (b, ctx) => setupVerifyCode(b, ctx),
  "setup-password": (b, ctx) => setupPassword(b, ctx),
  "self-setup-begin": (b, ctx) => selfSetupBegin(b, ctx),
  // Step one of two: a right password doesn't sign in; the page then asks for a passkey (or a code).
  "password-login": (b, ctx) => passwordLogin(b, ctx),
};
const SIGN_IN = { verify: verifyCode, "passkey-login-verify": passkeyLoginVerify, "setup-verify": setupVerify,
  "totp-login": totpLogin, "setup-totp-finish": setupTotpFinish };

const COPY_LAST = "admin/copy-last.json";

function myAccess(access) {
  const on = access.perms;
  return {
    role: access.role ? { name: access.role.name, description: access.role.description || "" } : null,
    groups: PERMISSION_GROUPS.map((g) => ({ name: g.name, areas: g.areas.map((a) => {
      const perms = a.perms.map((p) => ({ name: p.name, tier: p.tier, on: on.has(`${a.id}.${p.id}`) }));
      const top = perms.filter((p) => p.on).reduce((m, p) => Math.max(m, p.tier), 0);
      return { name: a.name, level: top ? (TIERS.find((t) => t.level === top) || {}).name : "No access", on: perms.filter((p) => p.on).length, total: perms.length, perms };
    }) })),
  };
}

export const GET = {
  me: async (s, ctx, q, access) => ({
    email: s.email, method: s.method, profile: publicPerson(access.person),
    role: access.role ? { id: access.role.id, name: access.role.name } : null, perms: [...access.perms], passkeys: await passkeyList(s, ctx), authenticator: null, password: await passwordStatus(s, ctx), storage: store.backend, table: store.table || null,
    copy_last: await store.readRecord(COPY_LAST).catch(() => null),
    staging_url: STAGING, live_url: "https://www.agentized.com",
  }),
  schema: async () => ({ collections: COLLECTIONS }),
  leads: async (s, ctx) => ({ leads: await leads(ctx) }),
  articles: async (s, ctx) => ({ articles: await listArticles(ctx) }),
  list: async (s, ctx, q) => ({ items: await listCollection(q.get("col"), ctx) }),
  "article-details": (s, ctx) => articleDetails(ctx),
  social: async (s, ctx, q) => {
    const opt = { days: Number(q.get("days")) || 30, until: q.get("until") || "" };
    const end = opt.until || new Date().toISOString().slice(0, 10), start = new Date(Date.parse(`${end}T00:00:00Z`) - Math.min(Math.max(opt.days, 1), 730) * 864e5).toISOString().slice(0, 10);
    const [ig, x] = await Promise.all([instagram(ctx, opt), xStats(ctx, opt)]);
    // Opening the page also saves today's follower counts (the sync does this too), so the history starts right away.
    await Promise.all([["instagram", ig], ["x", x]].map(([net, r]) => (r.connected && !r.error ? saveFollowers(ctx.store, net, r.account).catch(() => {}) : null)));
    const [igF, xF] = await Promise.all([followerHistory(ctx, "instagram", { since: start, until: end }), followerHistory(ctx, "x", { since: start, until: end })]);
    return { instagram: { ...ig, followers: igF }, x: { ...x, followers: xF } };
  },
  "web-sources": (s, ctx, q) => webSources(ctx, { days: Number(q.get("days")) || 30, until: q.get("until") || "", path: q.get("path") || "", step: q.get("step") || "" }),
  "article-stats": (s, ctx, q) => articleStats(ctx, { since: q.get("since"), until: q.get("until") }),
  "article-views": (s, ctx, q) => articleViews(ctx, { since: q.get("since"), until: q.get("until"), step: q.get("step") || "day" }),
  "article-authors": async (s) => ({ authors: listAuthors(process.env, s.email) }),
  // Submit article form: each type's sections (which can be left out) and what it's for.
  "article-types": async () => ({ types: Object.fromEntries(TYPE_IDS.map((t) => [t, typeGuidelines(t)])) }),
  draft: (s, ctx, q) => draftDetails(ctx, q.get("author"), q.get("id")),
  // Onboarding: your role and what it lets you do, page by page.
  "my-access": (s, ctx, q, access) => myAccess(access),
  "my-background": (s, ctx) => myBackground(s, ctx),
  // A document on a lead's or customer's profile, as a data URL the page turns into a download.
  "profile-doc": async (s, ctx, q) => { const f = await profileDocFile(ctx, q.get("col"), q.get("id"), q.get("doc")); return { name: f.name, type: f.type, data_url: `data:${f.type};base64,${f.buf.toString("base64")}` }; },
  "item-image": (s, ctx, q) => itemImage(ctx, q.get("col"), q.get("id"), q.get("field")),
  integrations: async (s, ctx) => ({ integrations: await integrations(ctx) }),
  general: async () => ({
    email: { provider: "Resend", configured: Boolean(process.env.RESEND_API_KEY), from: process.env.MAIL_FROM || null },
    storage: { backend: store.backend, table: store.table || null },
    environment: process.env.VERCEL_ENV || "local", branch: process.env.VERCEL_GIT_COMMIT_REF || null,
    commit: (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || null,
    mcp_url: "https://www.agentized.com/api/mcp",
  }),
  mcp: async (s, ctx) => {
    const names = TOOLS.map((t) => t.name), settings = await mcpSettings(ctx.store);
    return {
      tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputs: Object.keys(t.inputSchema?.properties || {}),
        required: t.inputSchema?.required || [], enabled: !settings.disabled.includes(t.name), uses_agent: AGENT_TOOLS.includes(t.name) })),
      counts: await logCounts(names, ctx), agents: await trustedAgents(ctx), changes: settings.changes.slice(0, 10), environment: process.env.VERCEL_ENV || "local",
    };
  },
  "data-map": async (s, ctx) => ({ map: DATA_MAP, counts: await dataMapCounts(ctx) }),
  firewall: (s, ctx) => firewallStatus(ctx),
  "mcp-logs": async (s, ctx, q) => ({ logs: await toolLogs(q.get("tool"), ctx) }),
  profiles: async (s, ctx) => ({ profiles: await profiles(ctx) }),
  people: async (s, ctx) => ({ people: await listPeople(ctx) }),
  roles: async (s, ctx) => ({ ...(await listRoles(ctx)), groups: PERMISSION_GROUPS, tiers: TIERS }),
  // Engagement tabs load through lib/engagement-tabs.js, the same loaders the MCP tools use.
  engagement: async (s, ctx, q) => {
    const opts = { days: q.get("days"), until: q.get("until") || "" };
    const [front, web] = await Promise.all([TAB.site.load(ctx, opts), TAB.web.load(ctx, opts)]);
    return { ...front, ...web };
  },
  search: (s, ctx, q) => TAB.search.load(ctx, { days: q.get("days"), until: q.get("until") || "" }),
  news: (s, ctx, q, access) => newsFeed(ctx, access.perms),
  "type-images": async (s, ctx) => ({ pictures: await typeImages(ctx) }),
  "type-image": (s, ctx, q) => typeImage(ctx, q.get("unit")),
  "agent-keys": async (s, ctx, q) => ({ keys: await listAgentKeys(s, { everyone: q.get("all") === "1" }, ctx) }),
  "news-settings": async (s, ctx) => ({ ...(await loadNews(ctx.store)), rich: RICH, types: logTypes() }),
  "log-settings": async (s, ctx) => {
    const settings = await loadSettings(ctx.store);
    return { settings, types: logTypes(), durations: DURATIONS, stats: await logStats(ctx.store, settings), last_cleanup: await ctx.store.readRecord("admin/log-cleanup-last.json") };
  },
  "master-log": (s, ctx, q) => readLog(ctx, { days: Number(q.get("days")) || 7, unit: q.get("unit") || undefined, group: q.get("group") || undefined,
    action: q.get("action") || undefined, before: q.get("before") || undefined, limit: Number(q.get("limit")) || 200 }),
};
export const POST = {
  // Run the page indexing check now (it also runs every morning). At most once every 10 minutes.
  "search-index-check": async (s, ctx) => {
    const last = await ctx.store.readRecord("admin/search/indexing-history.json").catch(() => null);
    const latest = Object.keys(last?.days || {}).sort().pop();
    const snap = latest && (await ctx.store.readRecord(`admin/search/indexing/${latest}.json`).catch(() => null));
    if (snap && Date.now() - Date.parse(snap.at) < 600e3) throw new AdminError(429, "Checked less than 10 minutes ago. Try again shortly.");
    const r = await checkIndexing(ctx);
    if (!r.connected) throw new AdminError(400, "Google Search Console isn't set up (Settings → Integrations).");
    await describe(ctx.store, `Checked Google page indexing: ${r.indexed} indexed, ${r.not_indexed} not indexed`);
    return r;
  },
  save: (s, ctx, b) => saveItem(s, b, ctx),
  delete: (s, ctx, b) => deleteItem(b, ctx),
  "passkey-register-options": (s, ctx) => passkeyRegisterOptions(s, ctx),
  "passkey-register-verify": (s, ctx, b) => passkeyRegisterVerify(s, b, ctx),
  "passkey-remove": (s, ctx, b) => passkeyRemove(s, b, ctx),
  "totp-start": (s, ctx) => totpStart(s, ctx),
  "totp-confirm": (s, ctx, b) => totpConfirm(s, b, ctx),
  "totp-remove": (s, ctx) => totpRemove(s, ctx),
  "integration-save": (s, ctx, b) => saveIntegration(s, b, ctx),
  "integration-clear": (s, ctx, b) => clearIntegration(b, ctx),
  "integration-lock": (s, ctx, b) => lockIntegration(s, b, ctx),
  "social-sync": (s, ctx) => socialSync(ctx),
  "mcp-toggle": (s, ctx, b) => setToolEnabled(b, { ...ctx, session: s, tools: TOOLS.map((t) => t.name) }),
  "mcp-remove-agent": (s, ctx, b) => removeTrustedAgent(b, ctx),
  // A setup link can preset the new person's role; anything but the default role needs people.manage.
  "setup-link": async (s, ctx, b, access) => {
    const link = await createSetupLink(b, { ...ctx, by: s.email });
    if (b.role) {
      const cfg = await rolesConfig(ctx.store);
      if (b.role !== cfg.default_role && !access.perms.has("people.manage")) throw new AdminError(403, "Only people who can change roles can pick a role other than the default.");
      await presetPerson(link.email, b.role, ctx);
    }
    return link;
  },
  "profile-save": (s, ctx, b) => saveProfile(s, b, ctx),
  "news-settings-save": (s, ctx, b) => saveNews(s, b, ctx),
  "type-image-save": (s, ctx, b) => saveTypeImage(s, b, ctx),
  "agent-key-create": (s, ctx, b) => createAgentKey(s, b, ctx),
  "agent-key-remove": (s, ctx, b, access) => removeAgentKey(s, b, { ...ctx, perms: access.perms }),
  "background-save": (s, ctx, b) => saveBackground(s, b, ctx),
  "person-update": (s, ctx, b) => updatePerson(s, b, ctx),
  "log-settings-save": async (s, ctx, b, access) => { const r = await saveSettings(s, b.settings || {}, { ...ctx, perms: access.perms }); forgetLogSettings(); return r; },
  "log-cleanup-now": (s, ctx) => runCleanup(ctx.store, s.email),
  "item-image-save": (s, ctx, b) => saveItemImage(s, b, ctx),
  // Leads and customers: profile notes and documents, CSV/Excel import, and a customer profile from a closed lead (lib/profiles.js).
  "profile-note": (s, ctx, b) => profileNote(s, b, ctx),
  "profile-doc": (s, ctx, b) => profileDoc(s, b, ctx),
  "lead-import": (s, ctx, b) => importLeads(s, { data_base64: b.data_base64, csv_text: b.csv_text, filename: b.filename, stage: b.stage, source: b.source, dry_run: !!b.dry_run }, ctx),
  "customer-from-lead": (s, ctx, b) => customerFromLead(s, { lead_id: b.lead_id, item: b.item }, ctx),
  // Submit article (Articles page): the same checks, approval email and limits as the MCP tool submit_article.
  // No agent_id, so it never auto-publishes: the author always gets the "Review and publish" email.
  "article-check": (s, ctx, b) => submitArticle({ ...articleInput(b), dry_run: true }, ctx),
  "submission-review": (s, ctx, b) => reviewDraft(s, { author: b.author, id: b.id, action: b.action, article: b.article && typeof b.article === "object" ? b.article : null }, ctx),
  "article-submit": (s, ctx, b) => submitArticle({ ...articleInput(b), submitted_by: s.email }, ctx),
  "article-pptx": (s, ctx, b) => presentationDraft({ author_first_name: b.author_first_name, data_base64: b.data_base64, include_notes: b.include_notes !== false }, ctx),
  "article-delete": (s, ctx, b) => deleteArticlesNow(b.slugs, ctx),
  "article-data": (s, ctx, b) => uploadDataFile({ author_first_name: b.author_first_name, filename: b.filename, data_base64: b.data_base64 }, ctx),
  "article-set-type": (s, ctx, b) => setTypeLabels(b.items, ctx),
  "article-image": (s, ctx, b) => uploadImage({ author_first_name: b.author_first_name, data_base64: b.data_base64, alt: b.alt }, ctx),
  "password-set": (s, ctx, b) => passwordSet(s, b, ctx),
  "role-save": (s, ctx, b) => saveRole(s, b, ctx),
  "role-delete": (s, ctx, b) => deleteRole(s, b, ctx),
  "role-default": (s, ctx, b) => setDefaultRole(b, ctx),
  // One page of the Blob -> DynamoDB copy. The page calls it again with `next` until it is null.
  // Each run's totals add up in admin/copy-last.json so the Developer page can show when it last ran and how it went.
  copy: async (s, ctx, b) => {
    const r = await copyBlobPage({ to: store, from: blobStore, cursor: b.cursor || undefined });
    const prev = b.cursor ? await store.readRecord(COPY_LAST).catch(() => null) : null;
    const run = prev && !prev.finished_at ? prev : { started_at: new Date().toISOString(), by: s.email, copied: 0, skipped: 0, failed: 0 };
    run.copied += r.copied; run.skipped += r.skipped; run.failed += r.failed.length;
    if (!r.next) run.finished_at = new Date().toISOString();
    await store.writeRecord(COPY_LAST, run);
    return r;
  },
};

const articleInput = (b) => ({ author_first_name: b.author_first_name, title: b.title, summary: b.summary, body_markdown: b.body_markdown,
  skipped_sections: Array.isArray(b.skipped_sections) ? b.skipped_sections : undefined,
  cover_image_url: b.cover_image_url || undefined, tags: Array.isArray(b.tags) ? b.tags : [],
  article_type: b.article_type, type_fields: b.type_fields && typeof b.type_fields === "object" ? b.type_fields : undefined });

// Deletes master-log entries past their keep-for period (lib/log-settings.js).
async function runCleanup(store, by) {
  const r = await cleanup(store);
  await store.writeRecord("admin/log-cleanup-last.json", { at: new Date().toISOString(), by, ...r });
  return r;
}

// One line for the activity log per change. Return null for ops that change nothing worth logging.
const ONE = { leads: "lead", customers: "customer", finance: "income or cost entry", meetings: "meeting", outreach: "campaign", devnotes: "developer note", product: "tracker item", solutions: "solution" };
function activityText(op, b, r, me) {
  const col = COLLECTIONS[b.col], one = ONE[b.col] || col?.title.toLowerCase(), label = (item) => (item && col ? String(item[col.fields[0].name] ?? "") : "");
  switch (op) {
    case "save": return b.col === "leads" && b.id && r.stage_history?.at(-1)?.at === r.updated_at ? `Moved lead ${label(r)} to ${r.stage}` : `${b.id ? "Edited" : "Added"} ${one}: ${label(r)}`;
    case "profile-note": return `${r.removed ? "Deleted a note from" : b.note_id ? "Edited a note on" : "Added a note to"} ${one}: ${label(r.entry)}`;
    case "profile-doc": return `${r.removed ? `Removed the document ${r.doc.name} from` : `Uploaded the document ${r.doc.name} to`} ${one}: ${label(r.entry)}`;
    case "lead-import": return b.dry_run ? null : `Imported ${r.added} lead${r.added === 1 ? "" : "s"}${b.filename ? ` from ${b.filename}` : ""}${r.skipped.length ? ` (${r.skipped.length} skipped)` : ""}`;
    case "customer-from-lead": return `Made a customer profile for ${r.customer.name} from the closed lead ${r.lead_name}`;
    case "delete": return `Deleted ${one}${r.item ? `: ${label(r.item)}` : ""}`;
    case "item-image-save": return `${b.remove ? "Removed the" : "Uploaded a"} ${(col?.fields.find((f) => f.name === b.field)?.label || "image").replace(/\s*\(.*\)$/, "").toLowerCase()} ${b.remove ? "from" : "for"} ${one}: ${label(r)}`;
    case "submission-review": return `${{ approve: "Approved", deny: "Denied", save: "Edited" }[b.action] || "Reviewed"} a submission from ${b.author}${b.article?.title ? `: ${b.article.title}` : ""}${r.url ? ` (${r.url})` : ""}`;
    case "article-submit": return `Submitted an article for ${b.author_first_name}'s approval: ${b.title}`;
    case "article-image": return `Uploaded an article image for ${b.author_first_name}`;
    case "article-data": return `Uploaded a raw data file for ${b.author_first_name}: ${r.filename}`;
    case "article-delete": return r.deleted.length ? `Deleted ${r.deleted.length === 1 ? "the article" : `${r.deleted.length} articles`}: ${r.deleted.map((x) => x.title).join("; ")}` : null;
    case "article-set-type": return r.set.length ? `Set the type on ${r.set.length === 1 ? "an article" : `${r.set.length} articles`}: ${r.set.map((x) => `${x.title} (${x.article_type})`).join("; ")}` : null;
    case "article-pptx": return `Loaded a presentation into an article for ${b.author_first_name} (${r.slides_used} slides, ${r.pictures} pictures)`;
    case "passkey-register-verify": return "Added a passkey";
    case "passkey-remove": return "Removed a passkey";
    case "totp-confirm": return "Set up an authenticator app";
    case "totp-remove": return "Removed their authenticator app";
    case "profile-save": return r.email !== me ? `Edited ${r.email}'s profile` : Object.keys(b).every((k) => k === "theme") ? `Switched to ${r.theme} mode` : "Updated their profile";
    case "background-save": return b.remove ? "Went back to the default background" : "Set a new background picture";
    case "integration-save": return `Saved ${b.id} keys`;
    case "integration-clear": return `Removed ${b.id} keys`;
    case "password-set": return b.remove ? "Removed their password" : "Set a new password";
    case "social-sync": return `Checked Instagram and X (${r.instagram_new} new Instagram post${r.instagram_new === 1 ? "" : "s"})`;
    case "integration-lock": return `${b.locked ? "Locked" : "Unlocked"} the ${r.name} integration`;
    case "mcp-toggle": return `Turned MCP tool ${b.tool} ${b.enabled ? "on" : "off"}`;
    case "mcp-remove-agent": return `Removed an agent's access (${String(b.id || "").split("/")[0]})`;
    case "setup-link": return `Made a setup link for ${r.email}${b.role ? ` (role: ${b.role})` : ""}`;
    case "copy": return b.cursor ? null : "Started copying storage from Vercel Blob to DynamoDB";
    case "person-update": return b.role !== undefined ? `Changed ${r.email}'s role to ${r.role}` : `Turned ${r.email}'s access ${r.disabled ? "off" : "on"}`;
    case "role-save": return `${b.role?.id ? "Edited" : "Created"} role ${r.name}`;
    case "role-delete": return `Deleted role ${b.id}${r.moved ? ` (moved ${r.moved} ${r.moved === 1 ? "person" : "people"} to ${b.move_to})` : ""}`;
    case "log-settings-save": return "Changed log settings";
    case "agent-key-create": return `Made an agent key "${r.name}"${r.read_only ? " (read only)" : ""}${r.expires_at ? `, expires ${r.expires_at.slice(0, 10)}` : ", no expiry"}`;
    case "agent-key-remove": return r.owner === me ? `Removed their agent key "${r.name}"` : `Removed ${r.owner}'s agent key "${r.name}"`;
    case "type-image-save": return b.remove ? `Went back to the default picture for ${r.name}` : `Set a new picture for ${r.name}`;
    case "news-settings-save": return `Changed what shows in the News feed (${r.units.length} log types)`;
    case "log-cleanup-now": return `Ran the master log cleanup (removed ${r.removed}${r.left ? `, ${r.left} left for the next run` : ""})`;
    case "role-default": return `Made ${b.role} the role new people get`;
    default: return null;
  }
}

export default traced("Admin dashboard", {
  async fetch(request) {
    const url = new URL(request.url), op = url.searchParams.get("op") || "", { rp, secure } = siteOf(request);
    const ctx = { store, mailer, rp, ip: (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown" };
    try {
      let body = {};
      if (request.method === "POST") {
        const origin = request.headers.get("origin");
        if (origin && origin !== rp.origin) throw new AdminError(403, "Cross-site request refused.");
        if (!/application\/json/i.test(request.headers.get("content-type") || "")) throw new AdminError(415, "Send JSON.");
        const text = await request.text();
        if (text.length > (op === "item-image-save" ? 3 * 1024 * 1024 : op === "profile-doc" || op === "lead-import" ? 4.4 * 1024 * 1024 : op === "article-image" || op === "article-pptx" || op === "article-data" ? 4.4 * 1024 * 1024 : op === "background-save" || op === "type-image-save" ? 3 * 1024 * 1024 : op.startsWith("article-") ? 400 * 1024 : 64 * 1024)) throw new AdminError(413, "Too large.");
        try { body = JSON.parse(text || "{}"); } catch { throw new AdminError(400, "Send JSON."); }
      } else if (request.method !== "GET") throw new AdminError(405, "Use GET or POST.");

      // Nightly cleanup (vercel.json cron). It only deletes what the log settings say has expired, so it is safe to call;
      // it runs at most once an hour unless the request carries the CRON_SECRET.
      if (request.method === "GET" && op === "log-cleanup") {
        const secret = process.env.CRON_SECRET, authed = secret && request.headers.get("authorization") === `Bearer ${secret}`;
        if (secret && !authed) throw new AdminError(401, "Not allowed.");
        const last = await store.readRecord("admin/log-cleanup-last.json");
        if (!authed && last && Date.now() - Date.parse(last.at) < 3600e3) return reply({ ok: true, skipped: "Ran less than an hour ago." });
        setActor("Nightly cleanup");
        return reply({ ok: true, ...(await runCleanup(store, "Nightly cleanup")) });
      }
      // Every 15 minutes (vercel.json cron): save new Instagram posts and today's follower counts (lib/social-sync.js).
      if (request.method === "GET" && op === "social-sync") {
        const secret = process.env.CRON_SECRET, authed = secret && request.headers.get("authorization") === `Bearer ${secret}`;
        if (!authed) throw new AdminError(401, "Not allowed.");
        setActor("Social media sync");
        return reply({ ok: true, ...(await socialSync(ctx)) });
      }
      // Every morning (vercel.json cron): check which pages Google has indexed (lib/search-console.js).
      if (request.method === "GET" && op === "search-indexing") {
        const secret = process.env.CRON_SECRET, authed = secret && request.headers.get("authorization") === `Bearer ${secret}`;
        if (!authed) throw new AdminError(401, "Not allowed.");
        setActor("Daily indexing check");
        return reply({ ok: true, ...(await checkIndexing(ctx)) });
      }
      // Bootstrap: make a setup link with the ADMIN_SETUP_KEY secret (header x-admin-setup-key), no session needed.
      if (request.method === "POST" && op === "setup-link" && request.headers.get("x-admin-setup-key")) {
        if (!setupKeyOk(request.headers.get("x-admin-setup-key"))) throw new AdminError(403, "Wrong setup key.");
        return reply(await createSetupLink(body, { ...ctx, by: "setup-key" }));
      }
      if (OPEN[op] || SIGN_IN[op]) setActor(typeof body.email === "string" ? body.email.trim().toLowerCase() : null);
      if (request.method === "POST" && OPEN[op]) return reply(await OPEN[op](body, ctx));
      if (request.method === "POST" && SIGN_IN[op]) {
        const { token, email } = await SIGN_IN[op](body, ctx);
        return reply({ ok: true, email }, 200, { "Set-Cookie": sessionCookie(token, secure) });
      }
      if (request.method === "POST" && op === "signout") {
        await signOut(request, ctx);
        return reply({ ok: true }, 200, { "Set-Cookie": clearCookie(secure) });
      }
      const session = await sessionFor(request, ctx);
      if (!session) return reply({ error: "Sign in first." }, 401);
      setActor(session.email);
      if (op === "copy") quiet(); // the bulk copy would flood the master log
      const table = request.method === "GET" ? GET : POST;
      if (!table[op]) throw new AdminError(404, "Unknown request.");
      const input = request.method === "GET" ? url.searchParams : body;
      const access = await accessFor(session, ctx);
      if (!allowed(access.perms, requiredPerm(request.method, op, input, session))) throw new AdminError(403, "Your role doesn't allow this. Ask an admin to change your role.");
      const result = await table[op](session, ctx, input, access);
      if (request.method === "POST") {
        const text = activityText(op, body, result, session.email);
        if (text) await describe(store, text, { "log-cleanup-now": "log_settings", copy: "copy_runs" }[op]);
      }
      return reply(result);
    } catch (err) {
      if (err instanceof AdminError || err instanceof LogSettingsError || err instanceof ApiError) return reply({ error: err.message }, err.status);
      console.error(err);
      return reply({ error: err.message ? `Server error: ${err.message}` : "Server error." }, 500);
    }
  },
});
