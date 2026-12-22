// /articles (vercel.json rewrites it here): the articles hub with every article link in the HTML.
import { listArticles } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { articlesHub } from "../lib/render.js";
import { traced } from "../lib/master-log.js";

export default traced("Articles index", {
  async fetch(request) {
    const articles = await listArticles({ store }).catch((err) => { console.error(err); return []; });
    return new Response(articlesHub(articles, Date.now(), new URL(request.url).searchParams.get("page") || 1), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, s-maxage=15, stale-while-revalidate=15" },
    });
  },
});
