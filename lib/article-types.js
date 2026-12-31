// Article types. Each type has required fields (sent as type_fields), a fixed list of sections and its own page
// layout (lib/render-study.js for studies). The checks here run on every submit, edit, dry run, presentation and
// auto-publish, so an agent can't skip them: a missing required field blocks the submit and is named in the error;
// style problems only warn.
//
// The fallback rule, for every section of every type: fill it from a real source. If no usable source exists, make it
// yourself (a chart, diagram, table, map or screenshot) from facts you have sourced, and list those sources in made_from.
// Skip a section only if nothing at all can fill it: name it in skipped_sections with the reason. Some sections can
// never be skipped.
//
// Rollout: study is the first type. Until every type is built, article_type is optional (a submit without it gets a
// warning); the other types are listed so agents know what's coming.
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

export class TypeError400 extends Error { constructor(message, missing = []) { super(message); this.status = 400; this.missing = missing; } }

export const PLANNED_TYPES = {
  blog: "Opinions, lessons and company news.",
  news: "Something that just happened.",
  ranking: "\"Best X\" lists and buyer's guides.",
  guide: "How-tos and explainers.",
  sponsored: "Paid articles and guest posts.",
};
export const USAGE_BASIS = ["press_kit", "licensed", "creative_commons", "public_domain", "permission", "own_screenshot", "own_work"];

export const FALLBACK_RULE = `For every section of the template: fill it from a real, citable resource. If no usable resource exists, make
it yourself: a chart, diagram, table, map or screenshot built only from facts you have sourced (or from our own raw data
file). Mark it usage_basis "own_work" and list what it was built from in made_from (source links or the raw data file).
Never make anything that shows something untrue, and never make an image that looks like a real photo of an event.
Skip a section only if there is truly no other way to fill it: add { "section": "<id>", "reason": "<why>" } to
skipped_sections. The reason is saved and shown to the person who approves the article. Required fields can't be
skipped, and some sections can never be skipped.`;

const SITE = "https://www.agentized.com";
const s = (v) => (typeof v === "string" ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const isHttps = (v) => /^https:\/\/[^\s<>"]+$/i.test(s(v));
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(s(v)) && !Number.isNaN(Date.parse(s(v)));
const toInt = (v) => (s(v) !== "" && Number.isInteger(Number(v)) ? Number(v) : null);
const list = (v) => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]);

// ---------- figures and images (shared by every type) ----------
// own_work: we made it, so made_from must say what it was built from. Anything else needs a credit, a source link and a
// usage basis: a credit alone doesn't give us the right to use someone's picture.
export function checkFigures(raw, path, missing, { min = 0 } = {}) {
  const items = list(raw);
  if (items.length < min) missing.push(`${path} (at least ${min}, each with image_url, caption, alt and usage_basis)`);
  return items.map((f, i) => {
    const p = `${path}[${i}]`, x = f && typeof f === "object" ? f : {};
    const fig = { image_url: s(x.image_url), caption: s(x.caption), alt: s(x.alt), label: s(x.label).slice(0, 60), usage_basis: s(x.usage_basis),
      credit: s(x.credit), source_url: s(x.source_url), made_from: list(x.made_from).map(s).filter(Boolean) };
    if (!isHttps(fig.image_url)) missing.push(`${p}.image_url (an https link; upload the picture with upload_image)`);
    if (!fig.caption) missing.push(`${p}.caption`);
    if (!fig.alt) missing.push(`${p}.alt (what the picture shows, for screen readers)`);
    if (!USAGE_BASIS.includes(fig.usage_basis)) missing.push(`${p}.usage_basis (one of: ${USAGE_BASIS.join(", ")})`);
    else if (fig.usage_basis === "own_work") {
      if (!fig.made_from.length) missing.push(`${p}.made_from (the source links, or our raw data file, this figure was built from)`);
      fig.credit ||= "Illustration by Agentized";
    } else {
      if (!isHttps(fig.source_url)) missing.push(`${p}.source_url (where the picture comes from)`);
      if (fig.usage_basis === "own_screenshot") fig.credit ||= "Screenshot by Agentized";
      else if (!fig.credit) missing.push(`${p}.credit`);
    }
    fig.made_from.forEach((u, j) => { if (!isHttps(u)) missing.push(`${p}.made_from[${j}] (an https link)`); });
    return fig;
  });
}

// ---------- raw data links: public https only ----------
// Our own uploads (agentized.com/media/data/...) are checked in storage. Anything else: https on port 443, every
// address the name resolves to must be public, at most 3 redirects, 8 seconds, and only the first 1 KB is read.
const privateV4 = (ip) => {
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
};
const privateIp = (ip) => {
  if (isIP(ip) === 4) return privateV4(ip);
  const v = ip.toLowerCase();
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("ff");
};
export async function checkPublicUrl(url, { fetchImpl = fetch, lookup = dnsLookup, store = null, maxRedirects = 3, timeoutMs = 8000 } = {}) {
  let u;
  try { u = new URL(s(url)); } catch { return { ok: false, reason: "it isn't a valid link" }; }
  if (u.origin === SITE && u.pathname.startsWith("/media/data/") && store) {
    const f = await store.readBinary(decodeURIComponent(u.pathname.slice("/media/".length))).catch(() => null);
    return f ? { ok: true, own: true } : { ok: false, reason: "no file was uploaded at that address" };
  }
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (u.protocol !== "https:") return { ok: false, reason: "only https links are allowed" };
    if (u.username || u.password) return { ok: false, reason: "links with a username or password aren't allowed" };
    if (u.port && u.port !== "443") return { ok: false, reason: "only the standard https port is allowed" };
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/i.test(host)) return { ok: false, reason: "private or internal addresses aren't allowed" };
    let addrs;
    try { addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }); } catch { return { ok: false, reason: "the site's name doesn't resolve" }; }
    if (!addrs.length || addrs.some((a) => privateIp(a.address))) return { ok: false, reason: "private or internal addresses aren't allowed" };
    let res;
    try {
      res = await fetchImpl(u.href, { method: "GET", redirect: "manual", headers: { Range: "bytes=0-1023", "User-Agent": "AgentizedLinkCheck/1.0" }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) { return { ok: false, reason: e?.name === "TimeoutError" ? "it took too long to answer" : "it couldn't be reached" }; }
    try { await res.body?.cancel(); } catch {}
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return { ok: false, reason: `it redirected (HTTP ${res.status}) without saying where` };
      u = new URL(loc, u); continue;
    }
    return res.ok ? { ok: true } : { ok: false, reason: `it answered HTTP ${res.status}` };
  }
  return { ok: false, reason: `it redirected more than ${maxRedirects} times` };
}

// ---------- sections ----------
// required: fields that must be filled (can't be skipped). field: fill it or name the section in skipped_sections.
// auto: built from other fields.
function checkSkips(type, rawSkips, filled, missing) {
  const skips = {}, known = new Set(type.sections.map((x) => x.id));
  for (const [i, k] of list(rawSkips).entries()) {
    const id = s(k?.section), reason = s(k?.reason);
    if (!known.has(id)) { missing.push(`skipped_sections[${i}].section ("${id}" isn't a ${type.id} section; use one of: ${[...known].join(", ")})`); continue; }
    const sec = type.sections.find((x) => x.id === id);
    if (sec.required || sec.auto || sec.never_skip) { missing.push(`skipped_sections[${i}] (the "${id}" section can never be skipped)`); continue; }
    if (reason.length < 15) { missing.push(`skipped_sections[${i}].reason (say why nothing could fill "${id}", at least 15 characters)`); continue; }
    skips[id] = reason;
  }
  for (const sec of type.sections) {
    if (!sec.field || filled[sec.field] || skips[sec.id]) continue;
    missing.push(`${sec.field} (the "${sec.name}" section: fill it, make it from sourced facts, or add it to skipped_sections with a reason)`);
  }
  for (const id of Object.keys(skips)) if (filled[type.sections.find((x) => x.id === id).field]) delete skips[id]; // filled after all
  return Object.entries(skips).map(([section, reason]) => ({ section, reason }));
}

// ---------- Study ----------
const study = {
  id: "study", label: "Study",
  // Changing any of these on a published study needs a correction_note, shown on the page with the date.
  correctionFields: ["questions_asked", "services_tested", "date_started", "date_ended", "runs_per_question", "total_answers", "failed_answers", "method", "raw_data_url"],
  use: "Original research that Agentized ran: we asked the questions, collected the answers and counted them.",
  sections: [
    { id: "label", name: "Type and month label", auto: true },
    { id: "lead", name: "Title, byline and lead paragraph with the main finding", required: ["summary"] },
    { id: "main_figure", name: "Main figure (Fig. 1) with a caption", required: ["figures"] },
    { id: "stat_bar", name: "Stat bar: three numbers that show the size of the study", auto: true },
    { id: "scope_note", name: "Scope note", field: "scope_note" },
    { id: "findings", name: "Numbered findings", required: ["findings"] },
    { id: "repeat_finding", name: "What changed when the same question was repeated", field: "repeat_finding" },
    { id: "what_this_means", name: "What this means", field: "what_this_means" },
    { id: "appendix_a", name: "Appendix A: full results table", field: "results_table" },
    { id: "appendix_b", name: "Appendix B: how the numbers were calculated", required: ["counting_method"] },
    { id: "appendix_c", name: "Appendix C: how the data was collected, including errors and missing answers", field: "collection" },
    { id: "appendix_d", name: "Appendix D: method, limits, who ran it, who paid for it and conflicts of interest", required: ["method", "limitations", "run_by", "funded_by", "conflicts"], never_skip: true },
    { id: "citation", name: "Suggested citation and raw data download", required: ["suggested_citation", "raw_data_url"] },
  ],
  fields: {
    research_question: "The question the study answers, in one sentence.",
    questions_asked: "Every question exactly as it was asked, as a list of strings.",
    services_tested: "Each AI service: { name, model, access: \"api\" | \"app\", web_search: \"on\" | \"off\" | \"unknown\" }.",
    date_started: "First day of data collection, YYYY-MM-DD.", date_ended: "Last day of data collection, YYYY-MM-DD.",
    runs_per_question: "How many times each question was asked to each service (a whole number, 1 or more).",
    total_answers: "Answers received and counted.", failed_answers: "Requests that failed or came back empty.",
    figures: "At least 2: { image_url, caption, alt, label (short), usage_basis, made_from (own_work), credit + source_url (anything else) }. Figure 1 is the main figure; the rest are referenced by findings. Numbered automatically.",
    findings: "At least 1, in order: { label (2-4 words), headline (plain sentence), text (Markdown, with inline source links), figure (number of the figure it shows, optional) }.",
    repeat_finding: "{ label, headline, text, figure }: what changed when the same question was asked again.",
    what_this_means: "Markdown: what readers should take from the findings, and what they shouldn't.",
    scope_note: "One or two sentences on what was and wasn't measured.",
    results_table: "Appendix A: { title, columns: [..], rows: [[..], ..], note }. Every result, not a sample.",
    counting_method: "Appendix B, Markdown: how each number was calculated (what counted as a match, a mention, a change).",
    collection: "Appendix C, Markdown: how the answers were collected, which requests failed, retries and anything excluded.",
    method: "Appendix D, Markdown: the study design and how the sample was chosen.",
    limitations: "Appendix D, Markdown: what the study can't show.",
    run_by: "Who ran the study (names and roles).",
    funded_by: "Who paid for it.", conflicts: "Conflicts of interest, or \"None\".",
    suggested_citation: "The full citation readers should use.",
    raw_data_url: "Link to the raw data. Upload it with upload_data_file (preferred) or give a public https link.",
    stats: "Optional: exactly 3 { value, label } for the stat bar. If left out, it shows questions, services and answers.",
    sources: "Optional: other sources the text cites, { title, url }.",
  },
  check(tf, base, missing, warnings) {
    const f = {};
    const text = (k, min = 1) => { f[k] = s(tf[k]); if (f[k].length < min) missing.push(k); };
    if (!base.summary) missing.push("summary (the lead paragraph with the main finding)");
    text("research_question");
    f.questions_asked = list(tf.questions_asked).map(s).filter(Boolean);
    if (!f.questions_asked.length) missing.push("questions_asked (the full list)");
    f.services_tested = list(tf.services_tested).map((x, i) => {
      const v = { name: s(x?.name), model: s(x?.model), access: s(x?.access).toLowerCase(), web_search: s(x?.web_search).toLowerCase() };
      if (!v.name) missing.push(`services_tested[${i}].name`);
      if (!v.model) missing.push(`services_tested[${i}].model`);
      if (!["api", "app"].includes(v.access)) missing.push(`services_tested[${i}].access ("api" or "app")`);
      if (!["on", "off", "unknown"].includes(v.web_search)) missing.push(`services_tested[${i}].web_search ("on", "off" or "unknown")`);
      else if (v.web_search === "unknown") warnings.push(`services_tested[${i}]: web search is "unknown". Say on or off if you can find out.`);
      return v;
    });
    if (!f.services_tested.length) missing.push("services_tested");
    for (const k of ["date_started", "date_ended"]) { f[k] = s(tf[k]); if (!isDate(f[k])) missing.push(`${k} (YYYY-MM-DD)`); }
    if (isDate(f.date_started) && isDate(f.date_ended) && f.date_ended < f.date_started) missing.push("date_ended (it's before date_started)");
    for (const k of ["runs_per_question", "total_answers", "failed_answers"]) {
      f[k] = toInt(tf[k]);
      if (f[k] === null || f[k] < (k === "runs_per_question" ? 1 : 0)) missing.push(`${k} (a whole number${k === "runs_per_question" ? ", 1 or more" : ""})`);
    }
    if ([f.runs_per_question, f.total_answers, f.failed_answers].every((n) => n !== null) && f.questions_asked.length && f.services_tested.length) {
      const want = f.questions_asked.length * f.services_tested.length * f.runs_per_question;
      if (f.total_answers + f.failed_answers !== want) warnings.push(`total_answers + failed_answers is ${f.total_answers + f.failed_answers}, but questions × services × runs is ${want}. Explain the difference in collection, or fix the counts.`);
    }
    for (const k of ["counting_method", "method", "limitations", "run_by", "funded_by", "conflicts", "suggested_citation"]) text(k);
    f.raw_data_url = s(tf.raw_data_url);
    if (!isHttps(f.raw_data_url)) missing.push("raw_data_url (a public https link; upload the file with upload_data_file)");
    else if (!f.raw_data_url.startsWith(`${SITE}/media/data/`)) warnings.push("raw_data_url is on another site. Upload the file with upload_data_file so the link can't break.");
    f.figures = checkFigures(tf.figures, "figures", missing, { min: 2 });
    const finding = (x, p) => {
      const v = { label: s(x?.label).slice(0, 40), headline: s(x?.headline), text: s(x?.text), figure: x?.figure == null || x?.figure === "" ? null : toInt(x.figure) };
      if (!v.label) missing.push(`${p}.label`);
      if (!v.headline) missing.push(`${p}.headline`);
      if (v.text.length < 40) missing.push(`${p}.text (at least 40 characters)`);
      if (x?.figure != null && x?.figure !== "" && (v.figure === null || v.figure < 1 || v.figure > f.figures.length)) missing.push(`${p}.figure (there's no figure ${s(x.figure)}; there are ${f.figures.length})`);
      if (v.figure === null) warnings.push(`${p} has no figure. If no source has one, make a chart from your data (usage_basis "own_work").`);
      return v;
    };
    f.findings = list(tf.findings).map((x, i) => finding(x, `findings[${i}]`));
    if (!f.findings.length) missing.push("findings (at least 1)");
    f.repeat_finding = tf.repeat_finding && typeof tf.repeat_finding === "object" ? finding(tf.repeat_finding, "repeat_finding") : null;
    f.what_this_means = s(tf.what_this_means) || null;
    f.scope_note = s(tf.scope_note) || null;
    f.collection = s(tf.collection) || null;
    const t = tf.results_table;
    if (t && typeof t === "object") {
      const cols = list(t.columns).map(s), rows = list(t.rows).map((r) => list(r).map((c) => s(c)));
      if (cols.length < 2) missing.push("results_table.columns (at least 2)");
      if (!rows.length) missing.push("results_table.rows (at least 1)");
      rows.forEach((r, i) => { if (r.length !== cols.length) missing.push(`results_table.rows[${i}] (has ${r.length} cells; there are ${cols.length} columns)`); });
      f.results_table = { title: s(t.title), columns: cols, rows, note: s(t.note) };
    } else f.results_table = null;
    const used = new Set([...f.findings, f.repeat_finding].filter(Boolean).map((x) => x.figure));
    f.figures.forEach((_, i) => { if (i > 0 && !used.has(i + 1)) warnings.push(`Figure ${i + 1} isn't used by any finding (set a finding's figure to ${i + 1}).`); });
    const st = list(tf.stats);
    if (st.length && st.length !== 3) missing.push("stats (exactly 3, or leave it out)");
    f.stats = st.length === 3 ? st.map((x) => ({ value: s(x?.value), label: s(x?.label) })) : null;
    if (f.stats?.some((x) => !x.value || !x.label)) missing.push("stats (each needs a value and a label)");
    f.sources = list(tf.sources).map((x, i) => { const v = { title: s(x?.title), url: s(x?.url) }; if (!v.title || !isHttps(v.url)) missing.push(`sources[${i}] (title and https url)`); return v; });
    return { fields: f, filled: { scope_note: !!f.scope_note, repeat_finding: !!f.repeat_finding, what_this_means: !!f.what_this_means, results_table: !!f.results_table, collection: !!f.collection } };
  },
  async checkAsync(f, missing, ctx) {
    if (!isHttps(f.raw_data_url)) return;
    const r = await checkPublicUrl(f.raw_data_url, ctx);
    if (!r.ok) missing.push(`raw_data_url (it doesn't open: ${r.reason})`);
  },
};

export const TYPES = { study };
export const TYPE_IDS = ["blog", "study", "news", "ranking", "guide", "sponsored"];

const monthLabel = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).toUpperCase();
const pad = (n) => String(n).padStart(2, "0");
// The stat bar: the three given, or questions / services / answers.
export function studyStats(f) {
  if (f.stats) return f.stats;
  const q = f.questions_asked.length, sv = f.services_tested.length;
  return [{ value: String(q), label: q === 1 ? "question" : "questions" }, { value: String(sv), label: sv === 1 ? "AI service" : "AI services" },
    { value: f.total_answers.toLocaleString("en-US"), label: f.total_answers === 1 ? "answer" : "answers" }];
}
// Findings in order with their numbers: the findings, then the repeat finding, then What this means.
export function studySections(f) {
  const out = f.findings.map((x) => ({ ...x }));
  if (f.repeat_finding) out.push({ ...f.repeat_finding, repeat: true });
  if (f.what_this_means) out.push({ label: "What this means", headline: "What this means", text: f.what_this_means, figure: null, means: true });
  return out.map((x, i) => ({ ...x, n: pad(i + 1) }));
}
const accessName = (a) => (a === "api" ? "API" : "App");
const searchName = (w) => ({ on: "On", off: "Off", unknown: "Unknown" })[w] || w;
const cell = (c) => String(c).replace(/\|/g, "\\|").replace(/\n/g, " ");

// The study as Markdown: the .md copy and the stored body. Includes every type field.
export function studyMarkdown(a, when = a.published_at || new Date().toISOString()) {
  const f = a.type_fields, figLine = (i) => {
    const g = f.figures[i];
    return `![${g.alt.replace(/[\[\]]/g, "")}](${g.image_url})\n\n*Fig. ${pad(i + 1)}${g.label ? ` · ${g.label}` : ""}. ${g.caption}* ${g.usage_basis === "own_work" ? `(${g.credit}. Made from: ${g.made_from.join(", ")})` : `(${g.credit}, ${g.source_url})`}\n`;
  };
  const out = [`STUDY / ${monthLabel(when)}`, "", ...correctionLines(a), figLine(0),
    studyStats(f).map((x) => `**${x.value}** ${x.label}`).join(" · "), ""];
  if (f.scope_note) out.push(`**Study scope.** ${f.scope_note} See Appendix A for the results and Appendix D for the method and disclosures.`, "");
  out.push(`**Research question:** ${f.research_question}`, "");
  for (const x of studySections(f)) {
    out.push(`## ${x.n} · ${x.label}: ${x.headline}`, "", x.text, "");
    if (x.figure) out.push(figLine(x.figure - 1));
  }
  if (f.results_table) {
    const t = f.results_table;
    out.push(`## Appendix A: Results${t.title ? `: ${t.title}` : ""}`, "", `| ${t.columns.map(cell).join(" | ")} |`, `| ${t.columns.map(() => "---").join(" | ")} |`,
      ...t.rows.map((r) => `| ${r.map(cell).join(" | ")} |`), "", t.note ? `${t.note}\n` : "");
  }
  out.push("## Appendix B: How the numbers were calculated", "", f.counting_method, "");
  out.push("## Appendix C: How the data was collected", "",
    `Collected ${f.date_started} to ${f.date_ended}. ${f.runs_per_question} run${f.runs_per_question === 1 ? "" : "s"} per question. ${f.total_answers} answers counted, ${f.failed_answers} failed or missing.`, "",
    "**Questions asked**", "", ...f.questions_asked.map((q, i) => `${i + 1}. ${q}`), "",
    "| Service | Model | Access | Web search |", "| --- | --- | --- | --- |", ...f.services_tested.map((x) => `| ${cell(x.name)} | ${cell(x.model)} | ${accessName(x.access)} | ${searchName(x.web_search)} |`), "");
  if (f.collection) out.push(f.collection, "");
  out.push("## Appendix D: Method, limits and disclosures", "", "**Method.** " + f.method, "", "**Limits.** " + f.limitations, "",
    `**Who ran it.** ${f.run_by}`, "", `**Who paid for it.** ${f.funded_by}`, "", `**Conflicts of interest.** ${f.conflicts}`, "",
    "## Suggested citation", "", f.suggested_citation, "", `**Raw data:** ${f.raw_data_url}`, "");
  const srcs = [...f.sources, ...f.figures.flatMap((g) => (g.usage_basis === "own_work" ? [] : [{ title: g.credit, url: g.source_url }]))];
  out.push("## Sources", "", `- Raw data for this study: ${f.raw_data_url}`, ...srcs.map((x) => `- [${x.title}](${x.url})`), "");
  if (a.skipped_sections?.length) out.push("*Sections left out:* " + a.skipped_sections.map((k) => `${k.section} (${k.reason})`).join("; "), "");
  return out.filter((l) => l !== null && l !== undefined).join("\n");
}

// Corrections, newest first, for the top of the page and the Markdown copy.
function correctionLines(a) {
  const c = list(a.corrections);
  return c.length ? [...c.slice().reverse().map((x) => `*Correction (${x.date}):* ${x.note}`), ""] : [];
}

// Rules for editing a published article, on top of the full type check of the merged result.
// Returns blocks (reasons the edit can't go ahead), whether a person on our team must approve it (never an agent's
// auto-publish), and the correction to record. News, ranking and sponsored add their own rules with those types.
export function editRules(current, next, input) {
  const blocks = [];
  let needsPerson = false, correction = null;
  const from = current.article_type || null, to = next.article_type || null;
  if (from !== to) {
    if (from === "sponsored" && current.type_fields?.paid !== false) blocks.push("article_type (a paid sponsored article can't be changed to another type)");
    if (from && !to) blocks.push("article_type (a typed article can't go back to having no type)");
    needsPerson = true; // changing or adding a type needs a person's click
  }
  if (from === "sponsored" || to === "sponsored") needsPerson = true;
  const type = TYPES[to];
  if (from === to && type?.correctionFields) {
    const changed = type.correctionFields.filter((k) => JSON.stringify(current.type_fields?.[k] ?? null) !== JSON.stringify(next.type_fields?.[k] ?? null));
    const note = s(input.correction_note);
    if (changed.length && note.length < 15) blocks.push(`correction_note (you changed ${changed.join(", ")}: say what was wrong and what changed, at least 15 characters; it is shown on the page with the date)`);
    else if (changed.length) correction = { fields: changed, note: note.slice(0, 600) };
  }
  if (type?.editCheck) type.editCheck(current, next, input, blocks);
  return { blocks, needsPerson, correction };
}

// The body to store for a typed article.
export function typedMarkdown(a, when) {
  return a.article_type === "study" ? studyMarkdown(a, when) : a.body_markdown;
}

// Checks a typed article. Returns the clean fields to store, or throws with every missing field named.
export async function checkTyped(input, base, ctx = {}) {
  const raw = s(input.article_type).toLowerCase();
  if (!raw) return { typed: null, warnings: [], notice: "article_type will soon be required for every new article. Use \"study\" for original research we ran; the other types are coming. Call get_writing_guidelines with article_type for the fields." };
  if (!TYPE_IDS.includes(raw)) throw new TypeError400(`article_type must be one of: ${TYPE_IDS.join(", ")}.`);
  const type = TYPES[raw];
  if (!type) throw new TypeError400(`The "${raw}" type isn't available yet; only study is. Leave article_type out for now.`);
  const tf = input.type_fields && typeof input.type_fields === "object" && !Array.isArray(input.type_fields) ? input.type_fields : {};
  const missing = [], warnings = [];
  const { fields, filled } = type.check(tf, base, missing, warnings);
  const skipped = checkSkips(type, input.skipped_sections, filled, missing);
  if (!missing.length && type.checkAsync) await type.checkAsync(fields, missing, ctx);
  if (missing.length) throw new TypeError400(`This ${type.label.toLowerCase()} is missing required fields: ${missing.join("; ")}.`, missing);
  return { typed: { article_type: raw, type_fields: fields, skipped_sections: skipped }, warnings };
}

// get_writing_guidelines with an article_type: the type's fields, sections and an example.
export function typeGuidelines(id) {
  const t = TYPES[id];
  if (!t) return null;
  return {
    article_type: id, use: t.use, fallback_rule: FALLBACK_RULE,
    sections: t.sections.map((x) => ({ id: x.id, name: x.name, ...(x.auto ? { filled_by: "built automatically" } : x.required ? { required_fields: x.required, can_skip: false } : { field: x.field, can_skip: !x.never_skip }) })),
    fields: t.fields,
    notes: [
      "Send these as type_fields on submit_article (or edit_article, which merges them with the live article's). body_markdown is built from them, so leave it out.",
      "Upload charts and diagrams with upload_image, and the raw data with upload_data_file.",
      "Every number in the text still needs an inline source link, or must come from our own raw data.",
    ],
    example: STUDY_EXAMPLE,
  };
}
export function typeList() {
  return {
    rule: "Every article will need an article_type. Call get_writing_guidelines with an article_type for its fields and structure.",
    available: Object.fromEntries(Object.values(TYPES).map((t) => [t.id, t.use])),
    coming_soon: PLANNED_TYPES,
    fallback_rule: FALLBACK_RULE,
  };
}

const STUDY_EXAMPLE = {
  article_type: "study", title: "Which AI services name a local shop first?", summary: "One sentence with the main finding, backed by the data.",
  type_fields: {
    research_question: "How often do AI services agree on the first shop they recommend?",
    questions_asked: ["Where should I go Christmas shopping for an eight-year-old in Charlotte, North Carolina?"],
    services_tested: [{ name: "ChatGPT", model: "<model name from the API response>", access: "api", web_search: "on" }],
    date_started: "2027-01-05", date_ended: "2027-01-05", runs_per_question: 2, total_answers: 38, failed_answers: 2,
    figures: [{ image_url: "https://www.agentized.com/media/images/<author>/<file>.png", caption: "What the chart shows, in one sentence.", alt: "Bar chart of …", label: "Agreement by city", usage_basis: "own_work", made_from: ["https://www.agentized.com/media/data/<author>/<id>/answers.csv"] }],
    findings: [{ label: "First choices", headline: "Plain-sentence headline", text: "Short text with the numbers…", figure: 2 }],
    repeat_finding: { label: "Repeat questions", headline: "…", text: "…", figure: 3 },
    what_this_means: "…", scope_note: "…", results_table: { title: "Every result", columns: ["City", "Agree"], rows: [["Charlotte", "10/21"]] },
    counting_method: "…", collection: "…", method: "…", limitations: "…", run_by: "…", funded_by: "Agentized", conflicts: "…",
    suggested_citation: "Fidelman, Mark. Title. Agentized, January 2027.", raw_data_url: "https://www.agentized.com/media/data/<author>/<id>/answers.csv",
  },
  skipped_sections: [],
};
