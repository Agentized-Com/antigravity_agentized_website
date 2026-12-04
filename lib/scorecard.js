// POST /api/scorecard: the /scorecard page sends the seven answers when someone finishes it, and Cole and Mark get an email
// with the result. The scorecard asks for no name or email, so the email holds only the scores.
import { createHash, randomUUID } from "node:crypto";

export const SCORECARD_TO = ["cole@agentized.com", "mark@agentized.com"];
export const POINTS = ["Sales follow-up", "Intake and triage", "Customer replies", "Content and repurposing",
  "Research before outreach", "Scheduling and admin", "Agent oversight"];
export const MAX_BODY = 1024, MAX_PER_HOUR = 5;
const NOTES = { 2: "Big opportunity", 1: "Some opportunity", 0: "Not a priority" };

export class ScorecardError extends Error { constructor(status, message) { super(message); this.status = status; } }

// rawBody: JSON text { scores: [7 numbers, each 0, 1 or 2] }. ip: the caller's address (only a hash is stored, to count per hour).
export async function scorecardDone(rawBody, { ip = "unknown", store, mailer, now = Date.now() }) {
  if (rawBody.length > MAX_BODY) throw new ScorecardError(413, "The body must be 1 KB or less.");
  let b; try { b = JSON.parse(rawBody); } catch { throw new ScorecardError(400, "Send JSON."); }
  const s = b && b.scores;
  if (!Array.isArray(s) || s.length !== POINTS.length || !s.every((v) => v === 0 || v === 1 || v === 2)) {
    throw new ScorecardError(400, `scores must be ${POINTS.length} numbers, each 0, 1 or 2.`);
  }

  const key = createHash("sha256").update(String(ip)).digest("hex").slice(0, 24);
  const recent = (await store.list(`scorecard/rate/${key}/`)).filter((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - 3600e3);
  if (recent.length >= MAX_PER_HOUR) throw new ScorecardError(429, `Too many requests. The limit is ${MAX_PER_HOUR} per hour.`);
  await store.writeRecord(`scorecard/rate/${key}/${now}-${randomUUID().slice(0, 8)}.json`, { at: new Date(now).toISOString() });

  const total = s.reduce((a, v) => a + v, 0), band = total >= 10 ? "10–14" : total >= 5 ? "5–9" : "0–4";
  const order = POINTS.map((p, i) => ({ p, v: s[i], i })).sort((a, c) => c.v - a.v || a.i - c.i);
  const text = [`Someone finished the 7-Point Scorecard on agentized.com/scorecard.`, ``,
    `Total: ${total} out of 14 (band ${band})`, order[0].v > 0 ? `Highest area: ${order[0].p}` : `No area scored above 0.`, ``,
    ...order.map((o) => `${o.v} / 2  ${o.p} (${NOTES[o.v]})`), ``,
    `The scorecard asks for no name or email, so this is everything it collects.`, `Finished: ${new Date(now).toISOString()}`].join("\n");
  await mailer.send({ to: SCORECARD_TO, subject: `Scorecard finished: ${total}/14 (band ${band})`, text });
  return { ok: true };
}
