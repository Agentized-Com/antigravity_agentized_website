// /api/quiz: the /quiz page sends
//   "quiz_step"    each step a visitor reaches (start, each answer, email screen, result, fit check, booking click),
//                  stored with the visitor's IP address and the time, so we can see where people stop;
//   "quiz_lead"    name, email, rung, blocker and answers when someone asks for their result (emailed to Cole and Mark);
//   "quiz_qualify" the five fit questions (emailed to Cole and Mark).
// /api/quiz-report builds a spreadsheet (CSV) of every quiz session and emails it to Cole and Mark.
import { createHash, randomUUID } from "node:crypto";

export const QUIZ_TO = ["cole@agentized.com", "mark@agentized.com"];
export const MAX_BODY = 8 * 1024, MAX_PER_HOUR = 10, MAX_STEPS_PER_HOUR = 200, REPORT_EVERY_MS = 5 * 60e3;
export const STEPS = ["start", "q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8", "gate", "lead", "result", "fit_open", "qualify", "book_click"];
const OK = { ok: true };

export class QuizError extends Error { constructor(status, message) { super(message); this.status = status; } }

const clip = (v, n = 300) => (v == null ? "" : String(v).replace(/[\r\n]+/g, " ").trim().slice(0, n));
const ipKey = (ip) => createHash("sha256").update(String(ip)).digest("hex").slice(0, 24);
const sessionId = (v) => (typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : "");

async function limit(store, prefix, max, now) {
  const recent = (await store.list(prefix)).filter((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - 3600e3);
  if (recent.length >= max) throw new QuizError(429, `Too many requests. The limit is ${max} per hour.`);
  await store.writeRecord(`${prefix}${now}-${randomUUID().slice(0, 8)}.json`, { at: new Date(now).toISOString() });
}

// Every event for one session lives under quiz/events/<session>/ so the report can rebuild the session.
async function logEvent(store, session, ev, now) {
  if (!session) return;
  await store.writeRecord(`quiz/events/${session}/${now}-${randomUUID().slice(0, 6)}.json`, { ...ev, at: new Date(now).toISOString() });
}

export async function submitQuiz(rawBody, { ip = "unknown", ua = "", store, mailer, now = Date.now() }) {
  if (rawBody.length > MAX_BODY) throw new QuizError(413, "The body must be 8 KB or less.");
  let b; try { b = JSON.parse(rawBody); } catch { throw new QuizError(400, "Send JSON."); }
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new QuizError(400, "Send a JSON object.");
  const session = sessionId(b.session);

  if (b.type === "quiz_step") {
    if (!session) throw new QuizError(400, "session is required.");
    if (!STEPS.includes(b.step)) throw new QuizError(400, `step must be one of: ${STEPS.join(", ")}.`);
    await limit(store, `quiz/steprate/${ipKey(ip)}/`, MAX_STEPS_PER_HOUR, now);
    await logEvent(store, session, { type: "step", step: b.step, ip: clip(ip, 64), ua: clip(ua, 200) }, now);
    return OK;
  }

  if (b.type !== "quiz_lead" && b.type !== "quiz_qualify") throw new QuizError(400, "type must be quiz_step, quiz_lead or quiz_qualify.");
  const email = clip(b.email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new QuizError(400, "email is not a valid email address.");
  await limit(store, `quiz/rate/${ipKey(ip)}/`, MAX_PER_HOUR, now);

  const name = clip(b.name, 100), company = clip(b.company, 200);
  const utm = b.utm && typeof b.utm === "object" ? Object.entries(b.utm).map(([k, v]) => `${clip(k, 30)}=${clip(v, 100)}`).join(", ") : "";
  let subject, lines;
  if (b.type === "quiz_lead") {
    await logEvent(store, session, { type: "lead", ip: clip(ip, 64), ua: clip(ua, 200), email, name, company, rung: clip(b.rung, 2), blocker: clip(b.top_blocker_name, 100), utm }, now);
    await store.writeRecord(`leads/quiz/${now}-${randomUUID().slice(0, 8)}.json`, { email, name, company, rung: clip(b.rung, 2), at: new Date(now).toISOString() }); // admin dashboard
    const scores = b.blocker_scores && typeof b.blocker_scores === "object"
      ? Object.entries(b.blocker_scores).map(([k, v]) => `  ${clip(k, 20)}: ${Number(v) || 0}%`) : [];
    const answers = Array.isArray(b.answers) ? b.answers.slice(0, 12).map((a, i) => `  ${i + 1}. ${clip(a && a.question, 200)}\n     ${clip(a && a.answer, 200)}`) : [];
    subject = `Quiz lead: ${name || email} (rung ${clip(b.rung, 2)})`;
    lines = [`Someone finished the rung quiz on agentized.com/quiz.`, ``, `Name: ${name}`, `Email: ${email}`, `Company: ${company || "(not given)"}`,
      `Rung: ${clip(b.rung, 2)} ${clip(b.rung_name, 40)}`, `Biggest blocker: ${clip(b.top_blocker_name, 100) || "none stood out"}`, ``,
      `Blocker scores:`, ...scores, ``, `Answers:`, ...answers];
  } else {
    await logEvent(store, session, { type: "qualify", ip: clip(ip, 64), email, fit: b.fit === true, revenue: clip(b.revenue), funded: clip(b.funded) }, now);
    subject = `Quiz fit check: ${name || email} (${b.fit === true ? "fit" : "not a fit"})`;
    lines = [`Someone checked their fit after the rung quiz.`, ``, `Name: ${name}`, `Email: ${email}`, `Company: ${company || "(not given)"}`,
      `Result: ${b.fit === true ? "fit (shown the booking button)" : "not a fit (sent to the book)"}`, ``,
      `Yearly revenue: ${clip(b.revenue)}`, `Team size: ${clip(b.team)}`, `Role: ${clip(b.role)}`, `Raised outside funding: ${clip(b.funded)}`,
      `First job for an agent: ${clip(b.first_job)}`, `Rung: ${clip(b.rung, 2)}`, `Biggest blocker: ${clip(b.top_blocker, 30) || "none"}`];
  }
  lines.push(``, `Source: ${utm || "(no UTM tags)"}`, ``, `Reply to this email to answer them.`);
  await mailer.send({ to: QUIZ_TO, subject: subject.replace(/\s+/g, " ").slice(0, 150), text: lines.join("\n"), replyTo: email });
  return OK;
}

export const STEP_LABEL = { start: "Started", q1: "Question 1", q2: "Question 2", q3: "Question 3", q4: "Question 4", q5: "Question 5", q6: "Question 6",
  q7: "Question 7", q8: "Question 8", gate: "Email screen", lead: "Entered email", result: "Saw result", fit_open: "Opened fit check",
  qualify: "Sent fit check", book_click: "Clicked Book a call" };
const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// Rebuilds one row per session from its events. "Email from same IP within 1 min" looks across all sessions for an email
// entered from the same IP address within 60 seconds of this session's last step (catches people who restarted).
// One row per quiz session, newest first. Used by the emailed report and the dashboard's Engagement page.
export function quizSessions(events) {
  const bySession = new Map();
  for (const e of events) { if (!bySession.has(e.session)) bySession.set(e.session, []); bySession.get(e.session).push(e); }
  const leads = events.filter((e) => e.type === "lead");
  const rows = [];
  for (const [session, evs] of bySession) {
    evs.sort((a, c) => a.at.localeCompare(c.at));
    const steps = evs.filter((e) => e.type === "step");
    const furthest = steps.reduce((m, e) => Math.max(m, STEPS.indexOf(e.step)), -1);
    const last = evs[evs.length - 1], first = evs[0];
    const lead = evs.find((e) => e.type === "lead"), qual = evs.find((e) => e.type === "qualify");
    const resultAt = (steps.find((e) => e.step === "result") || {}).at || "";
    const ip = (evs.find((e) => e.ip) || {}).ip || "";
    const lastMs = Date.parse(last.at);
    const near = leads.filter((l) => l.ip === ip && Math.abs(Date.parse(l.at) - lastMs) <= 60e3);
    rows.push({ session, ip, started: first.at, last_step: STEP_LABEL[STEPS[furthest]] || "", last_activity: last.at,
      completed: resultAt ? "Yes" : "No", completed_at: resultAt, email: lead ? lead.email : "", name: lead ? lead.name : "",
      company: lead ? lead.company : "", email_at: lead ? lead.at : "",
      email_within_1_min: near.length ? "Yes" : "No", emails_same_ip_1_min: [...new Set(near.map((l) => l.email))].join(" "),
      rung: lead ? lead.rung : "", blocker: lead ? lead.blocker : "", fit: qual ? (qual.fit ? "Yes" : "No") : "",
      revenue: qual ? qual.revenue : "", booked: steps.some((e) => e.step === "book_click") ? "Yes" : "No",
      source: lead ? lead.utm : "", browser: (evs.find((e) => e.ua) || {}).ua || "", steps: [...new Set(steps.map((e) => e.step))] });
  }
  return rows.sort((a, c) => c.started.localeCompare(a.started));
}

export function buildReport(events) {
  const rows = quizSessions(events);
  const head = ["Session", "IP address", "Started (UTC)", "Furthest step", "Last activity (UTC)", "Completed", "Completed at (UTC)",
    "Email", "Name", "Company", "Email entered at (UTC)", "Email from same IP within 1 min", "Emails from same IP within 1 min",
    "Rung", "Biggest blocker", "Fit", "Revenue", "Clicked Book a call", "Source (UTM)", "Browser"];
  const keys = ["session", "ip", "started", "last_step", "last_activity", "completed", "completed_at", "email", "name", "company", "email_at",
    "email_within_1_min", "emails_same_ip_1_min", "rung", "blocker", "fit", "revenue", "booked", "source", "browser"];
  return { count: rows.length, csv: [head, ...rows.map((r) => keys.map((k) => r[k]))].map((r) => r.map(csvCell).join(",")).join("\n") + "\n" };
}

export async function emailQuizReport({ store, mailer, now = Date.now() }) {
  const sent = (await store.list("quiz/reportrate/")).some((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - REPORT_EVERY_MS);
  if (sent) throw new QuizError(429, "A report was emailed in the last 5 minutes. Check your inbox.");
  await store.writeRecord(`quiz/reportrate/${now}-${randomUUID().slice(0, 6)}.json`, { at: new Date(now).toISOString() });
  const blobs = await store.list("quiz/events/");
  const events = [];
  for (const blob of blobs) {
    const rec = await store.readFile(blob);
    if (rec) events.push({ ...rec, session: blob.pathname.split("/")[2] });
  }
  const { count, csv } = buildReport(events);
  const day = new Date(now).toISOString().slice(0, 10);
  await mailer.send({ to: QUIZ_TO, subject: `Quiz report ${day}: ${count} session${count === 1 ? "" : "s"}`,
    text: `The quiz spreadsheet is attached (${count} session${count === 1 ? "" : "s"}, newest first). Open it in Excel or Google Sheets.`,
    attachments: [{ filename: `agentized-quiz-${day}.csv`, content: Buffer.from(csv, "utf8").toString("base64") }] });
  return { ok: true, message: `Report with ${count} session${count === 1 ? "" : "s"} emailed to Cole and Mark.` };
}
