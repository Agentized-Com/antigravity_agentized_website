// The Study layout: a printed research report in Agentized's own colours, fonts and style. Organized like a field study
// report: label, title, lead, main figure, stat bar, scope, numbered findings, What this means, appendices A-D,
// citation and raw data. "Save as PDF" gives a proper report: each section on a new page, a running header and page
// numbers. Built from the article's type_fields (lib/article-types.js).
import { esc, renderMarkdown } from "./render.js";
import { studySections, studyStats } from "./article-types.js";

const pad = (n) => String(n).padStart(2, "0");
const month = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).toUpperCase();
const day = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const cssStr = (v) => `"${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ")}"`;
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

export function studyStyle(a, when) {
  const short = a.title.length > 60 ? `${a.title.slice(0, 57)}…` : a.title;
  return `    <style>
        .st { --st-ink: #0E2A1D; --st-green: #17402C; --st-mint: #7BD3A6; --st-mint-soft: #DDEEE2; --st-paper: #F8F7F1; --st-text: #152219; --st-soft: #3E4A42; --st-faint: #6B7A70; --st-line: rgba(21,34,25,.14); --st-orange: #EE5F27;
              background: #fff; color: var(--st-text); }
        .st .st-wrap { max-width: 860px; margin: 0 auto; padding: 0 24px; }
        .site-nav.solid + .st { margin-top: 72px; }
        .st-top { padding: 56px 0 8px; text-align: center; }
        .st-kicker { font-family: var(--font-body); font-size: .74rem; font-weight: 600; letter-spacing: .16em; color: var(--st-soft); text-transform: uppercase; }
        .st-kicker i { font-style: normal; margin: 0 10px; color: var(--st-faint); }
        .st h1 { font-family: var(--font-display); font-weight: 600; font-size: clamp(2.2rem, 5vw, 3.6rem); line-height: 1.05; letter-spacing: -.02em; color: var(--st-ink); margin: 18px auto 16px; max-width: 18ch; }
        .st-by { font-family: var(--font-body); color: var(--st-soft); font-size: .98rem; }
        .st-by b { color: var(--st-ink); }
        .st-lead { font-family: var(--font-editorial); font-size: clamp(1.2rem, 2.3vw, 1.5rem); line-height: 1.45; color: var(--st-ink); margin: 34px 0 28px; }
        .st-fig { margin: 28px 0; }
        .st-fig-head { display: flex; justify-content: space-between; gap: 12px; font-family: var(--font-body); font-size: .7rem; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: var(--st-faint); border-top: 2px solid var(--st-ink); padding-top: 10px; margin-bottom: 12px; }
        .st-fig img { width: 100%; height: auto; display: block; border-radius: 4px; }
        .st-fig.main { background: var(--st-ink); padding: 18px 20px 20px; border-radius: 6px; }
        .st-fig.main .st-fig-head { color: var(--st-mint); border-top: 0; padding-top: 0; }
        .st-fig.main + .st-cap, .st-fig figcaption { font-family: var(--font-body); font-size: .88rem; line-height: 1.5; color: var(--st-soft); margin-top: 10px; }
        .st-credit { display: block; margin-top: 4px; font-size: .78rem; color: var(--st-faint); }
        .st-credit a { color: inherit; text-decoration: underline; }
        .st-stats { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--st-line); border-bottom: 1px solid var(--st-line); margin: 26px 0 18px; }
        .st-stats div { padding: 16px 12px; text-align: center; }
        .st-stats div + div { border-left: 1px solid var(--st-line); }
        .st-stats b { display: block; font-family: var(--font-display); font-weight: 600; font-size: clamp(1.6rem, 4vw, 2.3rem); color: var(--st-ink); line-height: 1.1; font-variant-numeric: tabular-nums; }
        .st-stats span { font-family: var(--font-body); font-size: .72rem; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--st-soft); }
        .st-scope { font-family: var(--font-body); font-size: .95rem; line-height: 1.6; color: var(--st-soft); padding-bottom: 22px; border-bottom: 1px solid var(--st-line); }
        .st-scope b { color: var(--st-ink); }
        .st-scope a { color: var(--st-green); text-decoration: underline; text-underline-offset: 3px; }
        .st-sec { padding: 64px 0 8px; }
        .st-eye { display: flex; align-items: center; gap: 12px; font-family: var(--font-body); font-size: .74rem; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: var(--st-green); }
        .st-eye i { width: 44px; height: 2px; background: var(--st-mint); display: inline-block; }
        .st h2 { font-family: var(--font-display); font-weight: 600; font-size: clamp(1.8rem, 3.6vw, 2.6rem); line-height: 1.1; letter-spacing: -.015em; color: var(--st-ink); margin: 12px 0 20px; }
        .st-text p, .st-text li { font-family: var(--font-editorial); font-size: 1.12rem; line-height: 1.68; color: var(--st-text); }
        .st-text p { margin: 0 0 16px; }
        .st-text h3 { font-family: var(--font-body); font-weight: 700; font-size: 1.2rem; color: var(--st-ink); margin: 26px 0 10px; }
        .st-text ul, .st-text ol { padding-left: 22px; margin: 0 0 16px; } .st-text ul { list-style: disc; } .st-text ol { list-style: decimal; }
        .st-text blockquote { margin: 22px 0; padding: 2px 0 2px 22px; border-left: 3px solid var(--st-green); font-family: var(--font-editorial); font-size: 1.35rem; line-height: 1.4; color: var(--st-ink); }
        .st-text blockquote p { font-size: inherit; }
        .st-text a { color: var(--st-green); text-decoration: underline; text-underline-offset: 3px; }
        .st-tw { overflow-x: auto; margin: 18px 0; border-top: 2px solid var(--st-ink); }
        .st-table { width: 100%; border-collapse: collapse; font-family: var(--font-body); font-size: .92rem; font-variant-numeric: tabular-nums; }
        .st-table th { text-align: left; font-weight: 600; color: var(--st-soft); padding: 10px; border-bottom: 2px solid var(--st-ink); white-space: nowrap; }
        .st-table td { padding: 9px 10px; border-bottom: 1px solid var(--st-line); vertical-align: top; }
        .st-table tbody tr:nth-child(even) td { background: var(--st-paper); }
        .st-table td.num, .st-table th.num { text-align: right; }
        .st-note { font-family: var(--font-body); font-size: .84rem; line-height: 1.5; color: var(--st-faint); margin: 8px 0 0; }
        .st-qs { counter-reset: q; list-style: none !important; padding: 0 !important; }
        .st-qs li { counter-increment: q; position: relative; padding-left: 36px; margin-bottom: 10px; }
        .st-qs li::before { content: counter(q, decimal-leading-zero); position: absolute; left: 0; top: 2px; font-family: var(--font-body); font-size: .78rem; font-weight: 700; color: var(--st-green); letter-spacing: .08em; }
        .st-box { background: var(--st-paper); border-radius: 6px; padding: 20px 22px; margin: 22px 0; }
        .st-box dl { display: grid; grid-template-columns: max-content 1fr; gap: 10px 18px; margin: 0; font-family: var(--font-body); font-size: .95rem; line-height: 1.5; }
        .st-box dt { font-weight: 700; color: var(--st-ink); } .st-box dd { margin: 0; color: var(--st-text); }
        .st-cite { border-top: 1px solid var(--st-line); border-bottom: 1px solid var(--st-line); padding: 18px 0; margin: 28px 0; }
        .st-cite .st-kicker { display: block; margin-bottom: 8px; }
        .st-cite p { font-family: var(--font-body); font-size: 1rem; line-height: 1.55; margin: 0 0 14px; }
        .st-srcs { font-family: var(--font-body); font-size: .9rem; line-height: 1.6; padding-left: 20px; list-style: disc; }
        .st-srcs a { color: var(--st-green); text-decoration: underline; }
        .st-skip { background: #FFF4EC; border: 1px solid #F3D2BB; border-radius: 6px; padding: 14px 18px; font-family: var(--font-body); font-size: .9rem; margin: 22px 0; }
        .st-end { padding-bottom: 72px; }
        @media (max-width: 640px) {
            .st .st-wrap { padding: 0 18px; }
            .st-top { padding-top: 36px; }
            .st-sec { padding-top: 48px; }
            .st-stats div { padding: 12px 4px; }
            .st-fig.main { padding: 14px; }
            .st-box dl { grid-template-columns: 1fr; gap: 2px 0; } .st-box dd { margin-bottom: 10px; }
            .st-table { font-size: .84rem; } .st-table th, .st-table td { padding: 8px 7px; }
        }
        @media print {
            @page { size: letter; margin: 0.85in 0.75in 0.85in;
                @top-left { content: ${cssStr(`AGENTIZED RESEARCH / ${month(when)}`)}; font-family: Archivo, sans-serif; font-size: 7.5pt; letter-spacing: .14em; color: #3E4A42; }
                @top-right { content: ${cssStr(short)}; font-family: Archivo, sans-serif; font-size: 7.5pt; color: #3E4A42; }
                @bottom-left { content: ${cssStr(`agentized.com/articles/${a.slug || ""}`)}; font-family: Archivo, sans-serif; font-size: 7.5pt; color: #6B7A70; }
                @bottom-right { content: counter(page, decimal-leading-zero); font-family: Archivo, sans-serif; font-size: 7.5pt; color: #3E4A42; } }
            @page :first { @top-left { content: none; } @top-right { content: none; } }
            html, body { background: #fff !important; }
            * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .site-nav, footer, .st-noprint, [data-reveal].bg-ink { display: none !important; }
            .site-nav.solid + .st { margin-top: 0; }
            .st .st-wrap { max-width: none; padding: 0; }
            .st-top { padding-top: 0; }
            .st-sec { padding-top: 2.2em; }
            .st-sec.st-pb { break-before: page; padding-top: 0; }
            .st-fig, .st-box, .st-cite, .st-stats, .st-table tr { break-inside: avoid; }
            .st h2, .st-eye { break-after: avoid; }
            .st-text p, .st-text li { font-size: 10.5pt; }
            .st-tw { overflow: visible; }
            .st a { color: inherit; }
        }
    </style>
`;
}

function figure(f, n, main = false) {
  const g = f.figures[n - 1];
  if (!g) return "";
  const credit = g.usage_basis === "own_work"
    ? `${esc(g.credit)}. Made from ${g.made_from.map((u) => `<a href="${esc(u)}" rel="noopener">${esc(host(u))}</a>`).join(", ")}`
    : `${esc(g.credit)} · <a href="${esc(g.source_url)}" rel="noopener">Source</a>`;
  return `<figure class="st-fig${main ? " main" : ""}" id="fig-${pad(n)}">
            <div class="st-fig-head"><span>Fig. ${pad(n)}</span>${g.label ? `<span>${esc(g.label)}</span>` : ""}</div>
            <img src="${esc(g.image_url)}" alt="${esc(g.alt)}" loading="${main ? "eager" : "lazy"}">
            ${main ? "" : `<figcaption>${esc(g.caption)}<span class="st-credit">${credit}</span></figcaption>`}
        </figure>${main ? `\n        <p class="st-cap">${esc(g.caption)}<span class="st-credit">${credit}</span></p>` : ""}`;
}
const table = (cols, rows, numeric = true) => {
  const isNum = (v) => numeric && /^[\s$€£]*[-+]?[\d.,]+(\s*(%|\/\s*[\d.,]+))?\s*$/.test(String(v));
  const numCol = cols.map((_, i) => rows.length && rows.every((r) => isNum(r[i]) || r[i] === "" || r[i] === "–"));
  return `<div class="st-tw"><table class="st-table"><thead><tr>${cols.map((c, i) => `<th${numCol[i] ? ' class="num"' : ""}>${esc(c)}</th>`).join("")}</tr></thead>
            <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${numCol[i] ? ' class="num"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
};
const sec = (id, eye, num, title, inner, pb = false) => `
    <section class="st-sec${pb ? " st-pb" : ""}" id="${id}"><div class="st-wrap">
        <div class="st-eye"><span>${esc(num)}</span><i></i><span>${esc(eye)}</span></div>
        <h2>${esc(title)}</h2>
        ${inner}
    </div></section>`;

// The page body. preview: show the sections the agent left out, and why (for the person approving it).
export function studyBody(a, { authorName, when, preview = false }) {
  const f = a.type_fields;
  const stats = studyStats(f);
  const findings = studySections(f).map((x, i) => sec(x.means ? "what-this-means" : `finding-${x.n}`, x.label, x.n, x.headline,
    `<div class="st-text">${renderMarkdown(x.text)}</div>${x.figure ? figure(f, x.figure) : ""}`, i === 0)).join("");
  const t = f.results_table;
  const appA = t ? sec("appendix-a", "Results", "A", t.title || "Full results", `${table(t.columns, t.rows)}${t.note ? `<p class="st-note">${esc(t.note)}</p>` : ""}`, true) : "";
  const appB = sec("appendix-b", "Calculations", "B", "How the numbers were calculated", `<div class="st-text">${renderMarkdown(f.counting_method)}</div>`, !t);
  const appC = sec("appendix-c", "Collection", "C", "How the data was collected", `
        <div class="st-text"><p>We collected answers from ${esc(day(f.date_started))}${f.date_ended !== f.date_started ? ` to ${esc(day(f.date_ended))}` : ""}. Each question went to each service ${f.runs_per_question === 1 ? "once" : `${f.runs_per_question} times`}. We counted ${f.total_answers.toLocaleString("en-US")} answers; ${f.failed_answers.toLocaleString("en-US")} requests failed or came back empty.</p>
        <h3>Questions asked</h3><ol class="st-qs">${f.questions_asked.map((q) => `<li>${esc(q)}</li>`).join("")}</ol></div>
        ${table(["Service", "Model", "Access", "Web search"], f.services_tested.map((x) => [x.name, x.model, x.access === "api" ? "API" : "App", { on: "On", off: "Off", unknown: "Unknown" }[x.web_search]]), false)}
        ${f.collection ? `<div class="st-text">${renderMarkdown(f.collection)}</div>` : ""}`);
  const appD = sec("appendix-d", "Methodology", "D", "Method, limits and disclosures", `
        <div class="st-text"><h3>Method</h3>${renderMarkdown(f.method)}<h3>Limits</h3>${renderMarkdown(f.limitations)}</div>
        <div class="st-box"><dl><dt>Who ran it</dt><dd>${esc(f.run_by)}</dd><dt>Who paid for it</dt><dd>${esc(f.funded_by)}</dd><dt>Conflicts of interest</dt><dd>${esc(f.conflicts)}</dd><dt>Published by</dt><dd>Agentized</dd></dl></div>
        <div class="st-cite"><span class="st-kicker">Suggested citation</span><p>${esc(f.suggested_citation)}</p>
            <a class="btn btn-primary st-noprint" href="${esc(f.raw_data_url)}" rel="noopener">Download the raw data</a>
            <p class="st-note">Raw data: ${esc(f.raw_data_url)}</p></div>
        ${f.sources.length || f.figures.some((g) => g.usage_basis !== "own_work") ? `<h3 class="st-kicker" style="margin-top:22px">Sources</h3><ul class="st-srcs">${[...f.sources, ...f.figures.filter((g) => g.usage_basis !== "own_work").map((g) => ({ title: g.credit, url: g.source_url }))].map((x) => `<li><a href="${esc(x.url)}" rel="noopener">${esc(x.title)}</a></li>`).join("")}</ul>` : ""}`);
  const skipped = preview && a.skipped_sections?.length
    ? `<div class="st-skip"><b>Left out by the agent:</b> ${a.skipped_sections.map((k) => `${esc(k.section)} (${esc(k.reason)})`).join("; ")}</div>` : "";
  return `    <article class="st">
    <div class="st-wrap">
        <header class="st-top">
            <div class="st-kicker">Study<i>/</i>${esc(month(when))}</div>
            <h1>${esc(a.title)}</h1>
            <div class="st-by">By <b>${esc(authorName)}</b></div>
        </header>
        <p class="st-lead">${esc(a.summary)}</p>${(a.corrections || []).length ? `
        <div class="st-box st-corr">${a.corrections.slice().reverse().map((c) => `<p><strong>Correction, ${esc(day(c.date))}:</strong> ${esc(c.note)}</p>`).join("")}</div>` : ""}
        ${figure(f, 1, true)}
        <div class="st-stats">${stats.map((x) => `<div><b>${esc(x.value)}</b><span>${esc(x.label)}</span></div>`).join("")}</div>
        <p class="st-scope"><b>Research question.</b> ${esc(f.research_question)}${f.scope_note ? ` <b>Study scope.</b> ${esc(f.scope_note)}` : ""} <a href="${t ? "#appendix-a" : "#appendix-c"}">${t ? "Check the results" : "How we collected the data"}</a> · <a href="#appendix-d">Method and disclosures</a></p>
        ${skipped}
    </div>
${findings}
${appA}
${appB}
${appC}
${appD}
    <div class="st-end"></div>
    </article>
`;
}

// Extra structured data for a study: it's a report, and the raw data is a dataset.
export function studyLd(a, url) {
  const f = a.type_fields;
  return {
    "@type": "Dataset", "@id": `${url}#data`, name: `${a.title}: raw data`, description: f.research_question, url,
    creator: { "@type": "Organization", name: "Agentized", url: "https://www.agentized.com" },
    temporalCoverage: `${f.date_started}/${f.date_ended}`, isAccessibleForFree: true,
    distribution: [{ "@type": "DataDownload", contentUrl: f.raw_data_url }],
  };
}
