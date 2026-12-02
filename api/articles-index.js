// /articles (vercel.json rewrites it here): the articles hub with every article link in the HTML.
import { listArticles } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { articlesHub } from "../lib/render.js";

export default {
  async fetch() {
    const articles = await listArticles({ store }).catch((err) => { console.error(err); return []; });
    return new Response(articlesHub(articles), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" },
    });
  },
};
