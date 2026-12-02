// POST /api/request-code  { author_first_name, title, summary? }
// Emails a one-time approval code to the author. See lib/articles.js for the full flow.
import { requestCode } from "../lib/articles.js";
import { CORS, errorResponse, json, mailer, readJson, store } from "../lib/runtime.js";

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
      return json(await requestCode(await readJson(request), { store, mailer }));
    } catch (err) {
      return errorResponse(err);
    }
  },
};
