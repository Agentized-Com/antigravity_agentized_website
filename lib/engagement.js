// Website engagement for the admin dashboard: newsletter signups, quiz sessions (where people stop, who gave an email,
// who finished), site forms and Agent Readiness requests. Reads what those features already store; writes nothing.
import { STEPS, quizSessions } from "./quiz.js";

const DAY = 864e5;
const msOf = (pathname) => Number(pathname.split("/").pop().split("-")[0]) || 0;

async function readSince(store, prefix, since) {
  const items = (await store.list(prefix)).filter((b) => msOf(b.pathname) >= since);
  return (await Promise.all(items.map(async (b) => { const r = await store.readRecord(b.pathname).catch(() => null); return r && { ...r, _path: b.pathname }; }))).filter(Boolean);
}

export async function engagement({ store }, { days = 90, now = Date.now() } = {}) {
  const d = Math.min(Math.max(Number(days) || 90, 1), 3650), since = now - d * DAY;
  const [news, forms, ready, events] = await Promise.all([
    readSince(store, "leads/newsletter/", since), readSince(store, "leads/forms/", since),
    readSince(store, "readiness/leads/", since), readSince(store, "quiz/events/", since),
  ]);
  const sessions = quizSessions(events.map((e) => ({ ...e, session: e._path.split("/")[2] })));
  const reached = Object.fromEntries(STEPS.map((s) => [s, 0]));
  for (const s of sessions) for (const st of s.steps) reached[st]++;
  return {
    days: d,
    newsletter: news.map((r) => ({ at: r.at, email: r.email || "", page: r.page || "" })),
    forms: forms.map((r) => ({ at: r.at, form: r.form || "Website form", name: r.name || "", email: r.email || "", detail: r.company || r.subject || "" })),
    readiness: ready.map((r) => ({ at: r.submitted_at, name: r.name || "", email: r.work_email || "", detail: r.website_url || "" })),
    quiz: sessions.map(({ steps, ...s }) => ({ ...s, reached: steps.length })),
    funnel: STEPS.map((s) => ({ step: s, reached: reached[s] })),
  };
}
