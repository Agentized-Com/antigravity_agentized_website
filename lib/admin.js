// Admin dashboard (/admin): sign-in and data. Only @agentized.com addresses can sign in.
// Sign-in: type your email, then the 6-digit code from your authenticator app (or a passkey, if you added one).
// The authenticator is set up from a one-time setup link, or directly on staging (which sits behind the Vercel login).
// An emailed 6-digit code is the fallback. Sessions last 12 hours (HttpOnly cookie).
// Everything is kept in the site store under admin/ (DynamoDB when connected).
import { createHash, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { stripHidden } from "./injection.js";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from "@simplewebauthn/server";
import QRCode from "qrcode";
import { AGENT_KPIS, COLLECTIONS, INTEGRATIONS } from "./admin-schema.js";
import { checkTotp, newSecret, otpauthUrl } from "./totp.js";

export const COOKIE = "agz_admin";
export const SESSION_MS = 12 * 3600e3, CODE_MS = 10 * 60e3, CHALLENGE_MS = 5 * 60e3;
const MAX_CODE_TRIES = 5, MAX_CODES_PER_HOUR = 5, MAX_STARTS_PER_IP_HOUR = 30;

export class AdminError extends Error { constructor(status, message) { super(message); this.status = status; } }

const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const b64u = (buf) => Buffer.from(buf).toString("base64url");
export const cleanEmail = (e) => String(e || "").trim().toLowerCase();
export function checkEmail(e) {
  const email = cleanEmail(e);
  if (!/^[a-z0-9._%+-]+@agentized\.com$/.test(email)) throw new AdminError(403, "Only @agentized.com email addresses can sign in.");
  return email;
}
const userPath = (email) => `admin/users/${sha(email)}.json`;

async function rateLimit(store, prefix, max, windowMs, now) {
  const recent = (await store.list(prefix)).filter((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - windowMs);
  if (recent.length >= max) throw new AdminError(429, "Too many attempts. Wait a few minutes and try again.");
  await store.writeRecord(`${prefix}${now}-${randomUUID().slice(0, 8)}.json`, { at: new Date(now).toISOString() });
}

// ---------- sign-in step 1: what can this address sign in with? ----------
export async function startSignIn({ email: raw }, { store, ip = "unknown", now = Date.now() }) {
  const email = checkEmail(raw);
  await rateLimit(store, `admin/rate/start/${sha(ip).slice(0, 24)}/`, MAX_STARTS_PER_IP_HOUR, 3600e3, now);
  const user = await store.readRecord(userPath(email));
  return { email, passkey: Boolean(user?.passkeys?.length), authenticator: false, password: Boolean(user?.password),
    self_setup: selfSetupAllowed() && !user?.totp && !user?.passkeys?.length && !user?.password };
}

// ---------- passwords ----------
// The password is the first step of sign-in, never enough on its own: after it comes a passkey (Windows Hello,
// Face ID, Touch ID), or the authenticator code or an emailed code when there's no passkey on that site.
// Stored only as a salted scrypt hash in the account record (admin/users/). Set during setup, changed under Sign-in & security.
export const MIN_PASSWORD = 10;
const MAX_PASSWORD_TRIES = 6;
function checkNewPassword(pw, email) {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD) throw new AdminError(400, `Use at least ${MIN_PASSWORD} characters.`);
  if (pw.length > 200) throw new AdminError(400, "That password is too long (200 characters at most).");
  const local = email.split("@")[0];
  if (local.length >= 3 && pw.toLowerCase().includes(local)) throw new AdminError(400, "Don't use your email name in the password.");
  if (/^(.)\1+$/.test(pw) || /^(?:0123456789|1234567890|password|qwertyuiop)/i.test(pw)) throw new AdminError(400, "That password is too easy to guess.");
}
function hashPassword(pw, now) {
  const salt = randomBytes(16);
  return { algo: "scrypt", salt: b64u(salt), hash: b64u(scryptSync(pw, salt, 64)), set_at: new Date(now).toISOString() };
}
function passwordMatches(pw, rec) {
  if (!rec?.salt || !rec?.hash || typeof pw !== "string") return false;
  const got = scryptSync(pw, Buffer.from(rec.salt, "base64url"), 64), want = Buffer.from(rec.hash, "base64url");
  return got.length === want.length && timingSafeEqual(got, want);
}
async function storePassword(email, pw, { store, now }) {
  checkNewPassword(pw, email);
  const user = (await store.readRecord(userPath(email))) || { email, passkeys: [] };
  user.password = hashPassword(pw, now);
  await store.writeRecord(userPath(email), user);
}
export async function passwordLogin({ email: raw, password }, { store, now = Date.now() }) {
  const email = checkEmail(raw);
  await rateLimit(store, `admin/rate/pw/${sha(email).slice(0, 24)}/`, MAX_PASSWORD_TRIES, 10 * 60e3, now);
  const user = await store.readRecord(userPath(email));
  if (!passwordMatches(password, user?.password)) throw new AdminError(401, "Wrong email or password.");
  user.password.last_used = new Date(now).toISOString();
  await store.writeRecord(userPath(email), user);
  // No session yet: the page goes on to the second step.
  return { ok: true, next: user.passkeys?.length ? "passkey" : "code", passkey: Boolean(user.passkeys?.length), authenticator: false };
}
// Signed in: set, change (current password needed when one is set) or remove your own password.
export async function passwordSet(session, { current, password, remove }, { store, now = Date.now() }) {
  const user = (await store.readRecord(userPath(session.email))) || { email: session.email, passkeys: [] };
  if (user.password && !passwordMatches(current, user.password)) throw new AdminError(401, "Your current password isn't right.");
  if (remove) { delete user.password; await store.writeRecord(userPath(session.email), user); return { ok: true, removed: true }; }
  await storePassword(session.email, password, { store, now });
  return { ok: true };
}
export async function passwordStatus(session, { store }) {
  const p = (await store.readRecord(userPath(session.email)))?.password;
  return p ? { set_at: p.set_at, last_used: p.last_used || null } : null;
}

// ---------- emailed code ----------
export async function sendCode({ email: raw }, { store, mailer, now = Date.now() }) {
  const email = checkEmail(raw);
  await rateLimit(store, `admin/rate/code/${sha(email).slice(0, 24)}/`, MAX_CODES_PER_HOUR, 3600e3, now);
  const code = String(randomInt(0, 1e6)).padStart(6, "0");
  await store.writeRecord(`admin/codes/${sha(email)}.json`, { hash: sha(`${email}:${code}`), exp: now + CODE_MS, tries: 0 });
  await mailer.send({
    to: email, subject: `Your Agentized admin code: ${code}`,
    text: [`Your sign-in code for the Agentized admin dashboard is:`, ``, code, ``,
      `It works once and expires in 10 minutes. If you didn't try to sign in, ignore this email.`].join("\n"),
  });
  return { ok: true, sent_to: email };
}

export async function verifyCode({ email: raw, code }, { store, now = Date.now() }) {
  const email = checkEmail(raw);
  const path = `admin/codes/${sha(email)}.json`;
  const rec = await store.readRecord(path);
  if (!rec || rec.exp < now) throw new AdminError(401, "That code has expired. Send a new one.");
  if (rec.tries >= MAX_CODE_TRIES) { await store.remove(path); throw new AdminError(429, "Too many wrong codes. Send a new one."); }
  const given = Buffer.from(sha(`${email}:${String(code || "").replace(/\D/g, "")}`)), want = Buffer.from(rec.hash);
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    await store.writeRecord(path, { ...rec, tries: rec.tries + 1 });
    throw new AdminError(401, `Wrong code. ${MAX_CODE_TRIES - rec.tries - 1} tries left.`);
  }
  await store.remove(path);
  return createSession(email, { store, now, method: "code" });
}

// ---------- sessions ----------
async function createSession(email, { store, now, method }) {
  const token = b64u(randomBytes(32));
  await store.writeRecord(`admin/sessions/${sha(token)}.json`, { email, method, exp: now + SESSION_MS, created: new Date(now).toISOString() });
  return { token, email };
}
export function tokenFrom(request) {
  const m = (request.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`));
  return m ? m[1] : null;
}
export async function sessionFor(request, { store, now = Date.now() }) {
  const token = tokenFrom(request);
  if (!token) return null;
  const s = await store.readRecord(`admin/sessions/${sha(token)}.json`);
  return s && s.exp > now ? { ...s, token } : null;
}
export async function signOut(request, { store }) {
  const token = tokenFrom(request);
  if (token) await store.remove(`admin/sessions/${sha(token)}.json`);
}
export const sessionCookie = (token, secure = true) =>
  `${COOKIE}=${token}; Path=/; HttpOnly;${secure ? " Secure;" : ""} SameSite=Strict; Max-Age=${SESSION_MS / 1000}`;
export const clearCookie = (secure = true) => `${COOKIE}=; Path=/; HttpOnly;${secure ? " Secure;" : ""} SameSite=Strict; Max-Age=0`;

// ---------- passkeys ----------
// rp: { id: hostname, origin: "https://host" }, taken from the request so staging and live each get their own passkeys.
async function saveChallenge(store, data, now) {
  const id = randomUUID();
  await store.writeRecord(`admin/challenges/${id}.json`, { ...data, exp: now + CHALLENGE_MS });
  return id;
}
async function takeChallenge(store, id, kind, now) {
  const path = `admin/challenges/${String(id || "").replace(/[^a-f0-9-]/g, "")}.json`;
  const c = await store.readRecord(path);
  if (c) await store.remove(path);
  if (!c || c.kind !== kind || c.exp < now) throw new AdminError(401, "The passkey request expired. Try again.");
  return c;
}

export async function passkeyLoginOptions({ email: raw }, { store, rp, now = Date.now() }) {
  const email = checkEmail(raw);
  const user = await store.readRecord(userPath(email));
  if (!user || !user.passkeys?.length) throw new AdminError(404, "No passkey is set up for this address yet. Use the emailed code.");
  const options = await generateAuthenticationOptions({
    rpID: rp.id, userVerification: "required",
    allowCredentials: user.passkeys.map((p) => ({ id: p.id, transports: p.transports })),
  });
  return { options, challenge_id: await saveChallenge(store, { kind: "login", email, challenge: options.challenge }, now) };
}

export async function passkeyLoginVerify({ challenge_id, response }, { store, rp, now = Date.now() }) {
  const c = await takeChallenge(store, challenge_id, "login", now);
  const user = await store.readRecord(userPath(c.email));
  const cred = user?.passkeys?.find((p) => p.id === response?.id);
  if (!cred) throw new AdminError(401, "That passkey isn't registered for this address.");
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response, expectedChallenge: c.challenge, expectedOrigin: rp.origin, expectedRPID: rp.id, requireUserVerification: true,
      credential: { id: cred.id, publicKey: Buffer.from(cred.publicKey, "base64url"), counter: cred.counter, transports: cred.transports },
    });
  } catch (err) { throw new AdminError(401, `Passkey check failed: ${err.message}`); }
  if (!v.verified) throw new AdminError(401, "Passkey check failed.");
  cred.counter = v.authenticationInfo.newCounter;
  cred.last_used = new Date(now).toISOString();
  await store.writeRecord(userPath(c.email), user);
  return createSession(c.email, { store, now, method: "passkey" });
}

export async function passkeyRegisterOptions(session, { store, rp, now = Date.now() }) {
  const user = (await store.readRecord(userPath(session.email))) || { email: session.email, passkeys: [] };
  const options = await generateRegistrationOptions({
    rpName: "Agentized Admin", rpID: rp.id, userName: session.email, userDisplayName: session.email,
    userID: Buffer.from(sha(session.email).slice(0, 32), "hex"), attestationType: "none",
    excludeCredentials: user.passkeys.map((p) => ({ id: p.id, transports: p.transports })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });
  return { options, challenge_id: await saveChallenge(store, { kind: "register", email: session.email, challenge: options.challenge }, now) };
}

export async function passkeyRegisterVerify(session, { challenge_id, response, name }, { store, rp, now = Date.now() }) {
  const c = await takeChallenge(store, challenge_id, "register", now);
  if (c.email !== session.email) throw new AdminError(403, "That passkey request belongs to someone else.");
  let v;
  try {
    v = await verifyRegistrationResponse({
      response, expectedChallenge: c.challenge, expectedOrigin: rp.origin, expectedRPID: rp.id, requireUserVerification: true,
    });
  } catch (err) { throw new AdminError(400, `Could not add the passkey: ${err.message}`); }
  if (!v.verified) throw new AdminError(400, "Could not add the passkey.");
  const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
  const user = (await store.readRecord(userPath(session.email))) || { email: session.email, passkeys: [] };
  user.passkeys = user.passkeys.filter((p) => p.id !== credential.id).concat({
    id: credential.id, publicKey: b64u(credential.publicKey), counter: credential.counter, transports: credential.transports || [],
    device: credentialDeviceType, backed_up: credentialBackedUp, name: String(name || "Passkey").slice(0, 60), created: new Date(now).toISOString(),
  });
  await store.writeRecord(userPath(session.email), user);
  return { ok: true, passkeys: user.passkeys.length };
}

export async function passkeyList(session, { store }) {
  const user = await store.readRecord(userPath(session.email));
  return (user?.passkeys || []).map(({ id, name, created, last_used, device }) => ({ id, name, created, last_used, device }));
}
export async function passkeyRemove(session, { id }, { store }) {
  const user = await store.readRecord(userPath(session.email));
  if (!user) return { ok: true };
  user.passkeys = user.passkeys.filter((p) => p.id !== id);
  await store.writeRecord(userPath(session.email), user);
  return { ok: true, passkeys: user.passkeys.length };
}

// ---------- setup links (first passkey without email) ----------
// A setup link lets one @agentized.com address add a passkey and sign in, once, within SETUP_MS.
// Links are made by a signed-in admin (Passkeys page), or with ADMIN_SETUP_KEY (a Vercel secret) to bootstrap the first admin.
export const SETUP_MS = 24 * 3600e3;
const setupPath = (token) => `admin/setup/${sha(token)}.json`;
export async function createSetupLink({ email: raw }, { store, rp, now = Date.now(), by }) {
  const email = checkEmail(raw);
  const token = b64u(randomBytes(32));
  await store.writeRecord(setupPath(token), { email, by, exp: now + SETUP_MS, created: new Date(now).toISOString() });
  return { email, url: `${rp.origin}/admin#setup=${token}`, expires: new Date(now + SETUP_MS).toISOString() };
}
export function setupKeyOk(given, key = process.env.ADMIN_SETUP_KEY) {
  if (!key || key.length < 32 || !given) return false;
  const a = Buffer.from(sha(given)), b = Buffer.from(sha(key));
  return timingSafeEqual(a, b);
}
async function readSetup(store, token, now) {
  if (!/^[A-Za-z0-9_-]{30,}$/.test(String(token || ""))) throw new AdminError(401, "This setup link isn't valid.");
  const rec = await store.readRecord(setupPath(token));
  if (!rec || rec.exp < now) throw new AdminError(401, "This setup link has expired or was already used. Ask for a new one.");
  return rec;
}
// Setup runs in order: 1) a code emailed to the address proves it's theirs, 2) they set a password, 3) they add a
// passkey or the authenticator app, which uses up the link and signs them in. The server refuses steps out of order.
export async function setupInfo({ token }, { store, now = Date.now() }) {
  const rec = await readSetup(store, token, now);
  return { email: rec.email, verified: Boolean(rec.verified_at), password: Boolean(rec.password_at), min_password: MIN_PASSWORD };
}
export async function setupSendCode({ token }, { store, mailer, now = Date.now() }) {
  const rec = await readSetup(store, token, now);
  await rateLimit(store, `admin/rate/setupcode/${sha(token).slice(0, 24)}/`, MAX_CODES_PER_HOUR, 3600e3, now);
  const code = String(randomInt(0, 1e6)).padStart(6, "0");
  await store.writeRecord(setupPath(token), { ...rec, code_hash: sha(`${rec.email}:${code}`), code_exp: now + CODE_MS, code_tries: 0 });
  await mailer.send({
    to: rec.email, subject: `Your Agentized setup code: ${code}`,
    text: [`Your code to set up the Agentized admin dashboard is:`, ``, code, ``,
      `It expires in 10 minutes. If you didn't open a setup link, ignore this email.`].join("\n"),
  });
  return { ok: true, sent_to: rec.email };
}
export async function setupVerifyCode({ token, code }, { store, now = Date.now() }) {
  const rec = await readSetup(store, token, now);
  if (rec.verified_at) return { ok: true };
  if (!rec.code_hash || rec.code_exp < now) throw new AdminError(401, "That code has expired. Send a new one.");
  if (rec.code_tries >= MAX_CODE_TRIES) throw new AdminError(429, "Too many wrong codes. Send a new one.");
  const given = Buffer.from(sha(`${rec.email}:${String(code || "").replace(/\D/g, "")}`)), want = Buffer.from(rec.code_hash);
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    await store.writeRecord(setupPath(token), { ...rec, code_tries: (rec.code_tries || 0) + 1 });
    throw new AdminError(401, `Wrong code. ${MAX_CODE_TRIES - (rec.code_tries || 0) - 1} tries left.`);
  }
  const { code_hash, code_exp, code_tries, ...rest } = rec;
  await store.writeRecord(setupPath(token), { ...rest, verified_at: new Date(now).toISOString() });
  return { ok: true };
}
export async function setupPassword({ token, password }, { store, now = Date.now() }) {
  const rec = await readSetup(store, token, now);
  if (!rec.verified_at) throw new AdminError(403, "Confirm the emailed code first.");
  await storePassword(rec.email, password, { store, now });
  await store.writeRecord(setupPath(token), { ...rec, password_at: new Date(now).toISOString() });
  return { ok: true };
}
async function readSetupReady(store, token, now) {
  const rec = await readSetup(store, token, now);
  if (!rec.verified_at) throw new AdminError(403, "Confirm the emailed code first.");
  if (!rec.password_at) throw new AdminError(403, "Set your password first.");
  return rec;
}
export async function setupOptions({ token }, ctx) {
  const rec = await readSetupReady(ctx.store, token, ctx.now || Date.now());
  return passkeyRegisterOptions({ email: rec.email }, ctx);
}
export async function setupVerify({ token, challenge_id, response, name }, ctx) {
  const now = ctx.now || Date.now();
  const rec = await readSetupReady(ctx.store, token, now);
  await passkeyRegisterVerify({ email: rec.email }, { challenge_id, response, name }, ctx);
  await ctx.store.remove(setupPath(token));
  return createSession(rec.email, { store: ctx.store, now, method: "passkey" });
}

// ---------- dashboard data ----------
// Real records only. Leads come from what the site's forms save; the rest is entered in the dashboard.
const LEAD_SOURCES = [
  ["readiness/leads/", (r) => ({ source: "Agent Readiness Score", name: r.name, email: r.work_email, detail: r.website_url, at: r.submitted_at })],
  // Contact and other site forms: the Inquiries tab shows every field they sent, the message included.
  ["leads/forms/", (r) => ({ source: r.form || "Website form", name: r.name, email: r.email, detail: r.company || r.subject || "", at: r.at,
    inquiry: { company: r.company || r.fields?.company || "", phone: r.fields?.phone || "", topic: r.fields?.topic || "", message: r.fields?.message || "",
      form: r.fields?.form_name || "", other: Object.fromEntries(Object.entries(r.fields || {}).filter(([k]) => !["name", "first_name", "last_name", "email", "company", "phone", "topic", "message", "form_name", "consent", "submit"].includes(k))) } })],
  ["leads/newsletter/", (r) => ({ source: "Newsletter", name: "", email: r.email, detail: r.page || "", at: r.at })],
  ["leads/quiz/", (r) => ({ source: "Quiz", name: r.name, email: r.email, detail: r.company || "", at: r.at })],
];
// Reads DynamoDB and, while it's in use, also the old Vercel Blob store, so a lead saved before the move (and not
// yet copied) still shows. The same file in both counts once.
export async function leads({ store, oldStore }) {
  const out = [], seen = new Set();
  const stores = [store, oldStore && store.backend === "dynamodb" && oldStore !== store ? oldStore : null].filter(Boolean);
  for (const [prefix, map] of LEAD_SOURCES) {
    for (const st of stores) {
      let items; try { items = await st.list(prefix); } catch (e) { console.error("leads list", prefix, e); continue; }
      items = items.filter((b) => !seen.has(b.pathname)); items.forEach((b) => seen.add(b.pathname));
      const recs = await Promise.all(items.map((b) => st.readRecord(b.pathname).catch(() => null)));
      for (const r of recs) if (r) out.push(map(r));
    }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

const clip = (v, n) => String(v ?? "").slice(0, n);
export function cleanItem(col, item) {
  const def = COLLECTIONS[col];
  if (!def) throw new AdminError(400, "Unknown list.");
  const out = {};
  for (const f of def.fields) {
    const v = item?.[f.name];
    if (v === undefined || v === null || v === "") { if (f.required) throw new AdminError(400, `${f.label} is required.`); continue; }
    if (f.type === "number") { const n = Number(v); if (!Number.isFinite(n)) throw new AdminError(400, `${f.label} must be a number.`); out[f.name] = n; }
    else if (f.type === "date") { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw new AdminError(400, `${f.label} must be a date.`); out[f.name] = String(v); }
    else if (f.type === "image") continue; // uploaded separately: saveItemImage
    else if (f.type === "url") { const u = clip(v, 500).trim(); if (!/^https?:\/\/[^\s]+$/i.test(u)) throw new AdminError(400, `${f.label} must be a link starting with https://.`); out[f.name] = u; }
    else if (f.type === "select") { if (!f.options.includes(v)) throw new AdminError(400, `${f.label} must be one of: ${f.options.join(", ")}.`); out[f.name] = v; }
    else out[f.name] = clip(stripHidden(v), f.type === "textarea" ? 8000 : 300); // hidden characters out (lib/injection.js)
  }
  return out;
}
export async function listCollection(col, { store }) {
  if (!COLLECTIONS[col]) throw new AdminError(400, "Unknown list.");
  const items = await store.list(`admin/data/${col}/`);
  if (col === "agents" && !items.length) return AGENT_KPIS.map((k, i) => ({ id: `seed-${i}`, ...k, seed: true }));
  const recs = await Promise.all(items.map((b) => store.readRecord(b.pathname)));
  return recs.filter(Boolean);
}
export async function saveItem(session, { col, id, item }, { store, now = Date.now() }) {
  const clean = cleanItem(col, item);
  const key = /^[a-z0-9-]{8,40}$/.test(String(id || "")) && !String(id).startsWith("seed-") ? id : randomUUID();
  // The agent KPI list starts as a built-in snapshot; the first edit saves the whole list so nothing is lost.
  if (col === "agents" && !(await store.list("admin/data/agents/")).length) {
    for (const [i, k] of AGENT_KPIS.entries()) if (`seed-${i}` !== id) await store.writeRecord(`admin/data/agents/seed-${i}.json`, { id: `seed-${i}`, ...k });
  }
  const finalId = col === "agents" && String(id || "").startsWith("seed-") ? id : key;
  // Keep who first added it; record who changed it last.
  const prev = await store.readRecord(`admin/data/${col}/${finalId}.json`);
  const at = new Date(now).toISOString();
  // Images are uploaded on their own (saveItemImage), so an edit keeps the one already there.
  for (const f of COLLECTIONS[col].fields) if (f.type === "image" && prev?.[f.name]) clean[f.name] = prev[f.name];
  const rec = { id: finalId, ...clean, created_by: prev?.created_by || prev?.updated_by || session.email, created_at: prev?.created_at || prev?.updated_at || at, updated_by: session.email, updated_at: at };
  await store.writeRecord(`admin/data/${col}/${finalId}.json`, rec);
  return rec;
}
export async function deleteItem({ col, id }, { store }) {
  if (!COLLECTIONS[col]) throw new AdminError(400, "Unknown list.");
  if (col === "agents" && !(await store.list("admin/data/agents/")).length) {
    for (const [i, k] of AGENT_KPIS.entries()) if (`seed-${i}` !== id) await store.writeRecord(`admin/data/agents/seed-${i}.json`, { id: `seed-${i}`, ...k });
    return { ok: true };
  }
  const path = `admin/data/${col}/${String(id || "").replace(/[^a-z0-9-]/g, "")}.json`, item = await store.readRecord(path);
  await store.remove(path);
  for (const f of COLLECTIONS[col].fields) if (f.type === "image" && item?.[f.name]) await store.remove(imagePath(col, item.id, f.name)).catch(() => {});
  return { ok: true, item };
}

// ---------- images on list items (a solution's snapshot) ----------
// Stored as a file next to the record, at admin/files/<list>/<id>-<field>; the record keeps its type, size and when it changed.
const MAX_IMAGE = 2 * 1024 * 1024;
const imagePath = (col, id, field) => `admin/files/${col}/${id}-${field}`;
function imageField(col, field) {
  const f = COLLECTIONS[col]?.fields.find((x) => x.type === "image" && x.name === field);
  if (!f) throw new AdminError(400, "That list has no such image.");
  return f;
}
export async function saveItemImage(session, { col, id, field, data_url, remove }, { store, now = Date.now() }) {
  imageField(col, field);
  const key = String(id || "").replace(/[^a-z0-9-]/g, ""), recPath = `admin/data/${col}/${key}.json`;
  const rec = key && (await store.readRecord(recPath));
  if (!rec) throw new AdminError(404, "Save the entry first.");
  if (remove) await store.remove(imagePath(col, key, field)).catch(() => {});
  else {
    const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(data_url || ""));
    if (!m) throw new AdminError(400, "Send a JPEG, PNG, WebP or GIF image.");
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > MAX_IMAGE) throw new AdminError(413, "The image must be 2 MB or less.");
    await store.writeFile(imagePath(col, key, field), buf, m[1], true);
    rec[field] = { type: m[1], size: buf.length, at: new Date(now).toISOString() };
  }
  if (remove) delete rec[field];
  const out = { ...rec, updated_by: session.email, updated_at: new Date(now).toISOString() };
  await store.writeRecord(recPath, out);
  return out;
}
export async function itemImage({ store }, col, id, field) {
  imageField(col, field);
  const key = String(id || "").replace(/[^a-z0-9-]/g, "");
  const file = await store.readBinary(imagePath(col, key, field));
  if (!file) return { data_url: null };
  const rec = await store.readRecord(`admin/data/${col}/${key}.json`).catch(() => null);
  const type = rec?.[field]?.type || file.contentType || "image/jpeg";
  return { data_url: `data:${type};base64,${file.buf.toString("base64")}` };
}

// ---------- authenticator app (TOTP) ----------
const TOTP_PENDING_MS = 15 * 60e3, MAX_TOTP_TRIES = 6;
// Staging (Vercel "preview") is only reachable through the Vercel login, so there an account without an authenticator
// can set one up directly. The live site never allows this.
export const selfSetupAllowed = (env = process.env) => env.VERCEL_ENV === "preview";
const pendingPath = (email) => `admin/totp-pending/${sha(email)}.json`;

async function totpBegin(email, { store, now = Date.now() }) {
  const secret = newSecret(), url = otpauthUrl(secret, email);
  await store.writeRecord(pendingPath(email), { secret, exp: now + TOTP_PENDING_MS });
  const qr_svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0E2A1D", light: "#FFFFFF" } });
  return { email, secret, otpauth: url, qr_svg };
}
async function totpFinish(email, code, { store, now = Date.now() }) {
  await rateLimit(store, `admin/rate/totp/${sha(email).slice(0, 24)}/`, MAX_TOTP_TRIES, 10 * 60e3, now);
  const p = await store.readRecord(pendingPath(email));
  if (!p || p.exp < now) throw new AdminError(401, "Setup timed out. Start again.");
  const step = checkTotp(p.secret, code, { now });
  if (step === null) throw new AdminError(401, "That code doesn't match. Check the app and try the current code.");
  const user = (await store.readRecord(userPath(email))) || { email, passkeys: [] };
  user.totp = { secret: p.secret, last_step: step, created: new Date(now).toISOString() };
  await store.writeRecord(userPath(email), user);
  await store.remove(pendingPath(email));
}

export async function totpLogin({ email: raw, code }, { store, now = Date.now() }) {
  const email = checkEmail(raw);
  await rateLimit(store, `admin/rate/totp/${sha(email).slice(0, 24)}/`, MAX_TOTP_TRIES, 10 * 60e3, now);
  const user = await store.readRecord(userPath(email));
  if (!user?.totp || user) throw new AdminError(410, "Authenticator apps are no longer used. Sign in with a passkey or an emailed code.");
  const step = checkTotp(user.totp.secret, code, { now, lastStep: user.totp.last_step ?? -1 });
  if (step === null) throw new AdminError(401, "Wrong or expired code. Enter the current code from your app.");
  user.totp.last_step = step; user.totp.last_used = new Date(now).toISOString();
  await store.writeRecord(userPath(email), user);
  return createSession(email, { store, now, method: "authenticator" });
}

// From a setup link: the token decides the address; finishing uses up the link and signs in.
export async function setupTotpStart() { throw new AdminError(410, "Authenticator apps are no longer used. Add a passkey instead."); }
// A device that can't make passkeys finishes setup without one; that person signs in with their password, then an
// emailed code, and can add Windows Hello, Face ID or Touch ID later from a device that can.
export async function setupFinishWithoutKey({ token }, ctx) {
  const now = ctx.now || Date.now(), rec = await readSetupReady(ctx.store, token, now);
  await ctx.store.remove(setupPath(token));
  return createSession(rec.email, { store: ctx.store, now, method: "code" });
}
export async function setupTotpFinish() { throw new AdminError(410, "Authenticator apps are no longer used. Add a passkey instead."); }
// On staging only, for an address that has no authenticator yet.
async function selfCheck(raw, store) {
  if (!selfSetupAllowed()) throw new AdminError(403, "Ask a teammate for a setup link.");
  const email = checkEmail(raw), user = await store.readRecord(userPath(email));
  if (user?.totp || user?.passkeys?.length) throw new AdminError(403, "This address is already set up. Sign in instead.");
  return email;
}
// Staging only: an address with nothing set up gets a setup link of its own, so it goes through the same steps
// (emailed code, password, then a passkey or the authenticator).
export async function selfSetupBegin({ email: raw }, ctx) {
  const email = await selfCheck(raw, ctx.store);
  const { url } = await createSetupLink({ email }, { ...ctx, by: "Self setup on staging" });
  return { token: url.split("#setup=")[1] };
}
// Signed in: add or replace your authenticator, or remove it.
export const totpStart = () => { throw new AdminError(410, "Authenticator apps are no longer used. Add a passkey instead."); };
export async function totpConfirm(session, { code }, ctx) { await totpFinish(session.email, code, ctx); return { ok: true }; }
export async function totpRemove(session, { store }) {
  const user = await store.readRecord(userPath(session.email));
  if (user?.totp) { delete user.totp; await store.writeRecord(userPath(session.email), user); }
  return { ok: true };
}
export async function totpStatus(session, { store }) {
  const t = (await store.readRecord(userPath(session.email)))?.totp;
  return t ? { created: t.created, last_used: t.last_used || null } : null;
}

// ---------- settings: integration keys ----------
// Stored at admin/integrations/<id>.json. Secret values never leave the server: the page gets "set" plus the last 4.
const integrationPath = (id) => `admin/integrations/${id}.json`;
const findIntegration = (id) => INTEGRATIONS.find((i) => i.id === id) || (() => { throw new AdminError(400, "Unknown integration."); })();
export async function integrations({ store }) {
  return Promise.all(INTEGRATIONS.map(async (def) => {
    const rec = (await store.readRecord(integrationPath(def.id))) || {};
    const values = {};
    for (const f of def.fields) {
      const v = rec.values?.[f.name];
      values[f.name] = !v ? null : f.secret ? { set: true, hint: `••••${String(v).slice(-4)}` } : { set: true, value: v };
    }
    const ready = def.fields.filter((f) => f.required).every((f) => rec.values?.[f.name]);
    return { ...def, values, ready, updated_at: rec.updated_at || null, updated_by: rec.updated_by || null,
      locked: Boolean(rec.locked), locked_by: rec.locked_by || null, locked_at: rec.locked_at || null };
  }));
}
// Only fields that are sent change; an empty string clears a field.
export async function saveIntegration(session, { id, values }, { store, now = Date.now() }) {
  const def = findIntegration(id);
  const rec = (await store.readRecord(integrationPath(id))) || { values: {} };
  if (rec.locked) throw new AdminError(423, `${def.name} is locked. Unlock it first.`);
  for (const f of def.fields) {
    if (!values || !(f.name in values)) continue;
    const v = String(values[f.name] ?? "").trim();
    if (v.length > 4000) throw new AdminError(400, `${f.label} is too long.`);
    if (v) rec.values[f.name] = v; else delete rec.values[f.name];
  }
  await store.writeRecord(integrationPath(id), { values: rec.values, updated_by: session.email, updated_at: new Date(now).toISOString() });
  return { ok: true };
}
// A locked integration's keys can't be changed or removed until someone with the lock switch unlocks it.
export async function lockIntegration(session, { id, locked }, { store, now = Date.now() }) {
  const def = findIntegration(id);
  const rec = (await store.readRecord(integrationPath(id))) || { values: {} };
  const out = locked
    ? { ...rec, locked: true, locked_by: session.email, locked_at: new Date(now).toISOString() }
    : (({ locked: _l, locked_by: _b, locked_at: _a, ...r }) => r)(rec);
  await store.writeRecord(integrationPath(id), { ...out, updated_by: session.email, updated_at: new Date(now).toISOString() });
  return { ok: true, name: def.name, locked: Boolean(locked) };
}
export async function clearIntegration({ id }, { store }) {
  const def = findIntegration(id);
  if ((await store.readRecord(integrationPath(id)))?.locked) throw new AdminError(423, `${def.name} is locked. Unlock it first.`);
  await store.remove(integrationPath(id));
  return { ok: true };
}
// For server code that pulls the data later.
export async function integrationValues(id, { store }) { return (await store.readRecord(integrationPath(id)))?.values || null; }

// ---------- articles, in full (dashboard) ----------
// One submission for the dashboard: what was sent, what changed, and the live article now. Never the approval link hashes.
const EDIT_FIELDS = ["title", "summary", "body_markdown", "cover_image_url", "tags"];
export async function draftDetails({ store }, key, id) {
  const k = String(key || "").replace(/[^A-Za-z0-9_-]/g, ""), d = String(id || "").replace(/[^a-f0-9-]/gi, "");
  const rec = k && d ? await store.readRecord(`drafts/${k}/${d}.json`) : null;
  if (!rec) throw new AdminError(404, "That submission isn't there any more.");
  const { token_hash, agent_hash, ...draft } = rec;
  const slug = draft.slug || (draft.url ? String(draft.url).split("/articles/")[1] : "") || "";
  const clean = slug.replace(/[^a-z0-9-]/g, "");
  const live = clean ? await store.readFile({ pathname: `articles/${clean}.json` }).catch(() => null) : null;
  // A pending edit hasn't touched the live article yet, so "before" is the live article as it is now.
  if (draft.kind === "edit" && draft.status === "pending" && live && !draft.before) {
    draft.before = Object.fromEntries((draft.changed || EDIT_FIELDS).map((f) => [f, live[f] ?? null]));
  }
  for (const t of ["submitted_at", "expires_at"]) if (typeof draft[t] === "number") draft[t] = new Date(draft[t]).toISOString();
  return { draft: { ...draft, slug: clean || null, author_name: k.charAt(0) + k.slice(1).toLowerCase() },
    live: live ? { title: live.title, summary: live.summary || "", body_markdown: live.body_markdown || "", cover_image_url: live.cover_image_url || null, tags: live.tags || [], updated_at: live.updated_at || null } : null };
}

export async function articleDetails({ store }) {
  const items = await store.list("articles/");
  const all = (await Promise.all(items.map((b) => store.readFile(b)))).filter(Boolean);
  const articles = all.map((a) => {
    const body = a.body_markdown || "";
    const sources = (body.split(/^##\s+Sources\s*$/im)[1] || "").match(/^\s*[-*\d]/gm) || [];
    const words = (body.replace(/[#>*_`\[\]()!|-]/g, " ").match(/\S+/g) || []).length;
    return {
      slug: a.slug, title: a.title, summary: a.summary || "", author: a.author?.name || "", tags: a.tags || [],
      cover: a.cover_image_url || null, published_at: a.published_at, updated_at: a.updated_at || null,
      words, minutes: Math.max(1, Math.round(words / 230)), sections: (body.match(/^##\s+/gm) || []).length,
      links: (body.match(/\]\(https?:\/\//g) || []).length - (body.match(/!\[[^\]]*\]\(https?:\/\//g) || []).length,
      images: (body.match(/!\[[^\]]*\]\(/g) || []).length, sources: sources.length,
    };
  }).sort((x, y) => String(y.published_at).localeCompare(String(x.published_at)));
  const draftItems = await store.list("drafts/");
  const drafts = (await Promise.all(draftItems.map((b) => store.readRecord(b.pathname)))).filter(Boolean).map((d) => ({
    id: d.draft_id, key: d.author || "", author: d.author ? d.author.charAt(0) + d.author.slice(1).toLowerCase() : "", kind: d.kind || "publish",
    status: d.status, auto: Boolean(d.auto), title: d.article?.title || d.title || null, url: d.url || null, slug: d.slug || null,
    submitted_at: d.submitted_at ? new Date(d.submitted_at).toISOString() : d.published_at || d.updated_at || d.deleted_at || null,
    expires_at: d.expires_at ? new Date(d.expires_at).toISOString() : null,
  })).sort((x, y) => String(y.submitted_at).localeCompare(String(x.submitted_at)));
  return { articles, drafts };
}
