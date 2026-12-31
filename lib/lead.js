// POST /api/lead: the site's lead forms (contact, assessment, book, about, insights, services). They used to post to
// FormSubmit; now they post here and the email goes out through our own mailer (Resend). Recipients are fixed on the
// server so a form can't be pointed at anyone else. Takes the browser form (application/x-www-form-urlencoded).
import { createHash, randomUUID } from "node:crypto";
import { readCallConsent, recordCallConsent, CALL_CONSENT_VERSION } from "./callback.js";

export const LEAD_TO = ["jdhillon@pivotalvc.com", "cole@agentized.com", "mark@agentized.com"];
export const MAX_BODY = 20 * 1024, MAX_PER_HOUR = 10;

export class LeadError extends Error { constructor(status, message) { super(message); this.status = status; } }

const clean = (v, n) => String(v || "").replace(/[\r\n]+/g, " ").trim().slice(0, n);

// rawBody: the request body as text. ip: the caller's address (only a hash of it is stored, to count requests per hour).
const FORM_PAGES = { contact_inquiry: "/contact", assessment_application: "/assessment" };

export async function submitLead(rawBody, { ip = "unknown", store, mailer, now = Date.now(), env, fetchImpl }) {
  if (rawBody.length > MAX_BODY) throw new LeadError(413, "The form is too long.");
  const f = Object.fromEntries(new URLSearchParams(rawBody));
  if ((f._honey || "").trim() || (f.website || "").trim()) return; // spam trap: looks accepted, sends nothing
  const email = clean(f.email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new LeadError(400, "Enter a valid email address.");
  const call = readCallConsent(f.call_consent, f.phone);
  if (call.error) throw new LeadError(400, call.error);

  const key = createHash("sha256").update(String(ip)).digest("hex").slice(0, 24);
  const recent = (await store.list(`lead/rate/${key}/`)).filter((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - 3600e3);
  if (recent.length >= MAX_PER_HOUR) throw new LeadError(429, `Too many submissions. The limit is ${MAX_PER_HOUR} per hour.`);
  await store.writeRecord(`lead/rate/${key}/${now}-${randomUUID().slice(0, 8)}.json`, { at: new Date(now).toISOString() });

  const subject = clean(f._subject, 120) || "New inquiry from agentized.com";
  if (call.consent) f.call_consent = `yes (wording ${CALL_CONSENT_VERSION}): call ${call.phone}`;
  const rows = Object.entries(f).filter(([k]) => !k.startsWith("_")).map(([k, v]) => `${k}: ${String(v).slice(0, 4000)}`);
  const text = [`${subject}`, ``, ...rows, ``, `Sent: ${new Date(now).toISOString()}`, `Reply to this email to write to them.`].join("\n");
  const fields = Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, String(v).slice(0, 4000)]));
  await store.writeRecord(`leads/forms/${now}-${randomUUID().slice(0, 8)}.json`, {
    form: subject, name: clean(f.name || [f.first_name, f.last_name].filter(Boolean).join(" "), 200), email, company: clean(f.company, 200),
    fields, at: new Date(now).toISOString(),
  }); // for the admin dashboard
  if (call.consent) {
    const name = clean(f.name || [f.first_name, f.last_name].filter(Boolean).join(" "), 200), form = clean(f.form_name, 80) || subject;
    await recordCallConsent({ store, form, page: FORM_PAGES[f.form_name] || clean(f.form_name, 80), name, email, company: clean(f.company, 200), phone: call.phone, now,
      ...(env ? { env } : {}), ...(fetchImpl ? { fetchImpl } : {}) });
  }
  await mailer.send({ to: LEAD_TO, subject, text, replyTo: email });
}
