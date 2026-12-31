// Page layouts for news, ranking, guide, blog and sponsored articles (the study layout is in lib/render-study.js).
// Same header, footer, fonts and colours as the rest of the site; each type gets the parts its readers expect:
//   news: a newspaper story (dateline, large lead image, what we know / what isn't confirmed, sources split, updates log)
//   ranking: a buyer's guide (short answer and comparison table first, one card per entry, disclosure)
//   guide: an instruction page with a sticky list of steps
//   blog: simple and personal (author photo at the top, narrow column)
//   sponsored: a blog post with a "Sponsored" bar at the top
import { authorFace, esc, renderMarkdown } from "./render.js";

const day = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const dateTime = (iso) => new Date(iso).toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const md = (t) => renderMarkdown(t || "");
const link = (x, rel = "noopener") => `<a href="${esc(x.url)}" rel="${rel}">${esc(x.title)}</a>`;
export const TYPE_LABEL = { blog: "Blog", study: "Study", news: "News", ranking: "Ranking", guide: "Guide", sponsored: "Sponsored" };

export function typeStyle() {
  return `    <style>
        .ty { --ty-ink: #0E2A1D; --ty-green: #17402C; --ty-mint: #7BD3A6; --ty-mint-soft: #DDEEE2; --ty-paper: #F8F7F1; --ty-text: #152219; --ty-soft: #3E4A42; --ty-faint: #6B7A70; --ty-line: rgba(21,34,25,.14); --ty-orange: #EE5F27;
              background: #fff; color: var(--ty-text); padding-bottom: 72px; }
        .site-nav.solid + .ty, .site-nav.solid + .ty-bar { margin-top: 72px; }
        .ty-wrap { max-width: 760px; margin: 0 auto; padding: 0 24px; }
        .ty-wide { max-width: 1080px; margin: 0 auto; padding: 0 24px; }
        .ty-top { padding: 52px 0 8px; }
        .ty-kicker { font-family: var(--font-body); font-size: .74rem; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: var(--ty-green); }
        .ty-kicker.op { color: var(--ty-orange); }
        .ty h1 { font-family: var(--font-display); font-weight: 600; font-size: clamp(2.1rem, 4.6vw, 3.3rem); line-height: 1.07; letter-spacing: -.02em; color: var(--ty-ink); margin: 14px 0 14px; }
        .ty-dek { font-family: var(--font-editorial); font-size: clamp(1.15rem, 2.2vw, 1.4rem); line-height: 1.45; color: var(--ty-soft); margin: 0 0 16px; }
        .ty-meta { font-family: var(--font-body); font-size: .92rem; color: var(--ty-soft); display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
        .ty-meta b { color: var(--ty-ink); }
        .ty h2 { font-family: var(--font-display); font-weight: 600; font-size: clamp(1.6rem, 3.2vw, 2.2rem); line-height: 1.15; color: var(--ty-ink); margin: 52px 0 16px; }
        .ty h3 { font-family: var(--font-body); font-weight: 700; font-size: 1.15rem; color: var(--ty-ink); margin: 26px 0 10px; }
        .ty-text p, .ty-text li { font-family: var(--font-editorial); font-size: 1.12rem; line-height: 1.7; color: var(--ty-text); }
        .ty-text p { margin: 0 0 16px; }
        .ty-text ul, .ty-text ol { padding-left: 22px; margin: 0 0 16px; } .ty-text ul { list-style: disc; } .ty-text ol { list-style: decimal; }
        .ty-text li { margin-bottom: 6px; }
        .ty-text a, .ty-src a, .ty-card a { color: var(--ty-green); text-decoration: underline; text-underline-offset: 3px; }
        .ty-text img { max-width: 100%; height: auto; border-radius: 6px; margin: 20px 0; display: block; }
        .ty-text blockquote, .ty-quote { margin: 22px 0; padding: 2px 0 2px 22px; border-left: 3px solid var(--ty-green); font-family: var(--font-editorial); font-size: 1.3rem; line-height: 1.45; color: var(--ty-ink); }
        .ty-quote cite { display: block; font-family: var(--font-body); font-style: normal; font-size: .88rem; color: var(--ty-soft); margin-top: 6px; }
        .ty-text table { width: 100%; border-collapse: collapse; margin: 16px 0; font-family: var(--font-body); font-size: .95rem; }
        .ty-text th, .ty-text td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--ty-line); vertical-align: top; }
        .ty-fig { margin: 26px 0; }
        .ty-fig img { width: 100%; height: auto; display: block; border-radius: 6px; }
        .ty-fig figcaption { font-family: var(--font-body); font-size: .88rem; line-height: 1.5; color: var(--ty-soft); margin-top: 10px; }
        .ty-credit { display: block; margin-top: 3px; font-size: .78rem; color: var(--ty-faint); }
        .ty-credit a { color: inherit; text-decoration: underline; }
        .ty-box { background: var(--ty-paper); border-radius: 6px; padding: 20px 22px; margin: 22px 0; font-family: var(--font-body); font-size: .98rem; line-height: 1.55; }
        .ty-box p { margin: 0 0 8px; } .ty-box p:last-child { margin: 0; }
        .ty-box ul { list-style: disc; padding-left: 20px; margin: 0; } .ty-box li { margin-bottom: 6px; }
        .ty-src { font-family: var(--font-body); font-size: .92rem; line-height: 1.6; padding-left: 20px; list-style: disc; }
        .ty-note { font-family: var(--font-body); font-size: .85rem; color: var(--ty-faint); }
        .ty-skip { background: #FFF4EC; border: 1px solid #F3D2BB; border-radius: 6px; padding: 14px 18px; font-family: var(--font-body); font-size: .9rem; margin: 22px 0; }
        /* News */
        .ty-news .ty-lead-fig img { max-height: 620px; object-fit: cover; }
        .ty-first p { font-size: 1.22rem; }
        .ty-log { list-style: none; padding: 0; font-family: var(--font-body); font-size: .92rem; }
        .ty-log li { padding: 8px 0; border-bottom: 1px solid var(--ty-line); } .ty-log time { font-weight: 700; color: var(--ty-ink); margin-right: 8px; }
        .ty-two { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
        /* Ranking */
        .ty-short ol { list-style: none; padding: 0; margin: 0; } .ty-short li { padding: 6px 0; border-bottom: 1px solid var(--ty-line); } .ty-short li:last-child { border: 0; }
        .ty-tw { overflow-x: auto; border-top: 2px solid var(--ty-ink); margin: 16px 0; }
        .ty-table { width: 100%; border-collapse: collapse; font-family: var(--font-body); font-size: .95rem; }
        .ty-table th { text-align: left; font-weight: 600; color: var(--ty-soft); padding: 10px; border-bottom: 2px solid var(--ty-ink); white-space: nowrap; }
        .ty-table td { padding: 10px; border-bottom: 1px solid var(--ty-line); vertical-align: top; }
        .ty-table a { color: var(--ty-green); text-decoration: underline; }
        .ty-card { border: 1px solid var(--ty-line); border-radius: 8px; padding: 22px 24px; margin: 18px 0; }
        .ty-card h3 { margin-top: 0; font-family: var(--font-display); font-weight: 600; font-size: 1.5rem; }
        .ty-card h3 span { color: var(--ty-green); margin-right: 8px; }
        .ty-card dl { display: grid; grid-template-columns: max-content 1fr; gap: 8px 16px; margin: 12px 0 0; font-family: var(--font-body); font-size: .96rem; line-height: 1.5; }
        .ty-card dt { font-weight: 700; color: var(--ty-ink); } .ty-card dd { margin: 0; }
        .ty-tag { display: inline-block; font-family: var(--font-body); font-size: .7rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; background: var(--ty-orange); color: #fff; border-radius: 3px; padding: 3px 7px; vertical-align: middle; margin-right: 8px; }
        .ty-disc { border-left: 3px solid var(--ty-orange); }
        /* Guide */
        .ty-guide-grid { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 48px; align-items: start; }
        .ty-toc { position: sticky; top: 96px; font-family: var(--font-body); font-size: .9rem; padding-top: 52px; }
        .ty-toc b { display: block; font-size: .72rem; letter-spacing: .14em; text-transform: uppercase; color: var(--ty-soft); margin-bottom: 10px; }
        .ty-toc ol { list-style: none; padding: 0; margin: 0; counter-reset: s; }
        .ty-toc li { counter-increment: s; margin-bottom: 8px; padding-left: 26px; position: relative; line-height: 1.35; }
        .ty-toc.steps li::before { content: counter(s); position: absolute; left: 0; top: 0; font-weight: 700; color: var(--ty-green); }
        .ty-toc a { color: var(--ty-text); text-decoration: none; } .ty-toc a:hover { text-decoration: underline; }
        .ty-step { scroll-margin-top: 96px; }
        .ty-step h3 { font-family: var(--font-display); font-weight: 600; font-size: 1.45rem; }
        .ty-step h3 span { color: var(--ty-green); margin-right: 8px; }
        /* Blog and sponsored */
        .ty-blog .ty-wrap { max-width: 680px; }
        .ty-author { display: flex; align-items: center; gap: 14px; }
        .ty .news-face { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--ty-mint-soft); color: var(--ty-ink); font-family: var(--font-body); font-size: .75rem; font-weight: 700; }
        .ty .news-face-lg { width: 56px; height: 56px; font-size: 1rem; }
        .ty-point { font-family: var(--font-editorial); font-size: 1.32rem; line-height: 1.5; color: var(--ty-ink); margin: 28px 0 22px; }
        .ty-bar { background: #EE5F27; color: #fff; font-family: var(--font-body); font-size: .95rem; text-align: center; padding: 11px 16px; }
        .ty-bar a { color: #fff; text-decoration: underline; }
        .ty-bar b { letter-spacing: .1em; text-transform: uppercase; margin-right: 8px; }
        @media (max-width: 860px) { .ty-guide-grid { grid-template-columns: 1fr; gap: 0; } .ty-toc { position: static; padding-top: 24px; } }
        @media (max-width: 640px) {
            .ty-wrap, .ty-wide { padding: 0 18px; } .ty-top { padding-top: 34px; }
            .ty-two { grid-template-columns: 1fr; }
            .ty-card { padding: 18px; } .ty-card dl { grid-template-columns: 1fr; gap: 2px 0; } .ty-card dd { margin-bottom: 8px; }
            .ty-table { font-size: .86rem; } .ty-table th, .ty-table td { padding: 8px 7px; }
        }
        @media print {
            @page { size: letter; margin: 0.8in 0.75in; @bottom-right { content: counter(page); font-family: Archivo, sans-serif; font-size: 8pt; color: #3E4A42; } }
            html, body { background: #fff !important; }
            * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .site-nav, footer, .ty-noprint, [data-reveal].bg-ink, .ty-toc { display: none !important; }
            .site-nav.solid + .ty, .site-nav.solid + .ty-bar { margin-top: 0; }
            .ty-guide-grid { display: block; }
            .ty-fig, .ty-box, .ty-card, .ty-quote, .ty-log li { break-inside: avoid; }
            .ty h2, .ty h3 { break-after: avoid; }
            .ty-text p, .ty-text li { font-size: 10.5pt; }
            .ty-news .ty-lead-fig img { max-height: 4.5in; }
            .ty a { color: inherit; }
        }
    </style>
`;
}

const credit = (g) => g.usage_basis === "own_work"
  ? `${esc(g.credit)}${g.made_from?.length ? `. Made from ${g.made_from.map((u) => `<a href="${esc(u)}" rel="noopener">${esc(host(u))}</a>`).join(", ")}` : ""}`
  : `${esc(g.credit)}${g.source_url ? ` · <a href="${esc(g.source_url)}" rel="noopener">source</a>` : ""}`;
const fig = (g, cls = "", eager = false) => g ? `<figure class="ty-fig ${cls}"><img src="${esc(g.image_url)}" alt="${esc(g.alt)}" loading="${eager ? "eager" : "lazy"}"><figcaption>${esc(g.caption)}<span class="ty-credit">${credit(g)}</span></figcaption></figure>` : "";
const skippedBox = (a, preview) => preview && a.skipped_sections?.length
  ? `<div class="ty-skip"><b>Left out by the agent:</b> ${a.skipped_sections.map((k) => `${esc(k.section)} (${esc(k.reason)})`).join("; ")}</div>` : "";
const corrections = (a) => (a.corrections || []).length ? `<div class="ty-box">${a.corrections.slice().reverse().map((c) => `<p><strong>Correction, ${esc(day(c.date))}:</strong> ${esc(c.note)}</p>`).join("")}</div>` : "";
const byline = (a, authorName) => `<div class="ty-meta">${authorFace(a.author, "sm")}<span>By <b>${esc(authorName)}</b> · ${esc(day(a.published_at.slice(0, 10)))}${a.updated_at && a.updated_at.slice(0, 10) !== a.published_at.slice(0, 10) ? ` · Updated ${esc(day(a.updated_at.slice(0, 10)))}` : ""}</span></div>`;
const faqHtml = (faq) => faq.length ? `<h2 id="faq">FAQ</h2><div class="ty-text">${faq.map((x) => `<h3>${esc(x.q)}</h3>${md(x.a)}`).join("")}</div>` : "";

// ---------- News ----------
function newsBody(a, { authorName, preview }) {
  const f = a.type_fields, [lead, ...more] = f.images;
  const log = [...(a.updates || [])].reverse();
  return `    <article class="ty ty-news"><div class="ty-wrap">
        <header class="ty-top">
            <div class="ty-kicker">News · ${esc(day(f.event_date))}${f.event_time ? ` · ${esc(f.event_time)}` : ""}</div>
            <h1>${esc(a.title)}</h1>
            <p class="ty-dek">${esc(a.summary)}</p>
            <div class="ty-meta"><span>By <b>${esc(authorName)}</b> · Published <time datetime="${esc(a.published_at)}">${esc(dateTime(a.published_at))}</time>${a.updated_at && a.updated_at !== a.published_at ? ` · Updated <time datetime="${esc(a.updated_at)}">${esc(dateTime(a.updated_at))}</time>` : ""}</span></div>
        </header>
        ${fig(lead, "ty-lead-fig", true)}
        ${corrections(a)}${skippedBox(a, preview)}
        <div class="ty-text ty-first">${md(f.lead_paragraph)}</div>
        <div class="ty-two">
            <div class="ty-box"><h3 style="margin-top:0">What we know</h3><ul>${f.confirmed_facts.map((x) => `<li>${md(x).replace(/^<p>|<\/p>\s*$/g, "")}</li>`).join("")}</ul></div>
            <div class="ty-box"><h3 style="margin-top:0">What isn't confirmed yet</h3>${f.unconfirmed.length ? `<ul>${f.unconfirmed.map((x) => `<li>${md(x).replace(/^<p>|<\/p>\s*$/g, "")}</li>`).join("")}</ul>` : "<p>Nothing at the time of writing.</p>"}</div>
        </div>
        ${f.details || f.quotes.length ? `<h2>Details</h2><div class="ty-text">${md(f.details)}</div>${f.quotes.map((q) => `<blockquote class="ty-quote">“${esc(q.text)}”<cite>${esc(q.speaker)} · <a href="${esc(q.source_url)}" rel="noopener">source</a></cite></blockquote>`).join("")}` : ""}
        ${more.map((g) => fig(g)).join("")}
        ${f.background ? `<h2>Background</h2><div class="ty-text">${md(f.background)}</div>` : ""}
        ${f.why_it_matters ? `<h2>Why it matters for businesses</h2><div class="ty-text">${md(f.why_it_matters)}</div>` : ""}
        <h2>Sources</h2>
        <h3>Original sources</h3>${f.primary_sources.length ? `<ul class="ty-src">${f.primary_sources.map((x) => `<li>${link(x)}</li>`).join("")}</ul>` : `<p class="ty-note">No original source could be found: ${esc(f.no_primary_reason)}</p>`}
        <h3>Secondary sources</h3><ul class="ty-src">${f.secondary_sources.map((x) => `<li>${link(x)}</li>`).join("")}</ul>
        ${log.length ? `<h2>Updates and corrections</h2><ul class="ty-log">${log.map((u) => `<li><time datetime="${esc(u.at)}">${esc(dateTime(u.at))}</time>${esc(u.note)}</li>`).join("")}</ul>` : ""}
    </div></article>
`;
}

// ---------- Ranking ----------
function rankingBody(a, { authorName, preview }) {
  const f = a.type_fields, ranked = f.entries.filter((x) => !x.is_paid), paid = f.entries.filter((x) => x.is_paid);
  const rel = (x) => (x.is_paid ? "sponsored noopener" : "noopener");
  const name = (x) => `<a href="${esc(x.url)}" rel="${rel(x)}">${esc(x.name)}</a>`;
  const card = (x, n) => `<div class="ty-card" id="entry-${n ?? "s"}-${esc(x.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">
            <h3>${n ? `<span>${n}.</span>` : '<span class="ty-tag">Sponsored</span>'}${esc(x.name)}</h3>
            ${x.what_it_is ? `<div class="ty-text">${md(x.what_it_is)}</div>` : ""}
            <dl><dt>Best for</dt><dd>${esc(x.best_for)}</dd><dt>Price</dt><dd>${esc(x.price)}</dd><dt>Pro</dt><dd>${esc(x.pro)}</dd><dt>Con</dt><dd>${esc(x.con)}</dd>
            <dt>Source</dt><dd><a href="${esc(x.source_url)}" rel="${rel(x)}">${esc(host(x.source_url))}</a></dd><dt>Website</dt><dd>${name(x)}</dd></dl></div>`;
  return `    <article class="ty ty-rank"><div class="ty-wrap">
        <header class="ty-top">
            <div class="ty-kicker">Ranking · Prices checked ${esc(day(f.prices_checked_date))}</div>
            <h1>${esc(a.title)}</h1>
            <p class="ty-dek">${esc(a.summary)}</p>
            ${byline(a, authorName)}
        </header>
        ${f.agentized_included ? '<div class="ty-box ty-disc"><p><b>Agentized publishes this guide and is on the list.</b></p></div>' : ""}
        ${corrections(a)}${skippedBox(a, preview)}
        <div class="ty-box ty-short"><h3 style="margin-top:0">The short answer</h3><ol>
            <li><b>Best overall:</b> ${name(ranked.find((x) => x.name === f.best_overall) || ranked[0])}</li>
            ${ranked.filter((x) => x.name !== f.best_overall).map((x) => `<li><b>Best for ${esc(x.best_for.replace(/^for\s+/i, ""))}:</b> ${name(x)}</li>`).join("")}
        </ol></div>
        <h2 id="comparison">Comparison</h2>
        <div class="ty-tw"><table class="ty-table"><thead><tr><th>#</th><th>Name</th><th>Best for</th><th>Price</th></tr></thead><tbody>
            ${ranked.map((x, i) => `<tr><td>${i + 1}</td><td>${name(x)}</td><td>${esc(x.best_for)}</td><td>${esc(x.price)}</td></tr>`).join("")}
            ${paid.map((x) => `<tr><td><span class="ty-tag">Sponsored</span></td><td>${name(x)}</td><td>${esc(x.best_for)}</td><td>${esc(x.price)}</td></tr>`).join("")}
        </tbody></table></div>
        <p class="ty-note">Prices checked ${esc(day(f.prices_checked_date))}. Sponsored entries are not ranked.</p>
        <h2 id="how-we-picked">How we picked</h2>
        <div class="ty-text">${md(f.selection_method)}${f.linked_study ? `<p>Based on our study: <a href="${esc(f.linked_study)}">${esc(f.linked_study)}</a></p>` : ""}${f.raw_data_url ? `<p><a href="${esc(f.raw_data_url)}" rel="noopener">Download the raw data</a></p>` : ""}</div>
        <h2 id="entries">The list</h2>
        ${ranked.map((x, i) => card(x, i + 1)).join("")}
        ${paid.map((x) => card(x, null)).join("")}
        ${f.how_to_choose ? `<h2 id="how-to-choose">How to choose</h2><div class="ty-text">${md(f.how_to_choose)}</div>` : ""}
        ${faqHtml(f.faq)}
        <h2 id="disclosure">Disclosure</h2>
        <div class="ty-box ty-disc"><p>${esc(f.disclosure)}</p><p>${f.agentized_included ? "Agentized publishes this guide and is on the list." : "Agentized is not on this list."}</p></div>
        <h2 id="sources">Sources</h2>
        <ul class="ty-src">${f.entries.map((x) => `<li><a href="${esc(x.source_url)}" rel="${rel(x)}">${esc(x.name)}: ${esc(host(x.source_url))}</a></li>`).join("")}${f.sources.map((x) => `<li>${link(x)}</li>`).join("")}</ul>
    </div></article>
`;
}

// ---------- Guide ----------
function guideBody(a, { authorName, preview }) {
  const f = a.type_fields, isSteps = f.mode !== "parts";
  const id = (i) => `${isSteps ? "step" : "part"}-${i + 1}`;
  return `    <article class="ty ty-guide"><div class="ty-wide ty-guide-grid">
        <nav class="ty-toc${isSteps ? " steps" : ""}" aria-label="${isSteps ? "Steps" : "Parts"}"><b>${isSteps ? "Steps" : "In this guide"}</b><ol>${f.steps.map((x, i) => `<li><a href="#${id(i)}">${esc(x.title)}</a></li>`).join("")}</ol></nav>
        <div>
        <header class="ty-top">
            <div class="ty-kicker">Guide · Last checked ${esc(day(f.last_checked_date))}</div>
            <h1>${esc(a.title)}</h1>
            <p class="ty-dek">${esc(a.summary)}</p>
            ${byline(a, authorName)}
        </header>
        ${corrections(a)}${skippedBox(a, preview)}
        <div class="ty-box"><p><b>The short answer.</b> ${esc(f.short_answer)}</p></div>
        <div class="ty-text"><p><b>Who it's for:</b> ${esc(f.audience)}</p>${f.you_need.length ? `<p><b>What you need:</b></p><ul>${f.you_need.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>
        <h2>${isSteps ? "Steps" : "The parts"}</h2>
        ${fig(f.diagram)}
        ${f.steps.map((x, i) => `<section class="ty-step" id="${id(i)}"><h3>${isSteps ? `<span>${i + 1}.</span>` : ""}${esc(x.title)}</h3><div class="ty-text">${md(x.text)}</div></section>`).join("")}
        ${f.example ? `<h2 id="example">Example</h2><div class="ty-text">${md(f.example)}</div>` : ""}
        ${f.common_mistakes.length ? `<h2 id="mistakes">Common mistakes</h2><div class="ty-text"><ul>${f.common_mistakes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
        ${faqHtml(f.faq)}
        ${f.sources.length ? `<h2 id="sources">Sources</h2><ul class="ty-src">${f.sources.map((x) => `<li>${link(x)}</li>`).join("")}</ul>` : ""}
        </div>
    </div></article>
`;
}

// ---------- Blog and sponsored ----------
// Paid sponsored posts: every link to the sponsor's site gets rel="sponsored".
const markSponsorLinks = (html, sponsorUrl) => {
  const h = host(sponsorUrl);
  return !h ? html : html.replace(/<a href="([^"]+)"([^>]*)>/g, (m, href, rest) => (host(href.replace(/&amp;/g, "&")) === h || host(href.replace(/&amp;/g, "&")).endsWith(`.${h}`)
    ? `<a href="${href}" rel="sponsored noopener"${rest.replace(/\s*rel="[^"]*"/, "")}>` : m));
};
function blogBody(a, { authorName, preview }) {
  const f = a.type_fields, sp = a.article_type === "sponsored";
  let body = md(a.body_markdown);
  if (sp && f.was_paid) body = markSponsorLinks(body, f.sponsor_url);
  const sponsorLink = sp ? `<a href="${esc(f.sponsor_url)}" rel="${f.was_paid ? "sponsored noopener" : "noopener"}">${esc(f.sponsor_name)}</a>` : "";
  return `${sp ? `    <div class="ty-bar" role="note"><b>Sponsored</b>${f.was_paid ? "Paid for by" : "Written with"} ${sponsorLink}</div>\n` : ""}    <article class="ty ty-blog"><div class="ty-wrap">
        <header class="ty-top">
            ${f.is_opinion ? '<div class="ty-kicker op">Opinion</div>' : sp ? '<div class="ty-kicker op">Sponsored</div>' : '<div class="ty-kicker">Blog</div>'}
            <h1>${esc(a.title)}</h1>
            <div class="ty-author">${authorFace(a.author, "lg")}<div class="ty-meta"><span>${sp ? `By <b>${esc(f.guest_author.name)}</b>, ${esc(f.guest_author.company)}` : `By <b>${esc(authorName)}</b>`}<br>${esc(day(a.published_at.slice(0, 10)))}${a.updated_at && a.updated_at.slice(0, 10) !== a.published_at.slice(0, 10) ? ` · Updated ${esc(day(a.updated_at.slice(0, 10)))}` : ""}</span></div></div>
        </header>
        ${corrections(a)}${skippedBox(a, preview)}
        <p class="ty-point">${esc(f.main_point)}</p>
        <div class="ty-text">${body}</div>
        ${f.takeaway ? `<div class="ty-box"><p><b>Takeaway.</b> ${esc(f.takeaway)}</p></div>` : ""}
        ${sp ? `<div class="ty-box ty-disc"><p><b>Sponsored${f.was_paid ? " (paid)" : ""}</b> by ${sponsorLink}. Written by ${esc(f.guest_author.name)}, ${esc(f.guest_author.company)}. Reviewed by ${esc(f.reviewed_by)} at Agentized.</p></div>` : ""}
    </div></article>
`;
}

const BODIES = { news: newsBody, ranking: rankingBody, guide: guideBody, blog: blogBody, sponsored: blogBody };
export const hasTypeLayout = (a) => Boolean(a.type_fields && BODIES[a.article_type]);
export const typeBody = (a, opts) => BODIES[a.article_type](a, opts);

// Extra structured data per type.
export function typeLd(a, url) {
  const f = a.type_fields;
  if (a.article_type === "ranking") {
    return [{ "@type": "ItemList", "@id": `${url}#list`, name: a.title, itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: f.entries.filter((x) => !x.is_paid).map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, url: x.url })) }];
  }
  if (a.article_type === "guide" && f.mode !== "parts") {
    return [{ "@type": "HowTo", "@id": `${url}#howto`, name: a.title, description: f.short_answer, image: f.diagram?.image_url,
      step: f.steps.map((x, i) => ({ "@type": "HowToStep", position: i + 1, name: x.title, text: x.text.replace(/[*_`#>\[\]]|\(https?:[^)]+\)/g, "").slice(0, 500), url: `${url}#step-${i + 1}` })) }];
  }
  return [];
}
export const ldType = (t) => ({ study: "Report", news: "NewsArticle", blog: "BlogPosting", sponsored: "Article" })[t] || "Article";
export const typedFaq = (a) => (a.type_fields?.faq || []).map((x) => ({ q: x.q, answer: x.a }));
