// GET /api/submissions?author_first_name=<name>&draft_id=<id>  -> awaiting_approval | published (with url) | rejected | expired
// POST /api/reset-key (vercel.json rewrites it here with ?op=reset)  { author_first_name, agent_id }
//   -> the agent_id goes back to needing the author's approval by email for everything.
import { ApiError, getSubmission, resetAgentKey } from "../lib/articles.js";
import { CORS, errorResponse, json, mailer, readJson, store } from "../lib/runtime.js";
import { QuoteError, submitQuote } from "../lib/quote.js";
import { SubscribeError, subscribe } from "../lib/subscribe.js";
import { ScorecardError, scorecardDone } from "../lib/scorecard.js";
import { QuizError, emailQuizReport, submitQuiz } from "../lib/quiz.js";
import { LeadError, submitLead } from "../lib/lead.js";
import { ReadinessError, submitReadiness } from "../lib/readiness.js";
import { traced } from "../lib/master-log.js";
import { TrackError, recordTrack } from "../lib/track.js";
import { filledHoneypot, isBot } from "../lib/bot-check.js";
// POST /api/quote-request (vercel.json rewrites it here with ?op=quote): see lib/quote.js. Kept in this function so the site
// does not need another serverless function.

async function quote(request) {
  if (request.method !== "POST") return json({ ok: false, error: "Use POST with a JSON body." }, 405);
  try {
    const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    return json(await submitQuote(await request.text(), { ip, store, mailer }));
  } catch (err) {
    if (err instanceof QuoteError) return json({ ok: false, error: err.message }, err.status);
    console.error(err);
    return json({ ok: false, error: "Could not send the request. Use the form at https://www.agentized.com/contact#quote." }, 502);
  }
}

// POST /api/subscribe (vercel.json rewrites it here with ?op=subscribe): see lib/subscribe.js. A browser form post gets a
// redirect to the thank-you page; a JSON post gets JSON.
async function subscribeOp(request) {
  const isForm = !/application\/json/i.test(request.headers.get("content-type") || "");
  const fail = (status, error) => isForm ? new Response(error, { status, headers: { "content-type": "text/plain; charset=utf-8" } }) : json({ ok: false, error }, status);
  if (request.method !== "POST") return fail(405, "Use POST.");
  try {
    const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const raw = await request.text();
    if (filledHoneypot(raw, request.headers.get("content-type") || "")) return isForm ? new Response(null, { status: 303, headers: { location: "/thanks.html" } }) : json({ ok: true });
    const out = await subscribe(raw, { contentType: request.headers.get("content-type") || "", ip, store, mailer });
    return isForm ? new Response(null, { status: 303, headers: { location: "/thanks.html" } }) : json(out);
  } catch (err) {
    if (err instanceof SubscribeError) return fail(err.status, err.message);
    console.error(err);
    return fail(502, "Could not subscribe right now. Please try again later.");
  }
}

// POST /api/scorecard (vercel.json rewrites it here with ?op=scorecard): see lib/scorecard.js.
async function scorecardOp(request) {
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  try {
    const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    return json(await scorecardDone(await request.text(), { ip, store, mailer }));
  } catch (err) {
    if (err instanceof ScorecardError) return json({ ok: false, error: err.message }, err.status);
    console.error(err);
    return json({ ok: false, error: "Could not send the result." }, 502);
  }
}

// POST /api/quiz (vercel.json rewrites it here with ?op=quiz): see lib/quiz.js.
async function quizOp(request) {
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  try {
    const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    return json(await submitQuiz(await request.text(), { ip, ua: request.headers.get("user-agent") || "", store, mailer }));
  } catch (err) {
    if (err instanceof QuizError) return json({ ok: false, error: err.message }, err.status);
    console.error(err);
    return json({ ok: false, error: "Could not send." }, 502);
  }
}

// GET /api/quiz-report (vercel.json rewrites it here with ?op=quizreport): emails the quiz spreadsheet to Cole and Mark.
// It only ever emails those two addresses, so the link needs no password. Limited to once every 5 minutes.
async function quizReportOp() {
  try {
    return json(await emailQuizReport({ store, mailer }));
  } catch (err) {
    if (err instanceof QuizError) return json({ ok: false, error: err.message }, err.status);
    console.error(err);
    return json({ ok: false, error: "Could not build the report." }, 502);
  }
}

// POST /api/lead (vercel.json rewrites it here with ?op=lead): the site's lead forms, see lib/lead.js. Browser form posts
// get a redirect to the thank-you page.
async function leadOp(request) {
  const fail = (status, error) => new Response(error, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (request.method !== "POST") return fail(405, "Use POST.");
  try {
    const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const raw = await request.text();
    if (filledHoneypot(raw, request.headers.get("content-type") || "")) return new Response(null, { status: 303, headers: { location: "/thanks.html" } }); // a bot: pretend it worked
    await submitLead(raw, { ip, store, mailer });
    return new Response(null, { status: 303, headers: { location: "/thanks.html" } });
  } catch (err) {
    if (err instanceof LeadError) return fail(err.status, err.message);
    console.error(err);
    return fail(502, "Could not send the form right now. Please email cole@agentized.com.");
  }
}

// POST /api/agent-readiness (vercel.json rewrites it here with ?op=readiness): see lib/readiness.js. JSON in, JSON out.
async function readinessOp(request) {
  if (request.method !== "POST") return json({ ok: false, message: "Use POST." }, 405);
  try {
    const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    return json(await submitReadiness(await request.text(), { ip, store, mailer }));
  } catch (err) {
    if (err instanceof ReadinessError) return json({ ok: false, message: err.message, ...(err.errors ? { errors: err.errors } : {}) }, err.status);
    console.error(err);
    return json({ ok: false, message: "Could not send the request." }, 502);
  }
}

// POST /api/track (vercel.json rewrites it here with ?op=track): click counts from /track.js and AI bot visits from
// middleware.js. See lib/track.js. Always answers 204 to browsers so nothing shows in their console.
async function trackOp(request) {
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  try {
    const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    await recordTrack(await request.text(), { ip, origin: request.headers.get("origin") || "", botHeader: request.headers.get("x-agz-bot") || "", store });
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof TrackError) return json({ ok: false, error: err.message }, err.status);
    console.error(err);
    return json({ ok: false }, 502);
  }
}

export default traced("Website forms & submissions API", {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    // Vercel BotID (lib/bot-check.js) on every public form.
    const formOp = new URL(request.url).searchParams.get("op");
    if (request.method === "POST" && ["quote", "subscribe", "lead", "readiness", "scorecard", "quiz"].includes(formOp) && (await isBot(request))) {
      const text = "We couldn't confirm you're a person, so the form wasn't sent. Please try again in a normal browser, or email cole@agentized.com.";
      return formOp === "lead" || (formOp === "subscribe" && !/json/i.test(request.headers.get("content-type") || ""))
        ? new Response(text, { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } }) : json({ ok: false, error: text, message: text }, 403);
    }
    if (new URL(request.url).searchParams.get("op") === "quote") return quote(request);
    if (new URL(request.url).searchParams.get("op") === "subscribe") return subscribeOp(request);
    if (new URL(request.url).searchParams.get("op") === "lead") return leadOp(request);
    if (new URL(request.url).searchParams.get("op") === "readiness") return readinessOp(request);
    if (new URL(request.url).searchParams.get("op") === "scorecard") return scorecardOp(request);
    if (new URL(request.url).searchParams.get("op") === "quiz") return quizOp(request);
    if (new URL(request.url).searchParams.get("op") === "quizreport") return quizReportOp();
    if (new URL(request.url).searchParams.get("op") === "track") return trackOp(request);
    try {
      if (request.method === "POST" && new URL(request.url).searchParams.get("op") === "reset") {
        return json(await resetAgentKey(await readJson(request), { store, mailer }));
      }
      if (request.method !== "GET") return json({ error: "Use GET." }, 405);
      const q = new URL(request.url).searchParams;
      if (!q.get("draft_id")) throw new ApiError(400, "draft_id is required.");
      return json(await getSubmission({ author_first_name: q.get("author_first_name"), draft_id: q.get("draft_id") }, { store }));
    } catch (err) {
      return errorResponse(err);
    }
  },
});
