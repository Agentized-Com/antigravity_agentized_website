// Renders /articles/<slug> as a full HTML page, and /articles/<slug>.md as Markdown (vercel.json rewrites both here).
import { getArticle } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { articleMarkdown, articlePage, notFoundPage } from "../lib/render.js";
import { traced } from "../lib/master-log.js";

const HTML = { "Content-Type": "text/html; charset=utf-8" };

export default traced("Article pages", {
  async fetch(request) {
    const raw = new URL(request.url).searchParams.get("slug") || "";
    const markdown = raw.endsWith(".md");
    const slug = markdown ? raw.slice(0, -3) : raw;
    try {
      const article = slug && (await getArticle(slug, { store }));
      if (!article) return new Response(notFoundPage(), { status: 404, headers: HTML });
      if (markdown) {
        // Plain Markdown for AI agents; the HTML page stays the canonical one for search engines.
        return new Response(articleMarkdown(article), { headers: {
          "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60",
          Link: `<https://www.agentized.com/articles/${article.slug}>; rel="canonical"`,
        } });
      }
      return new Response(articlePage(article), {
        headers: { ...HTML, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" },
      });
    } catch (err) {
      console.error(err);
      return new Response(notFoundPage(), { status: 500, headers: HTML });
    }
  },
});
