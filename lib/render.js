// Server-side HTML for article pages, built on the site's own shell (consulting.html head, nav and footer).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Marked } from "marked";
import { SITE } from "./articles.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u, imagesOnly = false) => {
  const s = String(u || "").trim();
  if (/^https:\/\//i.test(s)) return s;
  if (!imagesOnly && (/^http:\/\//i.test(s) || /^mailto:/i.test(s) || /^\/(?!\/)/.test(s) || s.startsWith("#"))) return s;
  return null;
};

// Raw HTML in an agent's markdown is shown as text, never run; links and images are limited to safe schemes.
const md = new Marked({ gfm: true, breaks: false });
md.use({
  renderer: {
    html({ text }) { return esc(text); },
    link({ href, title, tokens }) {
      const url = safeUrl(href);
      const inner = this.parser.parseInline(tokens);
      if (!url) return inner;
      const ext = /^https?:\/\//i.test(url) && !url.startsWith(SITE);
      return `<a href="${esc(url)}"${title ? ` title="${esc(title)}"` : ""}${ext ? ' rel="noopener" target="_blank"' : ""}>${inner}</a>`;
    },
    image({ href, title, text }) {
      const url = safeUrl(href, true);
      if (!url) return esc(text);
      return `<img src="${esc(url)}" alt="${esc(text)}" loading="lazy"${title ? ` title="${esc(title)}"` : ""}>`;
    },
  },
});
export const renderMarkdown = (s) => md.parse(String(s || ""));

let shell;
function getShell() {
  if (!shell) {
    const page = readFileSync(join(process.cwd(), "consulting.html"), "utf8");
    shell = {
      head: page.slice(0, page.indexOf('    <script type="application/ld+json">')),
      nav: page.slice(page.indexOf("<body>"), page.indexOf('<header class="page-hero')).replace(' class="active"', "")
        .replace('<li><a href="/articles">', '<li><a href="/articles" class="active">'),
      foot: page.slice(page.indexOf("    <footer>")),
      title: page.slice(page.indexOf("<title>"), page.indexOf("</title>") + 8),
    };
  }
  return shell;
}

const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

const STYLE = `    <style>
        .art-body { font-size: 1.08rem; }
        .art-body h2 { margin-top: var(--space-7); }
        .art-body h3 { margin-top: var(--space-5); }
        .art-body p, .art-body li { color: var(--graphite); line-height: 1.75; }
        .art-body ul, .art-body ol { padding-left: 22px; margin-bottom: var(--space-4); }
        .art-body ul { list-style: disc; } .art-body ol { list-style: decimal; }
        .art-body li { margin-bottom: 6px; }
        .art-body img { max-width: 100%; height: auto; border-radius: var(--radius-lg); margin: var(--space-5) 0; display: block; }
        .art-body blockquote { margin: var(--space-5) 0; padding: var(--space-3) var(--space-5); border-left: 4px solid var(--human-orange); background: rgba(23,32,42,0.03); }
        .art-body pre { background: #0b1d33; color: #e6eef7; padding: var(--space-4); border-radius: var(--radius-sm); overflow-x: auto; }
        .art-body code { font-family: "IBM Plex Mono", monospace; font-size: 0.92em; }
        .art-body table { width: 100%; border-collapse: collapse; margin: var(--space-4) 0; }
        .art-body th, .art-body td { text-align: left; padding: 8px 10px; border-bottom: 1px solid rgba(23,32,42,0.1); }
        .art-body a { text-decoration: underline; }
        .art-meta { color: rgba(247,245,240,0.7); margin-top: var(--space-4); font-size: 0.98rem; }
        .art-cover { width: 100%; max-height: 520px; object-fit: cover; border-radius: var(--radius-lg); display: block; }
        .art-tags { display: flex; gap: 8px; flex-wrap: wrap; margin-top: var(--space-6); }
        .art-tags span { font-size: 0.8rem; padding: 4px 10px; border-radius: 99px; background: rgba(23,32,42,0.06); color: var(--slate); }
    </style>
`;

export function articlePage(a) {
  const s = getShell();
  const url = `${SITE}/articles/${a.slug}`;
  const title = `${esc(a.title)} | Agentized`;
  const desc = esc(a.summary || a.title);
  const image = a.cover_image_url ? esc(a.cover_image_url) : `${SITE}/og-image.png`;
  let head = s.head.replace(s.title, `<title>${title}</title>`)
    .replace(/(<meta name="description"\s+content=")[^"]*/, `$1${desc}`)
    .replace(/(property="og:description" content=")[^"]*/, `$1${desc}`)
    .replace(/(name="twitter:description" content=")[^"]*/, `$1${desc}`)
    .replace(/(property="og:title" content=")[^"]*/, `$1${title}`)
    .replace(/(name="twitter:title" content=")[^"]*/, `$1${title}`)
    .replace(/(property="og:image" content=")[^"]*/, `$1${image}`)
    .replace(/(name="twitter:image" content=")[^"]*/, `$1${image}`)
    .replaceAll(`${SITE}/consulting`, url)
    .replace('og:type" content="website"', 'og:type" content="article"');
  const ld = {
    "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.summary || undefined,
    url, datePublished: a.published_at, dateModified: a.published_at,
    image: a.cover_image_url || undefined,
    author: { "@type": "Person", name: a.author.name },
    publisher: { "@id": `${SITE}/#organization` }, keywords: a.tags.length ? a.tags.join(", ") : undefined,
  };
  head += `    <script type="application/ld+json">\n${JSON.stringify(ld, null, 2).replace(/</g, "\\u003c")}\n    </script>\n` + STYLE + "</head>\n";
  const cover = a.cover_image_url
    ? `    <section class="section-tight bg-white" style="padding-bottom: 0;"><div class="container-narrow"><img class="art-cover" src="${esc(a.cover_image_url)}" alt=""></div></section>\n`
    : "";
  const tags = a.tags.length ? `<div class="art-tags">${a.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : "";
  const body = `    <header class="page-hero bg-ink">
        <div class="container-narrow">
            <span class="eyebrow"><a href="/articles" style="color: inherit;">Articles</a></span>
            <h1 style="font-size: clamp(2.1rem, 3.8vw, 3.2rem);">${esc(a.title)}</h1>
            ${a.summary ? `<p class="lead">${esc(a.summary)}</p>` : ""}
            <p class="art-meta">By ${esc(a.author.name)} · ${fmtDate(a.published_at)}</p>
        </div>
    </header>
${cover}
    <section class="section bg-white">
        <div class="container-narrow art-body">
${renderMarkdown(a.body_markdown)}
            ${tags}
        </div>
    </section>

    <section class="section bg-ink text-center" data-reveal>
        <div class="container-narrow">
            <h2>Where would AI pay off in your company?</h2>
            <div class="cta-row" style="justify-content: center;">
                <a href="/scorecard" class="btn btn-primary">Take the free 7-point scorecard</a>
                <a href="/articles" class="btn btn-secondary">More articles</a>
            </div>
        </div>
    </section>

`;
  return head + s.nav + body + s.foot;
}

export function notFoundPage() {
  const s = getShell();
  const head = s.head.replace(s.title, "<title>Article not found | Agentized</title>") + '    <meta name="robots" content="noindex">\n</head>\n';
  return head + s.nav + `    <header class="page-hero bg-ink"><div class="container-narrow"><span class="eyebrow">Articles</span>
            <h1>That article isn't here.</h1><p class="lead">It may have moved. <a href="/articles" style="color: inherit; text-decoration: underline;">See all articles</a>.</p></div></header>
` + s.foot;
}
