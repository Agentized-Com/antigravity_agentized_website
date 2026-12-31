// Renders /articles/<slug> as a full HTML page, and /articles/<slug>.md as Markdown (vercel.json rewrites both here).
import { getArticle } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { articleMarkdown, articlePage, notFoundPage } from "../lib/render.js";
import { traced } from "../lib/master-log.js";
import { sessionFor } from "../lib/admin.js";
import { accessFor } from "../lib/roles.js";
import { SAMPLES, SAMPLE_BANNER } from "../lib/article-samples.js";

const HTML = { "Content-Type": "text/html; charset=utf-8" };

export default traced("Article pages", {
  async fetch(request) {
    // ?sample=<type>: a sample of that type's layout, for signed-in dashboard users who can see articles. Never indexed.
    const sample = new URL(request.url).searchParams.get("sample");
    if (sample) {
      const session = await sessionFor(request, { store }).catch(() => null);
      const access = session && (await accessFor(session, { store }).catch(() => null));
      if (!access?.perms.has("articles.view")) return new Response("Sign in to the dashboard first.", { status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      if (!SAMPLES[sample]) return new Response(notFoundPage(), { status: 404, headers: HTML });
      const html = articlePage(SAMPLES[sample]).replace("</head>", '    <meta name="robots" content="noindex, nofollow">\n</head>').replace(/<body([^>]*)>/, `<body$1>${SAMPLE_BANNER}`);
      return new Response(html, { headers: { ...HTML, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });
    }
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
