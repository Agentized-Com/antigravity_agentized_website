// POST /api/images  { request_id, author_first_name, data_base64 | source_url, alt? }
// Only works while a publish request (from /api/request-code) is open.
// Stores a PNG/JPEG/WebP/GIF (4 MB max) and returns its public URL plus ready-to-paste markdown.
import { uploadImage } from "../lib/articles.js";
import { CORS, errorResponse, json, readJson, store } from "../lib/runtime.js";

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
      return json(await uploadImage(await readJson(request), { store }), 201);
    } catch (err) {
      return errorResponse(err);
    }
  },
};
