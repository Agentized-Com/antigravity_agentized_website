// Server-side HTML for article pages, built on the site's own shell (consulting.html head, nav and footer).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Marked } from "marked";
import { SITE } from "./articles.js";
import { IFRAME_RE, iframesToLinks, videoFromIframe, videoFromLine, videoHtml } from "./video.js";
import { studyBody, studyLd, studyStyle } from "./render-study.js";
import { typedMarkdown } from "./article-types.js";
import { TYPE_LABEL, hasTypeLayout, ldType, typeBody, typeLd, typeStyle, typedFaq } from "./render-types.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u, imagesOnly = false) => {
  const s = String(u || "").trim();
  if (/^https:\/\//i.test(s)) return s;
  if (!imagesOnly && (/^http:\/\//i.test(s) || /^mailto:/i.test(s) || /^\/(?!\/)/.test(s) || s.startsWith("#"))) return s;
  return null;
};

// Raw HTML in an agent's markdown is shown as text, never run; links and images are limited to safe schemes.
// The one exception is video: a YouTube, Vimeo or Loom <iframe>, or a bare video link on its own line, becomes our own
// embed (see lib/video.js).
const md = new Marked({ gfm: true, breaks: false });
md.use({
  renderer: {
    html({ text }) {
      // Allowed video iframes become embeds; everything else in the HTML is escaped.
      let out = "", last = 0;
      for (const m of text.matchAll(IFRAME_RE)) {
        const v = videoFromIframe(m[0]);
        out += esc(text.slice(last, m.index)) + (v ? videoHtml(v) : esc(m[0]));
        last = m.index + m[0].length;
      }
      return out + esc(text.slice(last));
    },
    paragraph(token) {
      const v = videoFromLine(token.text);
      return v ? videoHtml(v) : false; // false = the normal paragraph
    },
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
    // Asset paths in the static pages are relative (style.css). These pages live under /articles/ and
    // /approve, so make them absolute or the browser asks for /articles/style.css and gets a 404.
    const page = readFileSync(join(process.cwd(), "consulting.html"), "utf8")
      .replace(/(href|src)="(?!\/|https?:|#|mailto:|data:)([^"]+)"/g, '$1="/$2"');
    shell = {
      head: page.slice(0, page.indexOf('    <script type="application/ld+json">')),
      nav: page.slice(page.indexOf("<body"), page.indexOf('<header class="page-hero')).replace(/^<body[^>]*>/, "<body>").replace(' class="active"', "")
        .replace('<li><a href="/articles">', '<li><a href="/articles" class="active">'),
      foot: page.slice(page.indexOf("    <footer")),
      title: page.slice(page.indexOf("<title>"), page.indexOf("</title>") + 8),
    };
  }
  return shell;
}

// Author headshots, by first name. Set AUTHOR_<FIRSTNAME>_PHOTO in Vercel (a site path or https URL) to add or change one;
// authors without a photo get a circle with their initials.
const AUTHOR_PHOTOS = { MARK: "/Mark%20Fidelman.jpeg", COLTON: "/Colton_fidelman.jpeg" };
export function authorPhoto(author, env = process.env) {
  const key = String(author?.first_name || "").toUpperCase().replace(/[^A-Z]/g, "");
  const url = env[`AUTHOR_${key}_PHOTO`] || AUTHOR_PHOTOS[key] || null;
  return url && (/^\/(?!\/)/.test(url) || /^https:\/\//.test(url)) ? url : null;
}
// Faces come from /media/authors/<firstname> (api/media.js): the picture on that author's dashboard profile,
// else the photo above, else a circle with their initials.
export function authorFace(author, size = "sm") {
  const key = String(author?.first_name || "").toLowerCase().replace(/[^a-z]/g, "");
  if (key) return `<img class="news-face news-face-${size}" src="/media/authors/${key}" alt="${esc(author.name)}" loading="lazy">`;
  const photo = authorPhoto(author);
  if (photo) return `<img class="news-face news-face-${size}" src="${esc(photo)}" alt="${esc(author.name)}" loading="lazy">`;
  const initials = String(author?.name || "").split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return `<span class="news-face news-face-${size}" aria-hidden="true">${esc(initials)}</span>`;
}

// The cover image shows above the article unless the article text already includes the same image
// (then it shows once, where the writer put it). Lists and link previews still use it as the cover.
const showCover = (a) => Boolean(a.cover_image_url) && !String(a.body_markdown || "").includes(a.cover_image_url);

const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

const STYLE = `    <style>
        .container-narrow { max-width: 960px; }
        .art-body { font-size: 1.08rem; }
        .art-body h2 { margin-top: var(--space-7); }
        .art-body h3 { margin-top: var(--space-5); }
        .art-body p, .art-body li { color: #000; line-height: 1.75; }
        .art-body ul, .art-body ol { padding-left: 22px; margin-bottom: var(--space-4); }
        .art-body ul { list-style: disc; } .art-body ol { list-style: decimal; }
        .art-body li { margin-bottom: 6px; }
        .art-body img { max-width: 100%; height: auto; border-radius: var(--radius-lg); margin: var(--space-5) 0; display: block; }
        .art-body blockquote { margin: var(--space-5) 0; padding: var(--space-3) var(--space-5); border-left: 4px solid var(--human-orange); background: rgba(23,32,42,0.03); }
        .art-body pre { background: #0b1d33; color: #e6eef7; padding: var(--space-4); border-radius: var(--radius-sm); overflow-x: auto; }
        .art-body code { font-family: "IBM Plex Mono", monospace; font-size: 0.92em; }
        .art-body table { width: 100%; border-collapse: collapse; margin: var(--space-4) 0; }
        .art-body th, .art-body td { text-align: left; vertical-align: top; padding: 8px 10px; border-bottom: 1px solid rgba(23,32,42,0.1); }
        @media (max-width: 760px) { .art-body table { display: block; overflow-x: auto; } .art-body th, .art-body td { min-width: 140px; } }
        .art-body a { text-decoration: underline; }
        .art-meta { color: #333; margin-top: var(--space-4); font-size: 0.98rem; }
        .art-hero, .art-white { background: #fff; color: #000; }
        .art-hero { padding-top: 64px; padding-bottom: 0; }
        .art-hero .art-meta { color: #333; }
        .art-hero .lead, .art-hero .art-meta, .art-body p, .art-body li, .art-body td, .art-body th, .art-body blockquote { font-family: "Times New Roman", Times, serif; }
        .art-hero + .art-white, .art-hero + .art-white + .art-white { padding-top: 40px; }
        .site-nav.solid + .art-hero { margin-top: 72px; }
        .art-hero h1, .art-hero .lead, .art-white h2, .art-white h3, .art-white h4, .art-body p, .art-body li, .art-body td, .art-body th, .art-body blockquote { color: #000; }
        .art-cover { width: 100%; max-height: 520px; object-fit: cover; border-radius: var(--radius-lg); display: block; }
        .art-video { position: relative; aspect-ratio: 16 / 9; margin: var(--space-5) 0; }
        .art-video-tall { aspect-ratio: 9 / 16; max-width: 360px; }
        .art-video iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; border-radius: var(--radius-lg); background: #000; }
        .art-tags { display: flex; gap: 8px; flex-wrap: wrap; margin-top: var(--space-6); }
        .art-tags span { font-size: 0.8rem; padding: 4px 10px; border-radius: 99px; background: rgba(23,32,42,0.06); color: var(--slate); }
    </style>
`;

const CTA = `
    <section class="section bg-ink text-center" data-reveal>
        <div class="container-narrow">
            <h2>Where would AI pay off in your company?</h2>
            <div class="cta-row" style="justify-content: center;">
                <a href="/quiz" class="btn btn-primary">Take the free 2-minute quiz</a>
                <a href="/articles" class="btn btn-secondary">More articles</a>
            </div>
        </div>
    </section>

`;

export function articlePage(a) {
  const s = getShell();
  const url = `${SITE}/articles/${a.slug}`;
  const sponsored = a.article_type === "sponsored";
  const title = `${sponsored ? "Sponsored: " : ""}${esc(a.title)} | Agentized`;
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
  // Structured data AI answer engines read: the article, its FAQ (if it has one) and where it sits on the site.
  const words = String(a.body_markdown).split(/\s+/).filter(Boolean).length;
  const study = a.article_type === "study" && a.type_fields;
  const graph = [
    {
      "@type": a.type_fields ? ldType(a.article_type) : "Article", "@id": `${url}#article`, headline: a.title, description: a.summary || undefined,
      url, mainEntityOfPage: url, datePublished: a.published_at, dateModified: a.updated_at || a.published_at,
      image: a.cover_image_url || `${SITE}/og-image.png`, wordCount: words, inLanguage: "en-US",
      author: { "@type": "Person", name: a.author.name, url: `${SITE}/about` },
      publisher: { "@id": `${SITE}/#organization` }, isPartOf: { "@id": `${SITE}/#website` },
      keywords: a.tags.length ? a.tags.join(", ") : undefined,
    },
    {
      "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Articles", item: `${SITE}/articles` },
        { "@type": "ListItem", position: 3, name: a.title, item: url },
      ],
    },
  ];
  if (study) graph.push(studyLd(a, url));
  else if (a.type_fields) graph.push(...typeLd(a, url));
  const faq = study ? [] : hasTypeLayout(a) && !["blog", "sponsored"].includes(a.article_type) ? typedFaq(a) : extractFaq(a.body_markdown);
  if (faq.length) {
    graph.push({ "@type": "FAQPage", mainEntity: faq.map(({ q, answer }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: answer } })) });
  }
  const ld = { "@context": "https://schema.org", "@graph": graph };
  head += `    <link rel="alternate" type="text/markdown" href="${url}.md" title="${esc(a.title)} (Markdown)">\n` +
    `    <link rel="alternate" type="application/rss+xml" href="${SITE}/articles/feed.xml" title="Agentized Articles">\n` +
    `    <meta property="article:published_time" content="${esc(a.published_at)}">\n` +
    (a.updated_at ? `    <meta property="article:modified_time" content="${esc(a.updated_at)}">\n` : "") +
    `    <meta property="article:author" content="${esc(a.author.name)}">\n` +
    `    <script type="application/ld+json">\n${JSON.stringify(ld, null, 2).replace(/</g, "\\u003c")}\n    </script>\n` + (study ? studyStyle(a, a.published_at) : hasTypeLayout(a) ? typeStyle() : STYLE) + "</head>\n";
  if (study) return head + s.nav.replace('class="site-nav"', 'class="site-nav solid"') + studyBody(a, { authorName: a.author.name, when: a.published_at }) + CTA + s.foot;
  if (hasTypeLayout(a)) return head + s.nav.replace('class="site-nav"', 'class="site-nav solid"') + typeBody(a, { authorName: a.author.name }) + CTA + s.foot;
  const cover = showCover(a)
    ? `    <section class="section-tight art-white" style="padding-bottom: 0;"><div class="container-narrow"><img class="art-cover" src="${esc(a.cover_image_url)}" alt=""></div></section>\n`
    : "";
  const tags = a.tags.length ? `<div class="art-tags">${a.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : "";
  const body = `    <header class="page-hero art-hero">
        <div class="container-narrow">
            <h1 style="font-size: clamp(2.1rem, 3.8vw, 3.2rem);">${esc(a.title)}</h1>
            ${a.summary ? `<p class="lead">${esc(a.summary)}</p>` : ""}
            <p class="art-meta">By ${esc(a.author.name)} · ${fmtDate(a.published_at)}${a.updated_at && fmtDate(a.updated_at) !== fmtDate(a.published_at) ? ` · Updated ${fmtDate(a.updated_at)}` : ""}</p>
        </div>
    </header>
${cover}
    <section class="section art-white">
        <div class="container-narrow art-body">
${renderMarkdown(a.body_markdown)}
            ${tags}
        </div>
    </section>

${CTA}`;
  return head + s.nav.replace('class="site-nav"', 'class="site-nav solid"') + body + s.foot;
}

export function notFoundPage() {
  const s = getShell();
  const head = s.head.replace(s.title, "<title>Article not found | Agentized</title>") + '    <meta name="robots" content="noindex">\n</head>\n';
  return head + s.nav + `    <header class="page-hero bg-ink"><div class="container-narrow">
            <h1>That article isn't here.</h1><p class="lead">It may have moved. <a href="/articles" style="color: inherit; text-decoration: underline;">See all articles</a>.</p></div></header>
` + s.foot;
}

// ---------- approval pages (never indexed) ----------

function plainHead(title) {
  const s = getShell();
  return s.head.replace(s.title, `<title>${esc(title)} | Agentized</title>`) + '    <meta name="robots" content="noindex, nofollow">\n' + STYLE + `    <style>
        .approve-bar { position: sticky; top: 76px; z-index: 40; background: #fff7f0; border-bottom: 1px solid #f3d2bb; }
        .approve-bar .container-narrow { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-top: 14px; padding-bottom: 14px; flex-wrap: wrap; }
        .approve-bar p { margin: 0; color: var(--graphite); }
        .approve-bar form { display: inline; margin: 0; }
        .approve-actions { display: flex; gap: 10px; flex-wrap: wrap; }
        .approve-actions .btn-decline { background: transparent; color: var(--agentized-ink, #16222e); border: 1px solid rgba(23,32,42,0.25); }
        .approve-note { flex-basis: 100%; font-size: 0.85rem; }
        .approve-actions .btn-decline:hover { border-color: rgba(23,32,42,0.6); }
    </style>
</head>
`;
}

function actionForm(params, action, label, cls) {
  return `<form method="post" action="/approve"><input type="hidden" name="a" value="${esc(params.a)}"><input type="hidden" name="d" value="${esc(params.d)}">` +
    `<input type="hidden" name="t" value="${esc(params.t)}"><input type="hidden" name="action" value="${action}">` +
    `<button type="submit" class="btn ${cls}">${label}</button></form>`;
}

export function approvalPage(rec, params, authorName) {
  const a = rec.article;
  const s = getShell();
  const del = rec.kind === "delete", upd = rec.kind === "edit";
  const NAMES = { title: "title", summary: "summary", body_markdown: "text", cover_image_url: "cover image", tags: "tags" };
  const question = del
    ? `<strong>Delete this article?</strong> It will be removed from agentized.com for everyone.`
    : upd
      ? `<strong>Preview of the changes — not live yet.</strong> Update this article? Changed: ${esc((rec.changed || []).map((k) => NAMES[k] || k).join(", "))}.`
      : `<strong>Preview — not published yet.</strong> Publish this article on agentized.com under ${esc(authorName)}?`;
  const [yes, no, noLabel] = del ? ["Delete", "keep", "Keep it"] : upd ? ["Update", "decline", "Don't update"] : ["Publish", "decline", "Don't publish"];
  const buttons = actionForm(params, del ? "delete" : "publish", yes, "btn-primary") +
    (rec.agent_hash ? actionForm(params, "publish_trust", `${yes}, and don't ask next time`, "btn-decline") : "") +
    actionForm(params, no, noLabel, "btn-decline");
  const trustNote = rec.agent_hash
    ? `<p class="approve-note">"Don't ask next time" lets the agent that sent this publish, change and delete your articles without an email first (5 posts, 10 edits and 5 deletes a day). Only pick it if you know this came from your own agent. Each time, you still get an email with a link to turn this off.</p>` : "";
  const bar = (top) => `    <div class="approve-bar"${top ? "" : ' style="position: static; border-top: 1px solid #f3d2bb; border-bottom: 0;"'}><div class="container-narrow">
        <p>${question}</p>
        <div class="approve-actions">${buttons}</div>
        ${top ? trustNote : ""}
    </div></div>
`;
  const cover = showCover(a)
    ? `    <section class="section-tight art-white" style="padding-bottom: 0;"><div class="container-narrow"><img class="art-cover" src="${esc(a.cover_image_url)}" alt=""></div></section>\n` : "";
  const tags = a.tags.length ? `<div class="art-tags">${a.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : "";
  if (a.article_type === "study" && a.type_fields && !del) {
    const now = new Date().toISOString();
    return plainHead(`${upd ? "Approve changes" : "Approve"}: ${a.title}`).replace("</head>", studyStyle(a, now) + "</head>") + s.nav.replace('class="site-nav"', 'class="site-nav solid"') + bar(true)
      + studyBody(a, { authorName, when: now, preview: true }) + bar(false) + s.foot;
  }
  if (hasTypeLayout(a) && !del) {
    const now = new Date().toISOString(), pa = { ...a, published_at: a.published_at || now, author: a.author || { name: authorName, first_name: String(authorName).split(" ")[0] } };
    return plainHead(`${upd ? "Approve changes" : "Approve"}: ${a.title}`).replace("</head>", typeStyle() + "</head>") + s.nav.replace('class="site-nav"', 'class="site-nav solid"') + bar(true)
      + typeBody(pa, { authorName, preview: true }) + bar(false) + s.foot;
  }
  return plainHead(`${del ? "Delete" : upd ? "Approve changes" : "Approve"}: ${a.title}`) + s.nav.replace('class="site-nav"', 'class="site-nav solid"') + bar(true) + `    <header class="page-hero art-hero">
        <div class="container-narrow">
            <h1 style="font-size: clamp(2.1rem, 3.8vw, 3.2rem);">${esc(a.title)}</h1>
            ${a.summary ? `<p class="lead">${esc(a.summary)}</p>` : ""}
            <p class="art-meta">By ${esc(authorName)}</p>
        </div>
    </header>
${cover}    <section class="section art-white">
        <div class="container-narrow art-body">
${renderMarkdown(a.body_markdown)}
            ${tags}
        </div>
    </section>
` + bar(false) + s.foot;
}

// Linked from every auto-post email: one button to make the agent ask first again.
export function revokePage(params, authorName) {
  const s = getShell();
  const hidden = ["a", "g", "t"].map((k) => `<input type="hidden" name="${k}" value="${esc(params[k])}">`).join("");
  return plainHead("Stop auto-publishing") + s.nav + `    <header class="page-hero bg-ink">
        <div class="container-narrow">
            <h1 style="font-size: clamp(2rem, 3.6vw, 3rem);">Stop auto-publishing?</h1>
            <p class="lead">This agent will need ${esc(authorName)}'s approval by email again before anything it writes goes live. Articles already published stay up.</p>
            <div class="cta-row"><form method="post" action="/approve">${hidden}<input type="hidden" name="action" value="revoke"><button type="submit" class="btn btn-primary">Stop auto-publishing</button></form></div>
        </div>
    </header>
` + s.foot;
}

export function messagePage(title, text, link) {
  const s = getShell();
  return plainHead(title) + s.nav + `    <header class="page-hero bg-ink">
        <div class="container-narrow">
            <h1 style="font-size: clamp(2rem, 3.6vw, 3rem);">${esc(title)}</h1>
            <p class="lead">${esc(text)}</p>
            ${link ? `<div class="cta-row"><a href="${esc(link.href)}" class="btn btn-primary">${esc(link.label)}</a></div>` : ""}
        </div>
    </header>
` + s.foot;
}

// ---------- machine-readable versions for AI agents and feed readers ----------

const plain = (md) => String(md || "")
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/[*_`>]/g, "")
  .replace(/\s+/g, " ")
  .trim();

// FAQ pairs from a "## FAQ" section written as "### Question?" followed by the answer.
export function extractFaq(md) {
  const m = /^##\s+(?:FAQ|Frequently asked questions)\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(String(md || ""));
  if (!m) return [];
  return [...m[1].matchAll(/^###\s+(.+?)\s*$([\s\S]*?)(?=^###\s|(?![\s\S]))/gm)]
    .map(([, q, ans]) => ({ q: plain(q), answer: plain(ans) }))
    .filter((x) => x.q && x.answer);
}

// The article as Markdown, with a header that says what it is and where it lives.
export function articleMarkdown(a) {
  const url = `${SITE}/articles/${a.slug}`;
  return [
    `# ${a.title}`, "",
    a.summary ? `${a.summary}\n` : null,
    `By ${a.author.name} · Published ${a.published_at.slice(0, 10)} · ${url}`, "",
    showCover(a) ? `![](${a.cover_image_url})\n` : null,
    iframesToLinks(a.article_type ? typedMarkdown(a, a.published_at) : a.body_markdown).trim(), "",
    "---",
    `Published by Agentized (${SITE}). Canonical page: ${url}`, "",
  ].filter((l) => l !== null).join("\n");
}

export function rssFeed(articles) {
  const items = articles.map((a) => {
    const url = `${SITE}/articles/${a.slug}`;
    return `    <item>
      <title>${a.article_type === "sponsored" ? "Sponsored: " : ""}${esc(a.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(a.published_at).toUTCString()}</pubDate>
      <dc:creator>${esc(a.author.name)}</dc:creator>
      <description>${esc(a.summary || a.title)}</description>
${a.tags.map((t) => `      <category>${esc(t)}</category>`).join("\n")}
    </item>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Agentized Articles</title>
    <link>${SITE}/articles</link>
    <atom:link href="${SITE}/articles/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Articles by the Agentized team on putting AI agents to work.</description>
    <language>en-us</language>
${articles[0] ? `    <lastBuildDate>${new Date(articles[0].published_at).toUTCString()}</lastBuildDate>\n` : ""}${items}
  </channel>
</rss>
`;
}

// The /articles hub with the article list in the HTML itself, so crawlers that don't run JavaScript see every link.
export function articlesHub(articles, now = Date.now(), pageNo = 1, type = "") {
  let page = readFileSync(join(process.cwd(), "articles.html"), "utf8")
    .replace(/(href|src)="(?!\/|https?:|#|mailto:|data:)([^"]+)"/g, '$1="/$2"');
  const date = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const today = new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
  page = page.replace('<span class="news-date"></span>', `<span class="news-date">${esc(today)}</span>`);
  if (!articles.length) return page;

  // Type filter: the types that have articles, as links (?type=news). Unknown types show everything.
  const counts = {};
  for (const a of articles) if (a.article_type) counts[a.article_type] = (counts[a.article_type] || 0) + 1;
  type = TYPE_LABEL[type] && counts[type] ? type : "";
  const q = (p) => { const u = new URLSearchParams(); if (type) u.set("type", type); if (p > 1) u.set("page", p); const x = u.toString(); return `/articles${x ? `?${x}` : ""}`; };
  const filter = Object.keys(counts).length ? `<nav class="news-filter" aria-label="Filter by type"><a href="/articles"${type ? "" : ' aria-current="page"'}>All</a>` +
    Object.keys(TYPE_LABEL).filter((t) => counts[t]).map((t) => `<a href="/articles?type=${t}"${t === type ? ' aria-current="page"' : ""}>${TYPE_LABEL[t]}</a>`).join("") + `</nav>` : "";
  if (type) articles = articles.filter((a) => a.article_type === type);
  // The type label above each title. An opinion blog post says Opinion; a sponsored one always says Sponsored.
  const kicker = (a) => (!a.article_type ? "" : `<span class="news-kicker">${a.article_type === "blog" && a.opinion ? "Opinion" : TYPE_LABEL[a.article_type] || ""}</span>`);
  const time = (a) => `<time datetime="${esc(a.published_at)}">${date(a.published_at)}</time>`;
  const href = (a) => `/articles/${esc(a.slug)}`;
  const card = (a) => `<article class="news-card">${a.cover_image_url ? `<a class="news-link" href="${href(a)}" tabindex="-1" aria-hidden="true"><img class="news-thumb" src="${esc(a.cover_image_url)}" alt="" loading="lazy"></a>` : ""}` +
    `${kicker(a)}<a class="news-link article-card" href="${href(a)}"><h3>${esc(a.title)}</h3></a>` +
    `<p class="news-byline">${authorFace(a.author, "sm")}<span>${esc(a.author.name)} · ${time(a)}</span></p></article>`;

  // Page 1: a lead story, two stories under it when the lead has no picture (so its column isn't empty), three or four in the
  // right column, then a grid of up to 12. Older articles go on /articles?page=2, 3, ... (24 a page), so no part of the page grows forever.
  const lead0 = articles[0], noImg = !lead0.cover_image_url;
  const FIRST = 1 + 2 + (noImg ? 3 : 4) + 12, PER = 24;
  const pages = 1 + Math.max(0, Math.ceil((articles.length - FIRST) / PER));
  pageNo = Math.min(Math.max(1, Math.floor(Number(pageNo)) || 1), pages);
  const pager = pages > 1 ? `<nav class="news-pager" aria-label="Article pages">` +
    (pageNo > 1 ? `<a href="${q(pageNo - 1)}">← Newer articles</a>` : "<span></span>") +
    `<span>Page ${pageNo} of ${pages}</span>` +
    (pageNo < pages ? `<a href="${q(pageNo + 1)}">Older articles →</a>` : "<span></span>") + `</nav>` : "";

  let list, front;
  if (pageNo === 1) {
    list = articles.slice(0, FIRST);
    const [lead, ...rest] = list;
    const under = rest.slice(0, 2), sideN = noImg ? 3 : 4;
    const side = rest.slice(under.length, under.length + sideN), more = rest.slice(under.length + sideN);
    // With a lead picture, the stories under the lead are headline-only, stacked, so the narrow left column stays compact.
    const underHtml = !under.length ? "" : noImg
      ? `<div class="news-under">` + under.map((a) => `<article class="news-under-item">${kicker(a)}` +
        `<a class="news-link article-card" href="${href(a)}"><h3>${esc(a.title)}</h3></a>` +
        (a.summary ? `<p class="news-dek">${esc(a.summary)}</p>` : "") +
        `<p class="news-byline">${authorFace(a.author, "sm")}<span>${esc(a.author.name)} · ${time(a)}</span></p></article>`).join("") + `</div>`
      : `<div class="news-under news-under-stack">` + under.map((a) => `<article class="news-under-item">` +
        `<a class="news-link article-card" href="${href(a)}"><h3>${esc(a.title)}</h3></a></article>`).join("") + `</div>`;
    const leadText = `<div class="news-lead-text${lead.cover_image_url || side.length ? " news-rule" : ""}">${kicker(lead)}` +
      `<a class="news-link article-card" href="${href(lead)}"><h2>${esc(lead.title)}</h2></a>` +
      (lead.summary ? `<p class="news-dek">${esc(lead.summary)}</p>` : "") +
      `<p class="news-byline">${authorFace(lead.author, "sm")}<span>By ${esc(lead.author.name)} · ${time(lead)}</span></p>${underHtml}</div>`;
    const leadMedia = lead.cover_image_url
      ? `<div class="news-lead-media news-rule"><a class="news-link" href="${href(lead)}" tabindex="-1" aria-hidden="true"><img src="${esc(lead.cover_image_url)}" alt="" loading="eager"></a></div>` : "";
    const sideHtml = side.length
      ? `<aside class="news-side"><span class="news-side-label">More articles</span>` + side.map((a) =>
        `<article class="news-side-item"><div><span class="news-author">${esc(a.author.name)}</span>` +
        `<a class="news-link article-card" href="${href(a)}"><h3>${esc(a.title)}</h3></a>${time(a)}</div>${authorFace(a.author, "lg")}</article>`).join("") + `</aside>`
      : "";
    const moreHtml = more.length ? `<div class="news-more">` + more.map(card).join("") + `</div>` : "";
    // With no right column, the lead takes the full width.
    const cls = `news-top${lead.cover_image_url ? "" : " no-image"}`;
    front = `\n            ${filter}<div class="${cls}">${leadText}${leadMedia}${sideHtml}</div>\n            ${moreHtml}${pager}\n        `;
  } else {
    list = articles.slice(FIRST + (pageNo - 2) * PER, FIRST + (pageNo - 1) * PER);
    front = `\n            ${filter}<div class="news-more news-more-only">${list.map(card).join("")}</div>${pager}\n        `;
  }

  const ld = {
    "@context": "https://schema.org", "@type": "CollectionPage", name: "Agentized Articles", url: `${SITE}${q(pageNo)}`,
    mainEntity: { "@type": "ItemList", itemListElement: list.map((a, i) => ({
      "@type": "ListItem", position: i + 1, url: `${SITE}/articles/${a.slug}`, name: a.title })) },
  };
  return page
    .replace('<section class="news-front" id="latest" hidden>', '<section class="news-front" id="latest">')
    .replace('<div class="container" id="articles-grid"></div>', `<div class="container" id="articles-grid">${front}</div>`)
    .replace("</head>", `    <link rel="alternate" type="application/rss+xml" href="${SITE}/articles/feed.xml" title="Agentized Articles">\n` +
      `    <script type="application/ld+json">\n${JSON.stringify(ld, null, 2).replace(/</g, "\\u003c")}\n    </script>\n</head>`);
}
