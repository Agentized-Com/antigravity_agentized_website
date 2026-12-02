// Renders /articles/<slug> as a full HTML page (vercel.json rewrites /articles/:slug here).
import { getArticle } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { articlePage, notFoundPage } from "../lib/render.js";

const HTML = { "Content-Type": "text/html; charset=utf-8" };

export default {
  async fetch(request) {
    const slug = new URL(request.url).searchParams.get("slug");
    try {
      const article = slug && (await getArticle(slug, { store }));
      if (!article) return new Response(notFoundPage(), { status: 404, headers: HTML });
      return new Response(articlePage(article), {
        headers: { ...HTML, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600" },
      });
    } catch (err) {
      console.error(err);
      return new Response(notFoundPage(), { status: 500, headers: HTML });
    }
  },
};
