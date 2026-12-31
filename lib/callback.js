// AI callback consent ("Yes, call me") on the Agent Readiness form, the Assessment application and the contact form.
// When the box is ticked: the phone number is required, a consent record is saved, then a webhook goes to the call
// system. The webhook address is the CALLBACK_WEBHOOK_URL environment variable; until it is set, the record is still
// saved and marked "webhook not set up".
import { randomUUID } from "node:crypto";

// v1 (2026-12-30): the full wording sat beside the box. v2 (2026-12-31): the box reads "Yes, call me." with a link to the
// full wording in the privacy policy (/privacy#ai-calls). A wording change needs a new version.
export const CALL_CONSENT_VERSION = "v2";
export const CALL_CONSENT_VERSION_DATE = "2026-12-31";
export const CALL_CONSENT_LABEL = "Yes, call me. Privacy policy";
export const CALL_CONSENT_TERMS_URL = "https://www.agentized.com/privacy#ai-calls";
// The full terms, shown in the privacy policy at CALL_CONSENT_TERMS_URL.
export const CALL_CONSENT_TEXT = "Yes, call me. I agree that Agentized may call me at the phone number above about my request, including with an artificial or AI-generated voice and automated technology, and that these calls may be recorded. Consent is not a condition of receiving my score or buying anything. I can withdraw consent at any time by saying \"stop\" on a call or contacting Agentized.";
export const PHONE_LABEL = "Phone number (optional, only if you want a call)";

const ticked = (v) => ["yes", "on", "true", "1"].includes(String(v == null ? "" : v).trim().toLowerCase()) || v === true;

// Returns { consent, phone, error }. error is set when the box is ticked without a usable phone number.
export function readCallConsent(box, phoneRaw) {
  const phone = String(phoneRaw || "").replace(/[\r\n]+/g, " ").trim().slice(0, 40);
  const consent = ticked(box);
  if (!consent) return { consent: false, phone };
  const digits = phone.replace(/\D/g, "");
  if (!phone) return { consent, phone, error: "Enter your phone number so we can call you, or untick \"Yes, call me\"." };
  if (digits.length < 7 || digits.length > 15 || /[^\d\s+().\-x]/i.test(phone)) return { consent, phone, error: "That phone number does not look right. Check it and try again." };
  return { consent, phone };
}

// Saves the consent record, then sends the webhook. A webhook failure never fails the form; it is written on the record.
export async function recordCallConsent({ store, form, page, name, email, company, phone, now = Date.now(), env = process.env, fetchImpl = fetch }) {
  const at = new Date(now).toISOString();
  const path = `consents/calls/${now}-${randomUUID().slice(0, 8)}.json`;
  const consent = { phone, consented_at: at, page, form, wording_version: CALL_CONSENT_VERSION, wording_version_date: CALL_CONSENT_VERSION_DATE, wording_shown: CALL_CONSENT_LABEL, terms_url: CALL_CONSENT_TERMS_URL, wording: CALL_CONSENT_TEXT };
  const record = { name, email, company, ...consent, webhook: { status: "pending" } };
  await store.writeRecord(path, record);

  const url = String(env.CALLBACK_WEBHOOK_URL || "").trim();
  if (!url) record.webhook = { status: "not_set_up" };
  else {
    try {
      const res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ name, email, phone, company, form, consent }) });
      record.webhook = { status: res.ok ? "sent" : "failed", http_status: res.status, at: new Date().toISOString() };
    } catch (err) {
      record.webhook = { status: "failed", error: String(err && err.message || err).slice(0, 200), at: new Date().toISOString() };
    }
  }
  await store.writeRecord(path, record);
  return { path, record };
}
