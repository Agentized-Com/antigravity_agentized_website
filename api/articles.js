// GET  /api/articles             list of published articles (no auth)
// GET  /api/articles?slug=<slug>  one article, with its markdown body (no auth)
// POST /api/articles             publish, with the emailed approval code (Authorization: Bearer AGENT_API_KEY)
//      { request_id, code, author_first_name, title, summary, body_markdown, cover_image_url?, tags? }
import { ApiError, checkApiKey, getArticle, listArticles, publishArticle } from "../lib/articles.js";
import { CORS, errorResponse, json, readJson, store } from "../lib/runtime.js";

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      if (request.method === "GET") {
        const slug = new URL(request.url).searchParams.get("slug");
        if (!slug) return json({ articles: await listArticles({ store }) }, 200, { "Cache-Control": "public, s-maxage=30" });
        const article = await getArticle(slug, { store });
        if (!article) throw new ApiError(404, "No article with that slug.");
        return json(article, 200, { "Cache-Control": "public, s-maxage=30" });
      }
      if (request.method === "POST") {
        checkApiKey(request.headers);
        return json(await publishArticle(await readJson(request), { store }), 201);
      }
      return json({ error: "Use GET or POST." }, 405);
    } catch (err) {
      return errorResponse(err);
    }
  },
};
