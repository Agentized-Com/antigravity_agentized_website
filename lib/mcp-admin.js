// MCP monitor: per-tool on/off switches, a log of every tool call, and the agents trusted to act without asking.
// Used by api/mcp.js (checks the switch, writes the log) and api/admin.js (the dashboard's MCP page).
// Logs never hold an agent_id, image or file data, or article text: only who, what, when and the outcome.
import { createHash, randomUUID } from "node:crypto";
import { AdminError } from "./admin.js";

const SETTINGS = "mcp/settings.json";
const LOGS = "mcp/logs/";
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
const authorKey = (n) => String(n || "").trim().toUpperCase().replace(/[^A-Z]/g, "");

// Tools that take an agent_id, so trusted agents matter for them.
export const AGENT_TOOLS = ["submit_article", "submit_presentation", "edit_article", "request_delete_article", "reset_agent_key"];

export async function mcpSettings(store) {
  const s = await store.readRecord(SETTINGS).catch(() => null);
  return { disabled: Array.isArray(s?.disabled) ? s.disabled : [], changes: s?.changes || [] };
}
export async function setToolEnabled({ tool, enabled }, { store, session, tools, now = Date.now() }) {
  if (!tools.includes(tool)) throw new AdminError(400, "Unknown tool.");
  const s = await mcpSettings(store);
  const disabled = new Set(s.disabled);
  if (enabled) disabled.delete(tool); else disabled.add(tool);
  const changes = [{ tool, enabled: Boolean(enabled), by: session.email, at: new Date(now).toISOString() }, ...s.changes].slice(0, 50);
  await store.writeRecord(SETTINGS, { disabled: [...disabled], changes });
  return { disabled: [...disabled] };
}

// Short, safe summary of what was sent.
function summarizeArgs(a = {}) {
  const out = {};
  for (const k of ["author_first_name", "slug", "title", "draft_id", "dry_run", "alt", "id", "item", "status"]) {
    if (a[k] !== undefined && a[k] !== null && a[k] !== "") out[k] = typeof a[k] === "string" ? a[k].slice(0, 160) : a[k];
  }
  if (a.body_markdown) out.body_chars = String(a.body_markdown).length;
  if (a.data_base64) out.upload_kb = Math.round((String(a.data_base64).length * 0.75) / 1024);
  if (a.pptx_base64) out.pptx_kb = Math.round((String(a.pptx_base64).length * 0.75) / 1024);
  if (a.source_url) { try { out.source_host = new URL(a.source_url).host; } catch { /* ignore */ } }
  if (Array.isArray(a.tags)) out.tags = a.tags.slice(0, 8).map((t) => String(t).slice(0, 40));
  return out;
}
function summarizeResult(r) {
  if (!r || typeof r !== "object") return null;
  const out = {};
  for (const k of ["status", "slug", "url", "draft_id", "auto_publish", "ready", "published_at", "updated_at"]) if (r[k] !== undefined) out[k] = r[k];
  if (Array.isArray(r.warnings)) out.warnings = r.warnings.length;
  if (Array.isArray(r.articles)) out.articles = r.articles.length;
  return out;
}

// The agent is identified the same way trusted agents are stored (hash of author + agent_id), so the two line up.
export function agentRef(args = {}) {
  if (!args.agent_id || !args.author_first_name) return null;
  const key = authorKey(args.author_first_name);
  return key ? sha256(`${key}:${String(args.agent_id).trim()}`) : null;
}

export async function logCall(store, { tool, args, ok, error, ms, result, client, account, now = Date.now() }) {
  const rec = {
    account: account || null, // the person an account key acted for (never the key itself)
    at: new Date(now).toISOString(), tool, ok, ms, error: error ? String(error).slice(0, 300) : null,
    author: args?.author_first_name ? String(args.author_first_name).slice(0, 40) : null,
    agent: agentRef(args), args: summarizeArgs(args), result: ok ? summarizeResult(result) : null,
    client: client ? String(client).slice(0, 120) : null,
  };
  await store.writeRecord(`${LOGS}${String(tool).replace(/[^a-z_]/g, "")}/${now}-${randomUUID().slice(0, 8)}.json`, rec);
}

export async function toolLogs(tool, { store, limit = 100 }) {
  const items = (await store.list(`${LOGS}${String(tool).replace(/[^a-z_]/g, "")}/`))
    .sort((a, b) => b.pathname.localeCompare(a.pathname)).slice(0, limit);
  return (await Promise.all(items.map((b) => store.readRecord(b.pathname)))).filter(Boolean);
}
export async function logCounts(tools, { store, now = Date.now() }) {
  const out = {};
  for (const t of tools) {
    const keys = (await store.list(`${LOGS}${t}/`)).map((b) => Number(b.pathname.split("/").pop().split("-")[0]));
    out[t] = { total: keys.length, day: keys.filter((k) => now - k < 864e5).length, last: keys.length ? new Date(Math.max(...keys)).toISOString() : null };
  }
  return out;
}

// Agents an author has allowed to publish, edit and delete without asking (trust/<AUTHOR>/<hash>.json).
export async function trustedAgents({ store, env = process.env }) {
  const items = await store.list("trust/");
  const recs = await Promise.all(items.map(async (b) => ({ path: b.pathname, rec: await store.readRecord(b.pathname) })));
  return recs.filter((x) => x.rec).map(({ path, rec }) => {
    const [, author, file] = path.split("/");
    const key = author.toUpperCase();
    return {
      id: `${author}/${file.replace(/\.json$/, "")}`, author: env[`AUTHOR_${key}_NAME`] || key.charAt(0) + key.slice(1).toLowerCase(),
      agent: file.replace(/\.json$/, ""), granted_at: rec.granted_at || null,
      posts: (rec.posts || []).length, edits: (rec.edits || []).length, deletes: (rec.deletes || []).length,
      last_action: Math.max(0, ...(rec.posts || []), ...(rec.edits || []), ...(rec.deletes || [])) || null,
    };
  });
}
export async function removeTrustedAgent({ id }, { store }) {
  const m = String(id || "").match(/^([A-Za-z]+)\/([a-f0-9]{64})$/);
  if (!m) throw new AdminError(400, "Unknown agent.");
  await store.remove(`trust/${m[1]}/${m[2]}.json`);
  return { ok: true };
}
