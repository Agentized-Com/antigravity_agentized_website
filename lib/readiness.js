// POST /api/agent-readiness: the form on /agent-readiness. Ported from Mark's agent_readiness.py: same fields, checks and
// JSON replies. Each request is saved in the store (readiness/leads/) and emailed to the team, who run the audit and send
// the report. The audit itself (Mark's agent_readiness_audit.py) is not connected yet, so `preliminary` is always null.
import { createHash, randomUUID } from "node:crypto";
import { readCallConsent, recordCallConsent, CALL_CONSENT_VERSION } from "./callback.js";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export const READINESS_TO = ["jdhillon@pivotalvc.com", "cole@agentized.com", "mark@agentized.com"];
export const FREE_EMAIL_DOMAINS = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "aol.com", "proton.me", "protonmail.com"];
export const MAX_BODY = 8 * 1024, MAX_PER_WINDOW = 5, WINDOW_MS = 10 * 60e3;

export class ReadinessError extends Error {
  constructor(status, message, errors) { super(message); this.status = status; this.errors = errors; }
}

const clean = (v, n = 300) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const HOST_RE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

export function normalizeUrl(raw) {
  const u = String(raw || "").trim();
  return u && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? "https://" + u : u;
}

// True for loopback, private, link-local, multicast, reserved and unspecified addresses (IPv4 and IPv6).
export function isBlockedIp(ip) {
  let v = String(ip).toLowerCase();
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) v = mapped[1];
  if (isIP(v) === 4) {
    const [a, b] = v.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (isIP(v) === 6) return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || /^ff/.test(v) || /^2001:db8/.test(v);
  return true;
}

// Returns an error message if the site should not be fetched later by the audit, or null.
export async function ssrfGuard(url, resolve = lookup) {
  let u; try { u = new URL(url); } catch { return "That URL does not look right. Try something like yourcompany.com."; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "Only http and https websites can be audited.";
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".local")) return "That website address cannot be audited.";
  if (isIP(host)) return isBlockedIp(host) ? "That website address cannot be audited." : null;
  if (!HOST_RE.test(host) || !/\.[a-z]{2,}$/i.test(host)) return "That URL does not look right. Try something like yourcompany.com.";
  let addrs; try { addrs = await resolve(host, { all: true }); } catch { return "We could not resolve that website address."; }
  return addrs.some((x) => isBlockedIp(x.address)) ? "That website address cannot be audited." : null;
}

// rawBody: JSON text from the page. ip: the caller's address (only a hash is stored, to count requests).
export async function submitReadiness(rawBody, { ip = "unknown", store, mailer, resolve, now = Date.now(), env, fetchImpl }) {
  if (rawBody.length > MAX_BODY) throw new ReadinessError(413, "The form is too long.");
  let p; try { p = JSON.parse(rawBody); } catch { throw new ReadinessError(400, "Send JSON."); }
  if (!p || typeof p !== "object") throw new ReadinessError(400, "Send JSON.");
  const reply = (email) => ({ ok: true, email, preliminary: null, blocked: false, needs_category: false });
  if (clean(p.company_url, 10)) return reply(clean(p.work_email, 200)); // honeypot: looks accepted, does nothing

  const key = createHash("sha256").update(String(ip)).digest("hex").slice(0, 24);
  const recent = (await store.list(`readiness/rate/${key}/`)).filter((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) throw new ReadinessError(429, "Too many requests. Please wait a few minutes and try again.");
  await store.writeRecord(`readiness/rate/${key}/${now}-${randomUUID().slice(0, 8)}.json`, { at: new Date(now).toISOString() });

  const f = {
    name: clean(p.name, 120), work_email: clean(p.work_email, 200).toLowerCase(), website_url: normalizeUrl(clean(p.website_url, 400)),
    broad_category: clean(p.broad_category, 120), narrow_category_1: clean(p.narrow_category_1, 120), narrow_category_2: clean(p.narrow_category_2, 120),
    utm_source: clean(p.utm_source, 120), utm_medium: clean(p.utm_medium, 120), utm_campaign: clean(p.utm_campaign, 120), referrer: clean(p.referrer, 500),
  };
  const errors = {};
  if (!f.name) errors.name = "Please enter your full name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.work_email)) errors.work_email = "Please enter a valid work email.";
  else if (FREE_EMAIL_DOMAINS.includes(f.work_email.split("@").pop())) errors.work_email = "Please use your work email so we can send your report.";
  if (!f.website_url) errors.website_url = "Please enter your website URL.";
  else { const g = await ssrfGuard(f.website_url, resolve); if (g) errors.website_url = g; }
  const call = readCallConsent(p.call_consent, p.phone);
  if (call.error) errors.phone = call.error;
  if (Object.keys(errors).length) throw new ReadinessError(400, "A couple of fields need attention before we can run your audit.", errors);

  const at = new Date(now).toISOString();
  const phoneFields = call.phone ? { phone: call.phone, call_consent: call.consent } : {};
  await store.writeRecord(`readiness/leads/${now}-${randomUUID().slice(0, 8)}.json`, { submitted_at: at, ...f, ...phoneFields });
  if (call.consent) await recordCallConsent({ store, form: "agent_readiness", page: "/agent-readiness", name: f.name, email: f.work_email, company: f.website_url, phone: call.phone, now,
    ...(env ? { env } : {}), ...(fetchImpl ? { fetchImpl } : {}) });
  const cats = [f.broad_category, f.narrow_category_1, f.narrow_category_2].filter(Boolean);
  const text = [`New Agent Readiness Score request from agentized.com/agent-readiness.`, ``,
    `Name: ${f.name}`, `Work email: ${f.work_email}`, `Website: ${f.website_url}`,
    ...(call.phone ? [`Phone: ${call.phone}`] : []), ...(call.consent ? [`AI callback: yes, call me (consent wording ${CALL_CONSENT_VERSION} saved)`] : []),
    `Buyer categories: ${cats.length ? cats.join("; ") : "none given (detect from the site)"}`, ``,
    `UTM: ${[f.utm_source, f.utm_medium, f.utm_campaign].filter(Boolean).join(" / ") || "none"}`, `Referrer: ${f.referrer || "none"}`, ``,
    `They were told their report will be emailed to them. Run the audit and send it.`, `Submitted: ${at}`].join("\n");
  await mailer.send({ to: READINESS_TO, subject: `Agent Readiness request: ${f.website_url.replace(/^https?:\/\//, "")}`, text, replyTo: f.work_email });
  return reply(f.work_email);
}
