// Agent keys: a key a person makes (My account → Agent keys) so an AI agent can use the MCP tools as them.
// The agent gets that person's permissions, checked on every call, so a role change or turning their access off
// applies at once. The key is shown once; only its SHA-256 is stored:
//   admin/agent-keys/<sha(key)>.json  { id, owner, name, created_at, last_used, last_tool }
import { createHash, randomBytes } from "node:crypto";
import { AdminError, cleanEmail } from "./admin.js";
import { accessFor } from "./roles.js";
import { PERMISSION_GROUPS } from "./permissions.js";

const DIR = "admin/agent-keys/";
const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const MAX_KEYS = 10;
const pub = (r) => ({ id: r.id, owner: r.owner, name: r.name, created_at: r.created_at, last_used: r.last_used || null, last_tool: r.last_tool || null, read_only: !!r.read_only, expires_at: r.expires_at || null });
const EXPIRY_DAYS = [7, 30, 90, 365];

async function all(store) {
  const recs = await Promise.all((await store.list(DIR)).map((b) => store.readRecord(b.pathname).then((r) => r && { ...r, path: b.pathname })));
  return recs.filter(Boolean);
}

// expires_days: 7, 30, 90 or 365 (or none for a key that lasts until removed). read_only: the agent can only look.
export async function createAgentKey(session, { name, expires_days, read_only }, { store, now = Date.now() }) {
  const label = String(name || "").trim().slice(0, 60);
  if (!label) throw new AdminError(400, "Give the key a name, like Claude on my laptop.");
  const mine = (await all(store)).filter((r) => r.owner === session.email);
  if (mine.length >= MAX_KEYS) throw new AdminError(429, `You already have ${MAX_KEYS} keys. Remove one first.`);
  const key = `agz_${randomBytes(24).toString("base64url")}`, id = randomBytes(6).toString("hex");
  const days = expires_days ? Number(expires_days) : 0;
  if (days && !EXPIRY_DAYS.includes(days)) throw new AdminError(400, `expires_days must be one of ${EXPIRY_DAYS.join(", ")}, or empty for no expiry.`);
  const rec = { id, owner: cleanEmail(session.email), name: label, created_at: new Date(now).toISOString(), read_only: read_only === true,
    ...(days ? { expires_at: new Date(now + days * 864e5).toISOString() } : {}) };
  await store.writeRecord(`${DIR}${sha(key)}.json`, rec);
  return { key, ...pub(rec) };
}

export async function listAgentKeys(session, { everyone = false } = {}, { store }) {
  return (await all(store)).filter((r) => everyone || r.owner === session.email).map(pub).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

// Your own keys, or anyone's with agentkeys.manage.
export async function removeAgentKey(session, { id }, { store, perms }) {
  const r = (await all(store)).find((x) => x.id === String(id || ""));
  if (!r) throw new AdminError(404, "No key with that ID.");
  if (r.owner !== session.email && !perms.has("agentkeys.manage")) throw new AdminError(403, "You can only remove your own keys.");
  await store.remove(r.path);
  return { removed: r.id, owner: r.owner, name: r.name };
}

// For the MCP server: who this key acts for, and what they may do right now. Throws if the key is wrong, the person's
// access is off, or their role no longer allows agent keys.
// Every "see" switch (tier 1), e.g. leads.view or engagement.search.
const LOOK = new Set(PERMISSION_GROUPS.flatMap((g) => g.areas.flatMap((a) => a.perms.filter((p) => p.tier === 1).map((p) => `${a.id}.${p.id}`))));
export async function agentKeyAccess(key, tool, { store, now = Date.now() }) {
  const k = String(key || "").trim();
  if (!/^agz_[A-Za-z0-9_-]{20,64}$/.test(k)) throw new AdminError(401, "That account key isn't valid. Make one on agentized.com/admin → Sign-in & security → Agent keys.");
  const path = `${DIR}${sha(k)}.json`, rec = await store.readRecord(path);
  if (!rec) throw new AdminError(401, "That account key was removed or never existed.");
  if (rec.expires_at && Date.parse(rec.expires_at) <= now) throw new AdminError(401, `That account key expired on ${rec.expires_at.slice(0, 10)}. Make a new one on agentized.com/admin → Sign-in & security → Agent keys.`);
  const access = await accessFor({ email: rec.owner }, { store, now });
  if (!access.perms.has("agentkeys.view")) throw new AdminError(403, `${rec.owner}'s role no longer allows agent keys.`);
  await store.writeRecord(path, { ...rec, last_used: new Date(now).toISOString(), last_tool: tool || null });
  // A read-only key keeps only the person's "see" switches (tier 1), so it can look but never add, change or delete.
  const perms = rec.read_only ? new Set([...access.perms].filter((p) => LOOK.has(p))) : access.perms;
  return { email: rec.owner, perms, key_id: rec.id, key_name: rec.name, read_only: !!rec.read_only };
}
