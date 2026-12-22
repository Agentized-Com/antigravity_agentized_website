// People, profiles, roles and the activity log for the admin dashboard.
//   admin/people/<sha(email)>.json  one per person: profile (name, title, photo...), role, access on/off
//   admin/roles/<id>.json           one per role: switches (perms), group breakers, main switch, "everything"
//   admin/roles-config.json         default role for new people; written when the starting roles are created
//   admin/audit/<ts>-<rand>.json    one per change made in the dashboard: who, what, when
// What each permission means is in lib/permissions.js.
import { createHash, randomUUID } from "node:crypto";
import { AdminError, cleanEmail } from "./admin.js";
import { ALL_PERMS, DEFAULT_ROLES, GROUP_IDS, STARTING_DEFAULT_ROLE, groupOfPerm } from "./permissions.js";

const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const iso = (now) => new Date(now).toISOString();
const rolePath = (id) => `admin/roles/${id}.json`;
const personPath = (email) => `admin/people/${sha(cleanEmail(email))}.json`;
const CONFIG = "admin/roles-config.json";
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const MANAGE = ["roles.manage", "people.manage"];

// ---------- effective permissions ----------
// Main switch off: nothing. "Everything" on: every permission, including ones added later.
// A group breaker off cuts its switches without forgetting them.
export function effectivePerms(role) {
  if (!role || role.power === false) return new Set();
  const base = role.all ? ALL_PERMS : (role.perms || []).filter((p) => ALL_PERMS.includes(p));
  const off = new Set(role.breakers_off || []);
  return new Set(base.filter((p) => !off.has(groupOfPerm(p))));
}

// ---------- starting roles ----------
export async function rolesConfig(store, now = Date.now()) {
  const c = await store.readRecord(CONFIG);
  if (c) return c;
  // First run: write the starting roles, and make every account that already exists an Admin.
  for (const r of DEFAULT_ROLES) if (!(await store.readRecord(rolePath(r.id)))) {
    await store.writeRecord(rolePath(r.id), { ...r, power: true, breakers_off: [], created_at: iso(now), created_by: "system" });
  }
  for (const u of await store.list("admin/users/")) {
    const rec = await store.readRecord(u.pathname);
    if (rec?.email && !(await store.readRecord(personPath(rec.email)))) await store.writeRecord(personPath(rec.email), newPerson(rec.email, "admin", now));
  }
  const cfg = { default_role: STARTING_DEFAULT_ROLE, seeded_at: iso(now) };
  await store.writeRecord(CONFIG, cfg);
  return cfg;
}
const newPerson = (email, role, now) => ({ email: cleanEmail(email), role, name: "", title: "", department: "", phone: "", location: "", about: "", photo: "", disabled: false, joined: iso(now) });

async function allRoles(store) {
  const recs = await Promise.all((await store.list("admin/roles/")).map((b) => store.readRecord(b.pathname)));
  return recs.filter(Boolean);
}
async function allPeople(store) {
  const recs = await Promise.all((await store.list("admin/people/")).map((b) => store.readRecord(b.pathname)));
  return recs.filter(Boolean);
}
// Someone who can still manage both roles and people, so nobody gets locked out.
function hasManager(people, roles) {
  const byId = Object.fromEntries(roles.map((r) => [r.id, r]));
  return people.some((p) => !p.disabled && MANAGE.every((m) => effectivePerms(byId[p.role]).has(m)));
}
async function guard(store, { people, roles }) {
  if (!hasManager(people, roles)) throw new AdminError(400, "That would leave nobody who can manage people and roles. Keep at least one person whose role has both switched on.");
}

// ---------- who is asking ----------
export async function personFor(email, { store, now = Date.now() }) {
  const cfg = await rolesConfig(store, now);
  let p = await store.readRecord(personPath(email));
  if (!p) {
    // The first person in when nobody can manage roles becomes Admin; everyone after gets the default role.
    const role = hasManager(await allPeople(store), await allRoles(store)) ? cfg.default_role : "admin";
    p = newPerson(email, role, now);
    p.last_seen = iso(now);
    await store.writeRecord(personPath(email), p);
  } else if (!p.last_seen || now - Date.parse(p.last_seen) > 10 * 60e3) {
    p.last_seen = iso(now);
    await store.writeRecord(personPath(email), p);
  }
  return p;
}
export async function accessFor(session, { store, now = Date.now() }) {
  const person = await personFor(session.email, { store, now });
  if (person.disabled) throw new AdminError(403, "Your access to the dashboard is turned off. Ask an admin to turn it back on.");
  const role = await store.readRecord(rolePath(person.role));
  return { person, role, perms: effectivePerms(role) };
}
export const publicPerson = (p) => p && { email: p.email, name: p.name, title: p.title, department: p.department, phone: p.phone, location: p.location, about: p.about, photo: p.photo, role: p.role, disabled: Boolean(p.disabled), joined: p.joined, last_seen: p.last_seen,
  theme: p.theme === "dark" ? "dark" : "light", background_at: p.background?.at || null };

// ---------- profiles ----------
const PHOTO_MAX = 60000;
export async function saveProfile(session, body, { store, now = Date.now() }) {
  const email = cleanEmail(body.email || session.email);
  const p = await store.readRecord(personPath(email));
  if (!p) throw new AdminError(404, "No one with that address has signed in yet.");
  if (email !== session.email) sameRoleCheck(await allPeople(store), session, p); // your own profile is always yours to edit
  for (const [k, n] of [["name", 80], ["title", 80], ["department", 80], ["phone", 40], ["location", 80], ["about", 600]]) if (k in body) p[k] = clip(body[k], n);
  if (body.onboarded && email === session.email) p.onboarded_at = iso(now); // finished the welcome screen after setup
  if ("theme" in body && email === session.email) p.theme = body.theme === "dark" ? "dark" : "light"; // light / dark mode is yours alone
  if ("photo" in body) {
    const ph = String(body.photo || "");
    if (ph && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(ph)) throw new AdminError(400, "The picture must be a JPEG, PNG or WebP image.");
    if (ph.length > PHOTO_MAX) throw new AdminError(413, "That picture is too large. Try a smaller one.");
    p.photo = ph;
  }
  p.updated_at = iso(now); p.updated_by = session.email;
  await store.writeRecord(personPath(email), p);
  return publicPerson(p);
}
// Your background picture for the dashboard's content area. A file of its own (too big to keep in the profile),
// at admin/files/backgrounds/<sha(email)>. Only ever your own.
const BG_MAX = 2 * 1024 * 1024;
const bgPath = (email) => `admin/files/backgrounds/${sha(cleanEmail(email))}`;
export async function saveBackground(session, { data_url, remove }, { store, now = Date.now() }) {
  const p = await store.readRecord(personPath(session.email));
  if (!p) throw new AdminError(404, "Your profile isn't set up yet.");
  if (remove) { await store.remove(bgPath(session.email)).catch(() => {}); delete p.background; }
  else {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(data_url || ""));
    if (!m) throw new AdminError(400, "Send a JPEG, PNG or WebP picture.");
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > BG_MAX) throw new AdminError(413, "The picture must be 2 MB or less.");
    await store.writeFile(bgPath(session.email), buf, m[1], true);
    p.background = { type: m[1], size: buf.length, at: iso(now) };
  }
  p.updated_at = iso(now); p.updated_by = session.email;
  await store.writeRecord(personPath(session.email), p);
  return { background: p.background || null };
}
export async function myBackground(session, { store }) {
  const p = await store.readRecord(personPath(session.email));
  if (!p?.background) return { data_url: null };
  const file = await store.readBinary(bgPath(session.email));
  return { data_url: file ? `data:${p.background.type};base64,${file.buf.toString("base64")}` : null, at: p.background.at };
}

// Names and pictures for showing who added or changed things.
export async function profiles({ store }) {
  return (await allPeople(store)).map((p) => ({ email: p.email, name: p.name, title: p.title, photo: p.photo }));
}

// ---------- people ----------
export async function listPeople({ store }) {
  const people = await allPeople(store);
  const users = await Promise.all(people.map((p) => store.readRecord(`admin/users/${sha(p.email)}.json`)));
  return people.map((p, i) => ({ ...publicPerson(p), passkeys: users[i]?.passkeys?.length || 0, authenticator: Boolean(users[i]?.totp), password: Boolean(users[i]?.password) }))
    .sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email)));
}
// Hard rule: nobody changes their own role or access, or anyone who has the same role as them, or the role they're in.
// Someone with a different role (who has the switch for it) has to do it.
function sameRoleCheck(people, session, target) {
  const me = people.find((x) => x.email === session.email);
  if (target.email === session.email) throw new AdminError(403, "You can't change your own role or access. Ask someone with a different role.");
  if (me && me.role === target.role) throw new AdminError(403, "People with the same role can't change each other. Ask someone with a different role.");
}
function ownRoleCheck(people, session, roleId) {
  const me = people.find((x) => x.email === session.email);
  if (me && me.role === roleId) throw new AdminError(403, "You can't change or delete the role you're in. Ask someone with a different role.");
}

export async function updatePerson(session, { email: raw, role, disabled }, { store, now = Date.now() }) {
  const email = cleanEmail(raw);
  const people = await allPeople(store), roles = await allRoles(store);
  const p = people.find((x) => x.email === email);
  if (!p) throw new AdminError(404, "No one with that address has signed in yet.");
  sameRoleCheck(people, session, p);
  if (role !== undefined) { if (!roles.some((r) => r.id === role)) throw new AdminError(400, "Unknown role."); p.role = role; }
  if (disabled !== undefined) p.disabled = Boolean(disabled);
  await guard(store, { people, roles });
  p.updated_at = iso(now); p.updated_by = session.email;
  await store.writeRecord(personPath(email), p);
  if (p.disabled) { // end their open sessions
    for (const b of await store.list("admin/sessions/")) { const s = await store.readRecord(b.pathname); if (s?.email === email) await store.remove(b.pathname); }
  }
  return publicPerson(p);
}
// A setup link can name the role the new person starts with. Choosing anything but the default needs people.manage.
export async function presetPerson(email, role, { store, now = Date.now() }) {
  const roles = await allRoles(store);
  if (!roles.some((r) => r.id === role)) throw new AdminError(400, "Unknown role.");
  const existing = await store.readRecord(personPath(email));
  if (existing) return publicPerson(existing);
  const p = newPerson(email, role, now);
  await store.writeRecord(personPath(email), p);
  return publicPerson(p);
}

// ---------- roles ----------
export async function listRoles({ store, now = Date.now() }) {
  const cfg = await rolesConfig(store, now);
  const [roles, people] = await Promise.all([allRoles(store), allPeople(store)]);
  const order = DEFAULT_ROLES.map((r) => r.id);
  return {
    default_role: cfg.default_role,
    roles: roles.map((r) => ({ ...r, people: people.filter((p) => p.role === r.id).length }))
      .sort((a, b) => ((order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99)) || a.name.localeCompare(b.name)),
  };
}
export async function saveRole(session, { role: input }, { store, now = Date.now() }) {
  const name = clip(input?.name, 60);
  if (!name) throw new AdminError(400, "Give the role a name.");
  const roles = await allRoles(store), people = await allPeople(store);
  const id = input.id && roles.some((r) => r.id === input.id) ? input.id
    : `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "role"}-${randomUUID().slice(0, 6)}`;
  if (roles.some((r) => r.id !== id && r.name.toLowerCase() === name.toLowerCase())) throw new AdminError(400, "Another role already has that name.");
  const prev = roles.find((r) => r.id === id);
  if (prev) ownRoleCheck(people, session, id);
  const rec = {
    id, name, description: clip(input.description, 300),
    all: Boolean(input.all), power: input.power !== false,
    perms: [...new Set((input.perms || []).filter((p) => ALL_PERMS.includes(p)))],
    breakers_off: [...new Set((input.breakers_off || []).filter((g) => GROUP_IDS.includes(g)))],
    created_at: prev?.created_at || iso(now), created_by: prev?.created_by || session.email,
    updated_at: iso(now), updated_by: session.email,
  };
  await guard(store, { people, roles: roles.filter((r) => r.id !== id).concat(rec) });
  await store.writeRecord(rolePath(id), rec);
  return rec;
}
export async function deleteRole(session, { id, move_to }, { store, now = Date.now() }) {
  const roles = await allRoles(store), people = await allPeople(store);
  if (!roles.some((r) => r.id === id)) throw new AdminError(404, "Unknown role.");
  ownRoleCheck(people, session, id);
  const members = people.filter((p) => p.role === id);
  if (members.length && (!move_to || move_to === id || !roles.some((r) => r.id === move_to))) throw new AdminError(400, "Pick the role its people move to.");
  members.forEach((p) => (p.role = move_to));
  await guard(store, { people, roles: roles.filter((r) => r.id !== id) });
  for (const p of members) await store.writeRecord(personPath(p.email), { ...p, updated_at: iso(now), updated_by: session.email });
  const cfg = await rolesConfig(store, now);
  if (cfg.default_role === id) await store.writeRecord(CONFIG, { ...cfg, default_role: move_to || roles.find((r) => r.id !== id).id });
  await store.remove(rolePath(id));
  return { ok: true, moved: members.length };
}
export async function setDefaultRole({ role }, { store, now = Date.now() }) {
  if (!(await store.readRecord(rolePath(role)))) throw new AdminError(400, "Unknown role.");
  const cfg = await rolesConfig(store, now);
  await store.writeRecord(CONFIG, { ...cfg, default_role: role });
  return { ok: true };
}

// The old activity log (admin/audit/) merged into the master log: see describe() in lib/master-log.js.
