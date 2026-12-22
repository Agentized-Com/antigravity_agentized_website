// /llms.txt: the site guide for AI agents (llms-base.txt) plus every published article, with its
// summary and a link to its Markdown version. Edit llms-base.txt for the static part.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SITE, listArticles } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { traced } from "../lib/master-log.js";

export default traced("llms.txt", {
  async fetch() {
    const base = readFileSync(join(process.cwd(), "llms-base.txt"), "utf8").trimEnd();
    const articles = await listArticles({ store }).catch(() => []);
    const section = articles.length
      ? "\n\n## Articles\n\n" + articles.map((a) =>
        `- [${a.title}](${SITE}/articles/${a.slug}.md): ${a.summary || a.title} By ${a.author.name}, ${a.published_at.slice(0, 10)}.`).join("\n")
      : "";
    return new Response(`${base}${section}\n`, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=15, stale-while-revalidate=15" },
    });
  },
});
