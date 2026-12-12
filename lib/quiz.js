// POST /api/quiz: the /quiz page sends two payloads, "quiz_lead" (name, email, rung, blocker, answers) when someone asks for
// their result, and "quiz_qualify" (the five fit questions) when they check their fit. Each one is emailed to Cole and Mark.
import { createHash, randomUUID } from "node:crypto";

export const QUIZ_TO = ["cole@agentized.com", "mark@agentized.com"];
export const MAX_BODY = 8 * 1024, MAX_PER_HOUR = 10;
const OK = { ok: true };

export class QuizError extends Error { constructor(status, message) { super(message); this.status = status; } }

const clip = (v, n = 300) => (v == null ? "" : String(v).replace(/[\r\n]+/g, " ").trim().slice(0, n));

export async function submitQuiz(rawBody, { ip = "unknown", store, mailer, now = Date.now() }) {
  if (rawBody.length > MAX_BODY) throw new QuizError(413, "The body must be 8 KB or less.");
  let b; try { b = JSON.parse(rawBody); } catch { throw new QuizError(400, "Send JSON."); }
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new QuizError(400, "Send a JSON object.");
  if (b.type !== "quiz_lead" && b.type !== "quiz_qualify") throw new QuizError(400, "type must be quiz_lead or quiz_qualify.");
  const email = clip(b.email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new QuizError(400, "email is not a valid email address.");

  const key = createHash("sha256").update(String(ip)).digest("hex").slice(0, 24);
  const recent = (await store.list(`quiz/rate/${key}/`)).filter((x) => Number(x.pathname.split("/").pop().split("-")[0]) > now - 3600e3);
  if (recent.length >= MAX_PER_HOUR) throw new QuizError(429, `Too many requests. The limit is ${MAX_PER_HOUR} per hour.`);
  await store.writeRecord(`quiz/rate/${key}/${now}-${randomUUID().slice(0, 8)}.json`, { at: new Date(now).toISOString() });

  const name = clip(b.name, 100), company = clip(b.company, 200);
  const utm = b.utm && typeof b.utm === "object" ? Object.entries(b.utm).map(([k, v]) => `${clip(k, 30)}=${clip(v, 100)}`).join(", ") : "";
  let subject, lines;
  if (b.type === "quiz_lead") {
    const scores = b.blocker_scores && typeof b.blocker_scores === "object"
      ? Object.entries(b.blocker_scores).map(([k, v]) => `  ${clip(k, 20)}: ${Number(v) || 0}%`) : [];
    const answers = Array.isArray(b.answers) ? b.answers.slice(0, 12).map((a, i) => `  ${i + 1}. ${clip(a && a.question, 200)}\n     ${clip(a && a.answer, 200)}`) : [];
    subject = `Quiz lead: ${name || email} (rung ${clip(b.rung, 2)})`;
    lines = [`Someone finished the rung quiz on agentized.com/quiz.`, ``, `Name: ${name}`, `Email: ${email}`, `Company: ${company || "(not given)"}`,
      `Rung: ${clip(b.rung, 2)} ${clip(b.rung_name, 40)}`, `Biggest blocker: ${clip(b.top_blocker_name, 100) || "none stood out"}`, ``,
      `Blocker scores:`, ...scores, ``, `Answers:`, ...answers];
  } else {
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
