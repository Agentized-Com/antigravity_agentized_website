// POST /api/subscribe: the "Subscribe" box on /articles. Emails the new subscriber's address to Cole and Mark (via Nitrosend).
// Takes the browser form (application/x-www-form-urlencoded) or JSON { email }. It only passes the address on; nothing is
// sent to the subscriber.
import { createHash, randomUUID } from "node:crypto";

export const SUBSCRIBE_TO = ["cole@agentized.com", "mark@agentized.com"];
export const MAX_BODY = 2 * 1024, MAX_PER_HOUR = 5;
const OK = { ok: true, message: "Subscribed." };

export class SubscribeError extends Error { constructor(status, message) { super(message); this.status = status; } }

function parse(rawBody, contentType) {
  if (/application\/json/i.test(contentType || "")) {
    try { const b = JSON.parse(rawBody); return b && typeof b === "object" && !Array.isArray(b) ? b : {}; }
    catch { throw new SubscribeError(400, "Send a JSON body or a form."); }
  }
  return Object.fromEntries(new URLSearchParams(rawBody));
}

// rawBody: the request body as text. ip: the caller's address (only a hash of it is stored, to count requests per hour).
export async function subscribe(rawBody, { contentType = "", ip = "unknown", store, mailer, now = Date.now() }) {
  if (rawBody.length > MAX_BODY) throw new SubscribeError(413, "The body must be 2 KB or less.");
  const b = parse(rawBody, contentType);
  if (typeof b.website === "string" && b.website.trim()) return OK; // spam trap: looks accepted, sends nothing
  const email = typeof b.email === "string" ? b.email.trim() : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new SubscribeError(400, "Enter a valid email address.");

  const key = createHash("sha256").update(String(ip)).digest("hex").slice(0, 24);
  const recent = (await store.list(`subscribe/rate/${key}/`)).filter((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - 3600e3);
  if (recent.length >= MAX_PER_HOUR) throw new SubscribeError(429, `Too many requests. The limit is ${MAX_PER_HOUR} per hour.`);
  await store.writeRecord(`subscribe/rate/${key}/${now}-${randomUUID().slice(0, 8)}.json`, { at: new Date(now).toISOString() });

  const text = [`New subscriber from agentized.com/articles`, ``, `Email: ${email}`, `Signed up: ${new Date(now).toISOString()}`,
    ``, `Reply to this email to write to them.`].join("\n");
  await store.writeRecord(`leads/newsletter/${now}-${randomUUID().slice(0, 8)}.json`, { email, at: new Date(now).toISOString() }); // admin dashboard
  await mailer.send({ to: SUBSCRIBE_TO, subject: `New Articles subscriber: ${email}`.slice(0, 150), text, replyTo: email });
  return OK;
}
