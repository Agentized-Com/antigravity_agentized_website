// /api/admin?op=... (vercel.json rewrites /api/admin/:op here). The admin dashboard's API; see lib/admin.js.
// Sign-in ops are open (they only accept @agentized.com addresses); everything else needs the session cookie.
// POSTs must be JSON from this same site (Origin check), and nothing here sends CORS headers.
import {
  selfPasskeyOptions, selfPasskeyVerify, selfTotpFinish, selfTotpStart, setupTotpFinish, setupTotpStart, totpConfirm, totpLogin, totpRemove, totpStart, totpStatus,
  articleDetails, clearIntegration, integrations, saveIntegration,
  AdminError, clearCookie, createSetupLink, setupInfo, setupKeyOk, setupOptions, setupVerify, deleteItem, leads, listCollection, passkeyList, passkeyLoginOptions, passkeyLoginVerify,
  passkeyRegisterOptions, passkeyRegisterVerify, passkeyRemove, saveItem, sendCode, sessionCookie, sessionFor, signOut,
  startSignIn, verifyCode,
} from "../lib/admin.js";
import { COLLECTIONS } from "../lib/admin-schema.js";
import { listArticles } from "../lib/articles.js";
import { copyBlobPage } from "../lib/migrate.js";
import { AGENT_TOOLS, logCounts, mcpSettings, removeTrustedAgent, setToolEnabled, toolLogs, trustedAgents } from "../lib/mcp-admin.js";
import { TOOLS } from "./mcp.js";
import { DATA_MAP, dataMapCounts } from "../lib/data-map.js";
import { blobStore, mailer, store } from "../lib/runtime.js";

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
  "self-totp-start": (b, ctx) => selfTotpStart(b, ctx),
  "self-passkey-options": (b, ctx) => selfPasskeyOptions(b, ctx),
};
const SIGN_IN = { verify: verifyCode, "passkey-login-verify": passkeyLoginVerify, "setup-verify": setupVerify,
  "totp-login": totpLogin, "setup-totp-finish": setupTotpFinish, "self-totp-finish": selfTotpFinish,
  "self-passkey-verify": selfPasskeyVerify };

const GET = {
  me: async (s, ctx) => ({
    email: s.email, method: s.method, passkeys: await passkeyList(s, ctx), authenticator: await totpStatus(s, ctx), storage: store.backend, table: store.table || null,
    staging_url: STAGING, live_url: "https://www.agentized.com",
  }),
  schema: async () => ({ collections: COLLECTIONS }),
  leads: async (s, ctx) => ({ leads: await leads(ctx) }),
  articles: async (s, ctx) => ({ articles: await listArticles(ctx) }),
  list: async (s, ctx, q) => ({ items: await listCollection(q.get("col"), ctx) }),
  "article-details": (s, ctx) => articleDetails(ctx),
  integrations: async (s, ctx) => ({ integrations: await integrations(ctx) }),
  general: async () => ({
    email: { provider: "Nitrosend", configured: Boolean(process.env.NITROSEND_API_KEY), from: process.env.MAIL_FROM || null },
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
      counts: await logCounts(names, ctx), agents: await trustedAgents(ctx), changes: settings.changes.slice(0, 10),
    };
  },
  "data-map": async (s, ctx) => ({ map: DATA_MAP, counts: await dataMapCounts(ctx) }),
  "mcp-logs": async (s, ctx, q) => ({ logs: await toolLogs(q.get("tool"), ctx) }),
};
const POST = {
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
  "mcp-toggle": (s, ctx, b) => setToolEnabled(b, { ...ctx, session: s, tools: TOOLS.map((t) => t.name) }),
  "mcp-remove-agent": (s, ctx, b) => removeTrustedAgent(b, ctx),
  "setup-link": (s, ctx, b) => createSetupLink(b, { ...ctx, by: s.email }),
  // One page of the Blob -> DynamoDB copy. The page calls it again with `next` until it is null.
  copy: (s, ctx, b) => copyBlobPage({ to: store, from: blobStore, cursor: b.cursor || undefined }),
};

export default {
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
        if (text.length > 64 * 1024) throw new AdminError(413, "Too large.");
        try { body = JSON.parse(text || "{}"); } catch { throw new AdminError(400, "Send JSON."); }
      } else if (request.method !== "GET") throw new AdminError(405, "Use GET or POST.");

      // Bootstrap: make a setup link with the ADMIN_SETUP_KEY secret (header x-admin-setup-key), no session needed.
      if (request.method === "POST" && op === "setup-link" && request.headers.get("x-admin-setup-key")) {
        if (!setupKeyOk(request.headers.get("x-admin-setup-key"))) throw new AdminError(403, "Wrong setup key.");
        return reply(await createSetupLink(body, { ...ctx, by: "setup-key" }));
      }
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
      const table = request.method === "GET" ? GET : POST;
      if (!table[op]) throw new AdminError(404, "Unknown request.");
      return reply(await table[op](session, ctx, request.method === "GET" ? url.searchParams : body));
    } catch (err) {
      if (err instanceof AdminError) return reply({ error: err.message }, err.status);
      console.error(err);
      return reply({ error: err.message ? `Server error: ${err.message}` : "Server error." }, 500);
    }
  },
};
