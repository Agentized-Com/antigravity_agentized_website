// POST /api/quote-request: a person or an agent sends a short scope as JSON; Jas Dhillon and Mark Fidelman get it by email.
// It only passes a message on. It never replies with a price, books a time or charges anything.
// Same fields as the "Request a quote" form on /contact#quote (that form has a CAPTCHA, so agents use this instead).
import { createHash, randomUUID } from "node:crypto";

export const QUOTE_TO = ["jdhillon@pivotalvc.com", "cole@agentized.com", "mark@agentized.com"];
export const OFFERS = ["Agentic Value Assessment", "90-Day Agentic Value Pilot", "Enterprise Agentization Program",
  "Managed Agentic Operations", "Board and CEO Advisory", "Not sure"];
export const TIMELINES = ["0–90 days", "3–6 months", "6–12 months", "Exploring"];
export const MAX_BODY = 5 * 1024, MAX_PER_HOUR = 5;
const OK = { ok: true, message: "Received. Mark Fidelman or Jas Dhillon will reply with a quote." };

export class QuoteError extends Error { constructor(status, message) { super(message); this.status = status; } }

function check(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new QuoteError(400, "Send a JSON object.");
  const str = (k, max) => { const v = b[k]; if (typeof v !== "string" || !v.trim()) throw new QuoteError(400, `${k} is required.`);
    if (v.trim().length > max) throw new QuoteError(400, `${k} must be ${max} characters or fewer.`); return v.trim(); };
  const out = { name: str("name", 200), email: str("email", 254), company: str("company", 200), offer: str("offer", 100), scope: str("scope", 1000) };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw new QuoteError(400, "email is not a valid email address.");
  if (!OFFERS.includes(out.offer)) throw new QuoteError(400, `offer must be one of: ${OFFERS.join(", ")}.`);
  if (b.timeline != null && b.timeline !== "") {
    if (!TIMELINES.includes(b.timeline)) throw new QuoteError(400, `timeline must be one of: ${TIMELINES.join(", ")}.`);
    out.timeline = b.timeline;
  }
  if (b.consent !== true) throw new QuoteError(400, "consent must be true (agree to be contacted about this request).");
  return out;
}

// rawBody: the request body as text. ip: the caller's address (only a hash of it is stored, to count requests per hour).
export async function submitQuote(rawBody, { ip = "unknown", store, mailer, now = Date.now() }) {
  if (rawBody.length > MAX_BODY) throw new QuoteError(413, "The body must be 5 KB or less.");
  let b; try { b = JSON.parse(rawBody); } catch { throw new QuoteError(400, "Send a JSON body with Content-Type: application/json."); }
  if (b && typeof b.website === "string" && b.website.trim()) return OK; // spam trap: looks accepted, sends nothing
  const q = check(b);

  const key = createHash("sha256").update(String(ip)).digest("hex").slice(0, 24);
  const recent = (await store.list(`quotes/rate/${key}/`)).filter((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - 3600e3);
  if (recent.length >= MAX_PER_HOUR) throw new QuoteError(429, `Too many requests. The limit is ${MAX_PER_HOUR} per hour.`);
  await store.writeRecord(`quotes/rate/${key}/${now}-${randomUUID().slice(0, 8)}.json`, { at: new Date(now).toISOString() });

  const text = [`New quote request (API)`, ``, `Name: ${q.name}`, `Email: ${q.email}`, `Company: ${q.company}`, `Engagement: ${q.offer}`,
    `When to start: ${q.timeline || "(not given)"}`, ``, `What they want done:`, q.scope, ``, `Consent to be contacted: yes`,
    ``, `Reply to this email to answer them.`].join("\n");
  await mailer.send({ to: QUOTE_TO, subject: `New quote request (API): ${q.company}`.replace(/\s+/g, " ").slice(0, 150), text, replyTo: q.email });
  return OK;
}
