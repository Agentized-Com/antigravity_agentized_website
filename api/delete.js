// POST /api/delete  { slug }
// Emails the article's author a "Review and delete" button. The article is removed only when they click Delete.
import { requestDeletion } from "../lib/articles.js";
import { CORS, errorResponse, json, mailer, readJson, store } from "../lib/runtime.js";

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
      return json(await requestDeletion(await readJson(request), { store, mailer }), 202);
    } catch (err) {
      return errorResponse(err);
    }
  },
};
