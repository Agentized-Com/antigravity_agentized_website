// GET /api/submissions?author_first_name=<name>&draft_id=<id>  -> awaiting_approval | published (with url) | rejected | expired
import { ApiError, getSubmission } from "../lib/articles.js";
import { CORS, errorResponse, json, store } from "../lib/runtime.js";

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    try {
      const q = new URL(request.url).searchParams;
      if (!q.get("draft_id")) throw new ApiError(400, "draft_id is required.");
      return json(await getSubmission({ author_first_name: q.get("author_first_name"), draft_id: q.get("draft_id") }, { store }));
    } catch (err) {
      return errorResponse(err);
    }
  },
};
