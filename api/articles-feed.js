// /articles/feed.xml: RSS feed of published articles.
import { listArticles } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { rssFeed } from "../lib/render.js";

export default {
  async fetch() {
    const articles = await listArticles({ store }).catch(() => []);
    return new Response(rssFeed(articles), {
      headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, s-maxage=15, stale-while-revalidate=15" },
    });
  },
};
