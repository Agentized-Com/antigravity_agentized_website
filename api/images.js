// POST /api/images  { data_base64 | source_url, alt? }  (Authorization: Bearer AGENT_API_KEY)
// Stores a PNG/JPEG/WebP/GIF (4 MB max) and returns its public URL plus ready-to-paste markdown.
import { checkApiKey, uploadImage } from "../lib/articles.js";
import { CORS, errorResponse, json, readJson, store } from "../lib/runtime.js";

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
      checkApiKey(request.headers);
      return json(await uploadImage(await readJson(request), { store }), 201);
    } catch (err) {
      return errorResponse(err);
    }
  },
};
