// POST /api/request-code  { author_first_name, title, summary? }  (Authorization: Bearer AGENT_API_KEY)
// Emails a one-time approval code to the author. See lib/articles.js for the full flow.
import { checkApiKey, requestCode } from "../lib/articles.js";
import { CORS, errorResponse, json, mailer, readJson, store } from "../lib/runtime.js";

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
      checkApiKey(request.headers);
      return json(await requestCode(await readJson(request), { store, mailer }));
    } catch (err) {
      return errorResponse(err);
    }
  },
};
