// GET /api/submissions?author_first_name=<name>&draft_id=<id>  -> awaiting_approval | published (with url) | rejected | expired
// POST /api/reset-key (vercel.json rewrites it here with ?op=reset)  { author_first_name, agent_id }
//   -> the agent_id goes back to needing the author's approval by email for everything.
import { ApiError, getSubmission, resetAgentKey } from "../lib/articles.js";
import { CORS, errorResponse, json, mailer, readJson, store } from "../lib/runtime.js";

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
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
};
