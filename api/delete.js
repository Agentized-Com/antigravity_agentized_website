// POST /api/delete  { slug, agent_id? }
// Emails the article's author a "Review and delete" button; the article is removed only when they click Delete.
// If the author already allowed this agent_id to act without asking, it is deleted right away (200).
import { requestDeletion } from "../lib/articles.js";
import { CORS, errorResponse, json, mailer, readJson, store } from "../lib/runtime.js";
import { traced } from "../lib/master-log.js";

export default traced("Delete approval page", {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
      const result = await requestDeletion(await readJson(request), { store, mailer });
      return json(result, result.status === "deleted" ? 200 : 202);
    } catch (err) {
      return errorResponse(err);
    }
  },
});
