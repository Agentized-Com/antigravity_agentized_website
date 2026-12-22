// GET  /api/articles             list of published articles (no auth)
// GET  /api/articles?slug=<slug>  one article, with its markdown body (no auth)
// POST /api/articles             submit for approval: saves a draft and emails the author a Publish button
//      { author_first_name, title, summary, body_markdown, cover_image_url?, tags?, dry_run?, agent_id? }
//      With an agent_id the author has trusted, it is published right away (201).
// POST /api/edit                 { slug, agent_id?, dry_run?, and any of: title, summary, body_markdown, cover_image_url, tags }
import { ApiError, editArticle, getArticle, listArticles, submitArticle } from "../lib/articles.js";
import { CORS, errorResponse, json, mailer, readJson, store } from "../lib/runtime.js";
import { traced } from "../lib/master-log.js";

export default traced("Articles API", {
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
      // POST /api/edit (vercel.json rewrites it here with ?op=edit): change a published article, same approval as publishing.
      if (request.method === "POST" && new URL(request.url).searchParams.get("op") === "edit") {
        const result = await editArticle(await readJson(request), { store, mailer });
        return json(result, result.dry_run ? 200 : result.status === "updated" ? 200 : 202);
      }
      if (request.method === "POST") {
        const result = await submitArticle(await readJson(request), { store, mailer });
        return json(result, result.dry_run ? 200 : result.status === "published" ? 201 : 202);
      }
      return json({ error: "Use GET or POST." }, 405);
    } catch (err) {
      return errorResponse(err);
    }
  },
});
