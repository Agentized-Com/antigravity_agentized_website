// AI callback consent: phone required only when "Yes, call me" is ticked, a consent record per tick, then the webhook.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { submitLead } from "../lib/lead.js";
import { submitReadiness } from "../lib/readiness.js";
import { CALL_CONSENT_TEXT, PHONE_LABEL } from "../lib/callback.js";

function memStore() {
  const m = new Map();
  return { m, async list(p) { return [...m.keys()].filter((k) => k.startsWith(p)).map((pathname) => ({ pathname })); },
    async writeRecord(k, v) { m.set(k, JSON.parse(JSON.stringify(v))); }, async readRecord(k) { return m.get(k) ?? null; } };
}
const mailer = () => ({ sent: [], async send(x) { this.sent.push(x); } });
const hook = () => { const calls = []; const f = async (url, o) => { calls.push({ url, body: JSON.parse(o.body) }); return { ok: true, status: 200 }; }; f.calls = calls; return f; };
const consents = (s) => [...s.m.entries()].filter(([k]) => k.startsWith("consents/calls/")).map(([, v]) => v);
const contact = (extra) => new URLSearchParams({ form_name: "contact_inquiry", _subject: "New inquiry from agentized.com", name: "Pat Lee", email: "pat@acme.test", company: "Acme", topic: "general", message: "Hello there", consent: "on", ...extra }).toString();

test("contact form: no tick means no phone needed and no consent record", async () => {
  const store = memStore(), f = hook();
  await submitLead(contact({}), { store, mailer: mailer(), env: { CALLBACK_WEBHOOK_URL: "https://hook.test/x" }, fetchImpl: f });
  assert.equal(consents(store).length, 0); assert.equal(f.calls.length, 0);
});

test("contact form: tick without a phone is refused", async () => {
  await assert.rejects(submitLead(contact({ call_consent: "yes" }), { store: memStore(), mailer: mailer() }), /phone number/);
  await assert.rejects(submitLead(contact({ call_consent: "yes", phone: "12" }), { store: memStore(), mailer: mailer() }), /does not look right/);
});

test("contact form: tick saves the consent record and sends the webhook", async () => {
  const store = memStore(), f = hook(), now = Date.parse("2026-12-31T10:00:00Z");
  await submitLead(contact({ call_consent: "yes", phone: "+1 (555) 010-2030" }), { store, mailer: mailer(), now, env: { CALLBACK_WEBHOOK_URL: "https://hook.test/x" }, fetchImpl: f });
  const [r] = consents(store);
  assert.equal(r.phone, "+1 (555) 010-2030"); assert.equal(r.consented_at, "2026-12-31T10:00:00.000Z"); assert.equal(r.page, "/contact");
  assert.equal(r.wording_version, "v2"); assert.equal(r.wording_version_date, "2026-12-31"); assert.match(r.terms_url, /privacy#ai-calls$/); assert.equal(r.wording, CALL_CONSENT_TEXT);
  assert.equal(r.webhook.status, "sent");
  assert.equal(f.calls.length, 1);
  const b = f.calls[0].body;
  assert.deepEqual([b.name, b.email, b.phone, b.company, b.form], ["Pat Lee", "pat@acme.test", "+1 (555) 010-2030", "Acme", "contact_inquiry"]);
  assert.equal(b.consent.wording_version, "v2"); assert.equal(b.consent.page, "/contact");
});

test("assessment: no webhook URL yet still saves the record", async () => {
  const store = memStore();
  const body = new URLSearchParams({ form_name: "assessment_application", first_name: "Sam", last_name: "Ray", email: "sam@co.test", company: "Co", call_consent: "yes", phone: "555 010 9999" }).toString();
  await submitLead(body, { store, mailer: mailer(), env: {} });
  const [r] = consents(store);
  assert.equal(r.name, "Sam Ray"); assert.equal(r.page, "/assessment"); assert.equal(r.webhook.status, "not_set_up");
});

test("agent readiness: phone required only when ticked; tick records consent", async () => {
  const resolve = async () => [{ address: "93.184.216.34" }], base = { name: "Kim Ng", work_email: "kim@acme.io", website_url: "acme.io" };
  await assert.rejects(submitReadiness(JSON.stringify({ ...base, call_consent: true }), { store: memStore(), mailer: mailer(), resolve }), (e) => e.errors && /phone/.test(e.errors.phone));
  const s1 = memStore(); await submitReadiness(JSON.stringify(base), { store: s1, mailer: mailer(), resolve }); assert.equal(consents(s1).length, 0);
  const s2 = memStore(), f = hook(), m = mailer();
  await submitReadiness(JSON.stringify({ ...base, call_consent: true, phone: "555-010-4444" }), { store: s2, mailer: m, resolve, env: { CALLBACK_WEBHOOK_URL: "https://hook.test/x" }, fetchImpl: f });
  const [r] = consents(s2);
  assert.equal(r.page, "/agent-readiness"); assert.equal(r.phone, "555-010-4444"); assert.equal(f.calls[0].body.form, "agent_readiness");
  assert.match(m.sent[0].text, /AI callback: yes/);
});

test("the privacy policy holds the full call terms at #ai-calls", () => {
  const s = readFileSync(new URL("../privacy.html", import.meta.url), "utf8").replace(/&ldquo;|&rdquo;/g, '"');
  assert.match(s, /id="ai-calls"/); assert.ok(s.includes(CALL_CONSENT_TEXT.replace(/^Yes, call me\. /, "")));
});

test("the three forms show the exact label and wording, unticked and not required", () => {
  const html = (s) => s.replace(/&quot;/g, '"');
  for (const page of ["contact.html", "assessment.html", "agent-readiness.html"]) {
    const s = readFileSync(new URL(`../${page}`, import.meta.url), "utf8");
    assert.ok(s.includes(PHONE_LABEL), `${page} label`);
    assert.ok(/Yes, call me\. <a href="\/privacy#ai-calls">Privacy policy<\/a>/.test(s), `${page} wording`);
    const box = s.match(/<input[^>]*name="call_consent"[^>]*>/)[0];
    assert.doesNotMatch(box, /\bchecked\b|\brequired\b/, page);
  }
});
