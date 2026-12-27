// /assessment.md, /consulting.md, /faq.md and /quiz.md (vercel.json rewrites them here): a Markdown copy of each offer
// page, built from the page's own HTML on every request so it always matches the live page.
import { PAGES, SITE, pageMarkdown } from "../lib/page-markdown.js";
import { traced } from "../lib/master-log.js";

export default traced("Page Markdown", {
  async fetch(request) {
    const page = new URL(request.url).searchParams.get("page") || "";
    if (!PAGES[page]) return new Response("The page could not be found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    try {
      return new Response(pageMarkdown(page), { headers: {
        "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, s-maxage=300, stale-while-revalidate=300",
        Link: `<${SITE}/${page}>; rel="canonical"`,
      } });
    } catch (err) {
      console.error(err);
      return new Response("Could not build this page", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  },
});
