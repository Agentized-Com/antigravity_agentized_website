// /articles-sitemap.xml: every published article, so search engines and AI crawlers find new posts.
import { SITE, listArticles } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { traced } from "../lib/master-log.js";

export default traced("Articles sitemap", {
  async fetch() {
    const articles = await listArticles({ store }).catch(() => []);
    const urls = articles.map((a) =>
      `  <url><loc>${SITE}/articles/${a.slug}</loc><lastmod>${a.published_at.slice(0, 10)}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>`);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
    return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, s-maxage=300" } });
  },
});
