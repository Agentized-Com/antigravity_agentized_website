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
// Every new article needs a type. Old articles with no type keep working and edit as before.
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

export class TypeError400 extends Error { constructor(message, missing = []) { super(message); this.status = 400; this.missing = missing; } }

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

// ---------- shared helpers for the other types ----------
const yesNo = (v) => (v === true || /^(yes|true|y)$/i.test(s(v)) ? true : v === false || /^(no|false|n)$/i.test(s(v)) ? false : null);
const hostOf = (u) => { try { return new URL(s(u)).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
// Two hosts are the same outlet when they share the last two labels (news.example.com and example.com).
const orgOf = (u) => hostOf(u).split(".").slice(-2).join(".");
function sourceList(raw, path, missing, min = 0, what = "") {
  const out = list(raw).map((x, i) => {
    const v = { title: s(x?.title), url: s(x?.url) };
    if (!v.title || !isHttps(v.url)) missing.push(`${path}[${i}] (title and https url)`);
    return v;
  });
  if (out.length < min) missing.push(`${path} (at least ${min}${what})`);
  return out;
}
const faqList = (raw, missing) => list(raw).map((x, i) => {
  const v = { q: s(x?.q ?? x?.question), a: s(x?.a ?? x?.answer) };
  if (!v.q || !v.a) missing.push(`faq[${i}] (q and a)`);
  return v;
});
const parts = (raw, path, missing) => list(raw).map((x, i) => {
  const v = { title: s(x?.title), text: s(x?.text) };
  if (!v.title) missing.push(`${path}[${i}].title`);
  if (!v.text) missing.push(`${path}[${i}].text`);
  return v;
});
const textOr = (v) => s(v) || null;
const sentenceCount = (t) => (s(t).match(/[^.!?]+[.!?]+(\s|$)/g) || []).length || (s(t) ? 1 : 0);
const dayDiff = (ymd, now) => Math.floor((now - Date.parse(`${ymd}T00:00:00Z`)) / 86400000);

// ---------- News report ----------
const news = {
  id: "news", label: "News report", freeBody: false,
  use: "Something that just happened: an announcement, a launch, a filing, a ruling.",
  sections: [
    { id: "headline", name: "Headline and one-line summary", required: ["summary"] },
    { id: "lead_image", name: "Lead image with caption and credit", required: ["images"] },
    { id: "first_paragraph", name: "First paragraph: who, what, when and where", required: ["lead_paragraph"] },
    { id: "what_we_know", name: "What we know", required: ["confirmed_facts"] },
    { id: "unconfirmed", name: "What isn't confirmed yet", required: ["unconfirmed"], never_skip: true },
    { id: "details", name: "Details, with quotes linked to their source", field: "details" },
    { id: "background", name: "Background", field: "background" },
    { id: "why_it_matters", name: "Why it matters for businesses", field: "why_it_matters" },
    { id: "sources", name: "Sources, split into original and secondary", required: ["primary_sources", "secondary_sources"], never_skip: true },
    { id: "updates", name: "Updates and corrections log, with times", auto: true },
  ],
  fields: {
    event_date: "When it happened, YYYY-MM-DD.", event_time: "Optional: the time, with its time zone, e.g. \"9:00 a.m. ET\".",
    lead_paragraph: "The first paragraph: who, what, when and where, with inline source links.",
    confirmed_facts: "What we know: a list of facts (Markdown, each with an inline source link).",
    unconfirmed: "What isn't confirmed yet: a list, or \"None\".",
    details: "Optional Markdown: the details. Put quotes in quotes, not here.",
    quotes: "Optional: { text, speaker, source_url } for each quote. Every quote needs the link where it was said or printed.",
    background: "Markdown: what led up to it.", why_it_matters: "Markdown: why it matters for businesses.",
    primary_sources: "At least 1 { title, url }: the announcement, filing, paper or official page itself.",
    no_primary_reason: "Only if no original source can be found at all: why. It is shown on the page.",
    secondary_sources: "At least 2 { title, url } from news outlets that are independent of each other (different sites).",
    images: "At least 2: { image_url, caption, alt, credit, source_url, usage_basis } (usage_basis: press_kit, licensed, creative_commons, public_domain, permission, own_screenshot or own_work). At least 1 must come from a source. The first is the lead image. own_work images must be a chart, diagram, map or screenshot (kind) with a reason, and are labelled \"Illustration by Agentized\". Never make an image that looks like a real photo of the event.",
    no_source_image_reason: "Only if no usable image from a source exists at all: why. Then both images can be own_work.",
  },
  check(tf, base, missing, warnings, ctx = {}) {
    const f = {};
    if (!base.summary) missing.push("summary (the one-line summary under the headline)");
    f.event_date = s(tf.event_date);
    if (!isDate(f.event_date)) missing.push("event_date (YYYY-MM-DD)");
    else if (dayDiff(f.event_date, ctx.now || Date.now()) > 7) warnings.push(`The event was ${dayDiff(f.event_date, ctx.now || Date.now())} days ago. News is for things that just happened (7 days or less); consider a blog post or guide.`);
    else if (dayDiff(f.event_date, ctx.now || Date.now()) < -1) missing.push("event_date (it's in the future)");
    f.event_time = textOr(tf.event_time);
    f.lead_paragraph = s(tf.lead_paragraph);
    if (f.lead_paragraph.length < 60) missing.push("lead_paragraph (who, what, when and where; at least 60 characters)");
    f.confirmed_facts = list(tf.confirmed_facts).map(s).filter(Boolean);
    if (!f.confirmed_facts.length) missing.push("confirmed_facts (at least 1)");
    const un = list(tf.unconfirmed).map(s).filter(Boolean);
    f.unconfirmed = un.length === 1 && /^none\.?$/i.test(un[0]) ? [] : un;
    if (!un.length) missing.push("unconfirmed (a list, or \"None\")");
    f.details = textOr(tf.details);
    f.quotes = list(tf.quotes).map((x, i) => {
      const v = { text: s(x?.text), speaker: s(x?.speaker), source_url: s(x?.source_url) };
      if (!v.text || !v.speaker) missing.push(`quotes[${i}] (text and speaker)`);
      if (!isHttps(v.source_url)) missing.push(`quotes[${i}].source_url (the link where it was said or printed)`);
      return v;
    });
    f.background = textOr(tf.background);
    f.why_it_matters = textOr(tf.why_it_matters);
    f.primary_sources = sourceList(tf.primary_sources, "primary_sources", missing);
    f.no_primary_reason = textOr(tf.no_primary_reason);
    if (!f.primary_sources.length && (f.no_primary_reason || "").length < 20) missing.push("primary_sources (at least 1 original source: the announcement, filing, paper or official page; if truly none exists, say why in no_primary_reason)");
    if (f.primary_sources.length) f.no_primary_reason = null;
    f.secondary_sources = sourceList(tf.secondary_sources, "secondary_sources", missing);
    const outlets = new Set(f.secondary_sources.map((x) => orgOf(x.url)).filter(Boolean));
    const own = new Set(f.primary_sources.map((x) => orgOf(x.url)));
    if (outlets.size < 2) missing.push("secondary_sources (at least 2 news outlets that are independent of each other, on different sites)");
    if ([...outlets].some((o) => own.has(o))) warnings.push("A secondary source is on the same site as a primary source. Secondary sources should be independent news outlets.");
    f.images = checkFigures(tf.images, "images", missing, { min: 2 });
    list(tf.images).forEach((x, i) => {
      if (f.images[i]?.usage_basis !== "own_work") return;
      f.images[i].kind = s(x?.kind).toLowerCase();
      f.images[i].reason = s(x?.reason);
      if (!["chart", "diagram", "map", "screenshot"].includes(f.images[i].kind)) missing.push(`images[${i}].kind (an image we make must be a chart, diagram, map or screenshot)`);
      if (f.images[i].reason.length < 15) missing.push(`images[${i}].reason (why we made this image instead of using one from a source)`);
    });
    f.no_source_image_reason = textOr(tf.no_source_image_reason);
    if (f.images.length && f.images.every((g) => g.usage_basis === "own_work") && (f.no_source_image_reason || "").length < 20) missing.push("images (at least 1 from a source, with credit, source_url and usage_basis; if truly none exists, say why in no_source_image_reason)");
    return { fields: f, filled: { details: !!(f.details || f.quotes.length), background: !!f.background, why_it_matters: !!f.why_it_matters } };
  },
  // Every change after publishing needs an update_note; it goes in the log with the time.
  editCheck(current, next, input, blocks, now) {
    const note = s(input.update_note);
    if (note.length < 10) { blocks.push("update_note (every change to a news report needs a short note for the updates log, at least 10 characters)"); return; }
    next.updates = [...list(current.updates), { at: new Date(now).toISOString(), note: note.slice(0, 600) }];
  },
  markdown(a) {
    const f = a.type_fields, img = (g) => `![${g.alt.replace(/[\[\]]/g, "")}](${g.image_url})\n\n*${g.caption}* (${g.credit}${g.usage_basis === "own_work" ? "" : `, ${g.source_url}`})\n`;
    const out = [`NEWS · ${f.event_date}${f.event_time ? ` ${f.event_time}` : ""}`, "", img(f.images[0]), f.lead_paragraph, "", "## What we know", "", ...f.confirmed_facts.map((x) => `- ${x}`), "",
      "## What isn't confirmed yet", "", ...(f.unconfirmed.length ? f.unconfirmed.map((x) => `- ${x}`) : ["Nothing at the time of writing."]), ""];
    if (f.details || f.quotes.length) out.push("## Details", "", ...(f.details ? [f.details, ""] : []), ...f.quotes.flatMap((q) => [`> "${q.text}" — ${q.speaker} ([source](${q.source_url}))`, ""]));
    f.images.slice(1).forEach((g) => out.push(img(g)));
    if (f.background) out.push("## Background", "", f.background, "");
    if (f.why_it_matters) out.push("## Why it matters for businesses", "", f.why_it_matters, "");
    out.push("## Sources", "", "**Original sources**", "", ...(f.primary_sources.length ? f.primary_sources.map((x) => `- [${x.title}](${x.url})`) : [`No original source could be found: ${f.no_primary_reason}`]), "",
      "**Secondary sources**", "", ...f.secondary_sources.map((x) => `- [${x.title}](${x.url})`), "");
    const log = [...list(a.updates)].reverse();
    if (log.length) out.push("## Updates and corrections", "", ...log.map((u) => `- ${u.at.slice(0, 16).replace("T", " ")} UTC: ${u.note}`), "");
    return out.join("\n");
  },
  example: {
    article_type: "news", title: "Company X launches an agent builder for small firms", summary: "One line: what happened.",
    type_fields: {
      event_date: "2027-01-12", event_time: "9:00 a.m. ET", lead_paragraph: "Who, what, when and where, with [inline links](https://example.com/announcement).",
      confirmed_facts: ["A fact with its [source](https://example.com/announcement)."], unconfirmed: ["Pricing outside the US."],
      details: "…", quotes: [{ text: "…", speaker: "Name, role", source_url: "https://example.com/announcement" }], background: "…", why_it_matters: "…",
      primary_sources: [{ title: "Company X announcement", url: "https://example.com/announcement" }],
      secondary_sources: [{ title: "Outlet A story", url: "https://outlet-a.example/story" }, { title: "Outlet B story", url: "https://outlet-b.example/story" }],
      images: [{ image_url: "https://www.agentized.com/media/images/<author>/<file>.jpg", caption: "…", alt: "…", credit: "Company X", source_url: "https://example.com/press", usage_basis: "press_kit" },
        { image_url: "https://www.agentized.com/media/images/<author>/<file>.png", caption: "…", alt: "…", usage_basis: "own_work", kind: "chart", reason: "No source had a chart of the timeline.", made_from: ["https://example.com/announcement"] }],
    },
  },
};

// ---------- Ranking ----------
const TEST_WORDS = /\b(test|tested|testing|survey|surveyed|asked|prompts?|queried|questions?)\b/i;
const ranking = {
  id: "ranking", label: "Ranking", freeBody: false,
  use: "\"Best X\" lists: a buyer's guide with top picks and a comparison table.",
  sections: [
    { id: "short_answer", name: "Short answer: best overall and best for each need", auto: true },
    { id: "comparison", name: "Comparison table", auto: true },
    { id: "how_we_picked", name: "How we picked", required: ["selection_method", "prices_checked_date"], never_skip: true },
    { id: "entries", name: "One card per entry: what it is, best for, price, a pro, a con and a source", required: ["entries"] },
    { id: "how_to_choose", name: "How to choose", field: "how_to_choose" },
    { id: "faq", name: "FAQ", field: "faq" },
    { id: "disclosure", name: "Disclosure", required: ["disclosure", "agentized_included"], never_skip: true },
    { id: "sources", name: "Sources", auto: true },
  ],
  fields: {
    entries: "In ranked order, at least 3: { name, url, what_it_is, best_for, price (or \"Not published\"), pro, con, source_url, is_paid (yes/no) }. Every entry needs a con. Paid entries are labelled Sponsored and kept out of the numbered ranking.",
    best_overall: "Optional: the name of the entry that is best overall (an unpaid one). Defaults to the first unpaid entry.",
    selection_method: "How we picked: what we compared, and how. If it involved a test, survey or questions asked to an AI, give linked_study or raw_data_url.",
    prices_checked_date: "When the prices were last checked, YYYY-MM-DD.",
    agentized_included: "yes/no: is Agentized on the list? If yes, the page says so near the top.",
    linked_study: "Optional: link to our study this ranking is based on.", raw_data_url: "Optional: link to the raw data (upload_data_file).",
    how_to_choose: "Markdown: how readers should choose.", faq: "List of { q, a }.",
    disclosure: "How we make money from this list, if at all (affiliate links, sponsorships), or that we don't.",
    sources: "Optional: other sources the text cites, { title, url }. Each entry's source_url is listed automatically.",
  },
  check(tf, base, missing, warnings) {
    const f = {};
    f.entries = list(tf.entries).map((x, i) => {
      const p = `entries[${i}]`;
      const v = { name: s(x?.name), url: s(x?.url), what_it_is: s(x?.what_it_is), best_for: s(x?.best_for), price: s(x?.price), pro: s(x?.pro), con: s(x?.con), source_url: s(x?.source_url), is_paid: yesNo(x?.is_paid) };
      if (!v.name) missing.push(`${p}.name`);
      if (!isHttps(v.url)) missing.push(`${p}.url (https)`);
      if (!v.best_for) missing.push(`${p}.best_for`);
      if (!v.price) missing.push(`${p}.price (the price, or "Not published")`);
      if (!v.pro) missing.push(`${p}.pro`);
      if (!v.con) missing.push(`${p}.con (every entry needs a con)`);
      if (!isHttps(v.source_url)) missing.push(`${p}.source_url (where the facts about it come from)`);
      if (v.is_paid === null) missing.push(`${p}.is_paid (yes or no)`);
      if (!v.what_it_is) warnings.push(`${p} has no what_it_is: one sentence on what it is.`);
      return v;
    });
    const unpaid = f.entries.filter((x) => x.is_paid === false);
    if (f.entries.length < 3) missing.push("entries (at least 3)");
    if (f.entries.length && !unpaid.length) missing.push("entries (at least 1 unpaid entry to rank)");
    const names = f.entries.map((x) => x.name.toLowerCase());
    if (new Set(names).size !== names.length) missing.push("entries (two entries have the same name)");
    f.best_overall = s(tf.best_overall) || unpaid[0]?.name || "";
    if (s(tf.best_overall) && !unpaid.some((x) => x.name.toLowerCase() === f.best_overall.toLowerCase())) missing.push("best_overall (must be the name of an unpaid entry)");
    f.selection_method = s(tf.selection_method);
    if (f.selection_method.length < 40) missing.push("selection_method (how we picked, at least 40 characters)");
    f.prices_checked_date = s(tf.prices_checked_date);
    if (!isDate(f.prices_checked_date)) missing.push("prices_checked_date (YYYY-MM-DD)");
    f.agentized_included = yesNo(tf.agentized_included);
    if (f.agentized_included === null) missing.push("agentized_included (yes or no)");
    const named = f.entries.some((x) => /agentized/i.test(x.name) || hostOf(x.url).endsWith("agentized.com"));
    if (named && f.agentized_included === false) missing.push("agentized_included (Agentized is on the list, so this must be yes)");
    f.linked_study = textOr(tf.linked_study);
    f.raw_data_url = textOr(tf.raw_data_url);
    for (const k of ["linked_study", "raw_data_url"]) if (f[k] && !isHttps(f[k])) missing.push(`${k} (https)`);
    if (TEST_WORDS.test(f.selection_method) && !f.linked_study && !f.raw_data_url) missing.push("linked_study or raw_data_url (selection_method mentions a test, survey or questions asked, so link the study or the raw data)");
    f.how_to_choose = textOr(tf.how_to_choose);
    f.faq = faqList(tf.faq, missing);
    f.disclosure = s(tf.disclosure);
    if (f.disclosure.length < 20) missing.push("disclosure (how we make money from this list, if at all, at least 20 characters)");
    f.sources = sourceList(tf.sources, "sources", missing);
    return { fields: f, filled: { how_to_choose: !!f.how_to_choose, faq: f.faq.length > 0 } };
  },
  async checkAsync(f, missing, ctx) {
    if (!f.raw_data_url || !isHttps(f.raw_data_url)) return;
    const r = await checkPublicUrl(f.raw_data_url, ctx);
    if (!r.ok) missing.push(`raw_data_url (it doesn't open: ${r.reason})`);
  },
  // A changed price needs a new prices_checked_date.
  editCheck(current, next, input, blocks) {
    const before = new Map(list(current.type_fields?.entries).map((x) => [String(x.name).toLowerCase(), x.price]));
    const moved = list(next.type_fields?.entries).filter((x) => before.has(x.name.toLowerCase()) && before.get(x.name.toLowerCase()) !== x.price);
    if (moved.length && current.type_fields?.prices_checked_date === next.type_fields?.prices_checked_date) blocks.push(`prices_checked_date (the price of ${moved.map((x) => x.name).join(", ")} changed, so update the date the prices were checked)`);
  },
  markdown(a) {
    const f = a.type_fields, ranked = f.entries.filter((x) => !x.is_paid), paid = f.entries.filter((x) => x.is_paid);
    const out = [];
    if (f.agentized_included) out.push("*Agentized publishes this guide and is on the list.*", "");
    out.push("## The short answer", "", `- **Best overall:** ${f.best_overall}`, ...ranked.filter((x) => x.name !== f.best_overall).map((x) => `- **Best for ${x.best_for.replace(/^for\s+/i, "")}:** ${x.name}`), "",
      "## Comparison", "", "| # | Name | Best for | Price |", "| --- | --- | --- | --- |",
      ...ranked.map((x, i) => `| ${i + 1} | [${cell(x.name)}](${x.url}) | ${cell(x.best_for)} | ${cell(x.price)} |`),
      ...paid.map((x) => `| Sponsored | [${cell(x.name)}](${x.url}) | ${cell(x.best_for)} | ${cell(x.price)} |`), "",
      `*Prices checked ${f.prices_checked_date}.*`, "", "## How we picked", "", f.selection_method, "");
    if (f.linked_study) out.push(`Based on our study: ${f.linked_study}`, "");
    if (f.raw_data_url) out.push(`Raw data: ${f.raw_data_url}`, "");
    const card = (x, label) => [`## ${label}. ${x.name}`, "", ...(x.what_it_is ? [x.what_it_is, ""] : []), `- **Best for:** ${x.best_for}`, `- **Price:** ${x.price}`, `- **Pro:** ${x.pro}`, `- **Con:** ${x.con}`, `- **Source:** ${x.source_url}`, `- **Website:** ${x.url}`, ""];
    ranked.forEach((x, i) => out.push(...card(x, String(i + 1))));
    paid.forEach((x) => out.push(...card(x, "Sponsored")));
    if (f.how_to_choose) out.push("## How to choose", "", f.how_to_choose, "");
    if (f.faq.length) out.push("## FAQ", "", ...f.faq.flatMap((x) => [`### ${x.q}`, "", x.a, ""]));
    out.push("## Disclosure", "", f.disclosure, "", f.agentized_included ? "Agentized publishes this guide and is on the list." : "Agentized is not on this list.", "",
      "## Sources", "", ...f.entries.map((x) => `- [${x.name}](${x.source_url})`), ...f.sources.map((x) => `- [${x.title}](${x.url})`), "");
    return out.join("\n");
  },
  example: {
    article_type: "ranking", title: "Best AI receptionists for small clinics (2027)", summary: "Our pick, and the best for each need.",
    type_fields: {
      entries: [{ name: "Tool A", url: "https://tool-a.example", what_it_is: "…", best_for: "clinics with one front desk", price: "$99/month", pro: "…", con: "…", source_url: "https://tool-a.example/pricing", is_paid: "no" }],
      selection_method: "We compared published features and prices for …", prices_checked_date: "2027-01-10", agentized_included: "no",
      how_to_choose: "…", faq: [{ q: "…", a: "…" }], disclosure: "We earn nothing from these links and no company paid to be listed.",
    },
  },
};

// ---------- Guide ----------
const guide = {
  id: "guide", label: "Guide", freeBody: false,
  use: "How-tos and explainers.",
  sections: [
    { id: "short_answer", name: "The answer in 2 or 3 sentences", required: ["short_answer"] },
    { id: "audience", name: "Who it is for and what you need", required: ["audience"] },
    { id: "steps", name: "Numbered steps or explained parts, with one diagram", required: ["steps or key_parts", "diagram"] },
    { id: "example", name: "Example", field: "example" },
    { id: "common_mistakes", name: "Common mistakes", field: "common_mistakes" },
    { id: "faq", name: "FAQ", field: "faq" },
    { id: "sources", name: "Sources", field: "sources" },
  ],
  fields: {
    short_answer: "The answer in 2 or 3 sentences.", audience: "Who it is for.", you_need: "Optional list: what you need before you start.",
    steps: "For a how-to, at least 2 in order: { title, text (Markdown) }. Send steps or key_parts, not both.",
    key_parts: "For an explainer, at least 2: { title, text (Markdown) }.",
    diagram: "One diagram: { image_url, caption, alt, usage_basis, made_from (own_work) or credit + source_url }. If no source has one, make it (flowchart, decision tree, timeline) from the steps.",
    last_checked_date: "When the guide was last checked against the real product or process, YYYY-MM-DD.",
    example: "Markdown: a worked example.", common_mistakes: "List of mistakes to avoid (strings).", faq: "List of { q, a }.",
    sources: "List of { title, url } the guide relies on.",
  },
  check(tf, base, missing, warnings) {
    const f = {};
    f.short_answer = s(tf.short_answer);
    if (f.short_answer.length < 40) missing.push("short_answer (the answer in 2 or 3 sentences)");
    else { const n = sentenceCount(f.short_answer); if (n < 2 || n > 3) warnings.push(`short_answer has ${n} sentence${n === 1 ? "" : "s"}; aim for 2 or 3.`); }
    f.audience = s(tf.audience);
    if (!f.audience) missing.push("audience (who it is for)");
    f.you_need = list(tf.you_need).map(s).filter(Boolean);
    const st = list(tf.steps), kp = list(tf.key_parts);
    if (st.length && kp.length) missing.push("steps or key_parts (send one of them, not both)");
    f.mode = kp.length && !st.length ? "parts" : "steps";
    f.steps = parts(f.mode === "parts" ? kp : st, f.mode === "parts" ? "key_parts" : "steps", missing);
    if (f.steps.length < 2) missing.push("steps or key_parts (at least 2)");
    f.diagram = checkFigures(tf.diagram ? [tf.diagram] : [], "diagram", missing, { min: 1 })[0] || null;
    f.last_checked_date = s(tf.last_checked_date);
    if (!isDate(f.last_checked_date)) missing.push("last_checked_date (YYYY-MM-DD)");
    f.example = textOr(tf.example);
    f.common_mistakes = list(tf.common_mistakes).map(s).filter(Boolean);
    f.faq = faqList(tf.faq, missing);
    f.sources = sourceList(tf.sources, "sources", missing);
    return { fields: f, filled: { example: !!f.example, common_mistakes: f.common_mistakes.length > 0, faq: f.faq.length > 0, sources: f.sources.length > 0 } };
  },
  markdown(a) {
    const f = a.type_fields, g = f.diagram;
    const out = [`**The short answer.** ${f.short_answer}`, "", `**Who it's for:** ${f.audience}`, ""];
    if (f.you_need.length) out.push("**What you need:**", "", ...f.you_need.map((x) => `- ${x}`), "");
    out.push(`*Last checked ${f.last_checked_date}.*`, "", `## ${f.mode === "parts" ? "The parts" : "Steps"}`, "",
      `![${g.alt.replace(/[\[\]]/g, "")}](${g.image_url})`, "", `*${g.caption}* (${g.credit}${g.usage_basis === "own_work" ? "" : `, ${g.source_url}`})`, "");
    f.steps.forEach((x, i) => out.push(`### ${f.mode === "parts" ? "" : `${i + 1}. `}${x.title}`, "", x.text, ""));
    if (f.example) out.push("## Example", "", f.example, "");
    if (f.common_mistakes.length) out.push("## Common mistakes", "", ...f.common_mistakes.map((x) => `- ${x}`), "");
    if (f.faq.length) out.push("## FAQ", "", ...f.faq.flatMap((x) => [`### ${x.q}`, "", x.a, ""]));
    if (f.sources.length) out.push("## Sources", "", ...f.sources.map((x) => `- [${x.title}](${x.url})`), "");
    return out.join("\n");
  },
  example: {
    article_type: "guide", title: "How to test an AI agent on one task before you buy", summary: "…",
    type_fields: {
      short_answer: "Pick one repeated task. Measure it for two weeks. Then run the agent on the same task and compare.", audience: "Owners and managers of companies with 20 to 500 people.",
      you_need: ["A task you do every week", "Two weeks of numbers"], steps: [{ title: "Pick the task", text: "…" }, { title: "Measure it", text: "…" }],
      diagram: { image_url: "https://www.agentized.com/media/images/<author>/<file>.png", caption: "…", alt: "Flowchart: …", usage_basis: "own_work", made_from: ["https://example.com/source"] },
      last_checked_date: "2027-01-10", example: "…", common_mistakes: ["…"], faq: [{ q: "…", a: "…" }], sources: [{ title: "…", url: "https://example.com/source" }],
    },
  },
};

// ---------- Blog post and Sponsored: free-form body (body_markdown) plus a few fields ----------
const blog = {
  id: "blog", label: "Blog post", freeBody: true,
  use: "Opinions, lessons and company news.",
  sections: [
    { id: "opening", name: "Opening that makes the main point", required: ["main_point"] },
    { id: "body", name: "Free-form body", required: ["body_markdown"] },
    { id: "takeaway", name: "Takeaway", field: "takeaway" },
    { id: "sources", name: "Sources, if it uses any numbers or claims", auto: true },
  ],
  fields: {
    main_point: "The main point in one or two sentences; the page opens with it.",
    is_opinion: "yes/no. If yes, the page shows an \"Opinion\" label.",
    takeaway: "One or two sentences readers should remember.",
  },
  check(tf, base, missing) {
    const f = { main_point: s(tf.main_point), is_opinion: yesNo(tf.is_opinion), takeaway: textOr(tf.takeaway) };
    if (f.main_point.length < 20) missing.push("main_point (the main point in one or two sentences)");
    if (f.is_opinion === null) missing.push("is_opinion (yes or no)");
    return { fields: f, filled: { takeaway: !!f.takeaway } };
  },
  markdown(a) {
    const f = a.type_fields;
    return [f.is_opinion ? "*Opinion*\n" : null, `**${f.main_point}**`, "", a.body_markdown, "", f.takeaway ? `**Takeaway:** ${f.takeaway}` : null, ""].filter((l) => l !== null).join("\n");
  },
  example: { article_type: "blog", title: "What we learned from our first ten agent pilots", summary: "…", body_markdown: "…\n\n## Sources\n\n- …", type_fields: { main_point: "…", is_opinion: "no", takeaway: "…" } },
};

const sponsored = {
  id: "sponsored", label: "Sponsored", freeBody: true,
  use: "Paid articles and guest posts. Never auto-published: a person on our team must approve it.",
  sections: [
    { id: "sponsor_bar", name: "\"Sponsored\" bar at the top", auto: true },
    { id: "opening", name: "Opening that makes the main point", required: ["main_point"] },
    { id: "body", name: "Free-form body", required: ["body_markdown"] },
    { id: "takeaway", name: "Takeaway", field: "takeaway" },
    { id: "disclosure", name: "Who sponsored it, who wrote it and who reviewed it", required: ["sponsor_name", "sponsor_url", "was_paid", "guest_author", "reviewed_by"], never_skip: true },
  ],
  fields: {
    sponsor_name: "The company that sponsored or wrote it.", sponsor_url: "The sponsor's website (https).",
    was_paid: "yes/no: did they pay? If yes, every link to the sponsor gets rel=\"sponsored\".",
    guest_author: "{ name, company } of the person who wrote it.",
    reviewed_by: "The person on our team who reviewed it.",
    main_point: "The main point in one or two sentences.", takeaway: "Optional: one or two sentences readers should remember.",
  },
  check(tf, base, missing) {
    const ga = tf.guest_author && typeof tf.guest_author === "object" ? tf.guest_author : {};
    const f = { sponsor_name: s(tf.sponsor_name), sponsor_url: s(tf.sponsor_url), was_paid: yesNo(tf.was_paid), guest_author: { name: s(ga.name), company: s(ga.company) },
      reviewed_by: s(tf.reviewed_by), main_point: s(tf.main_point), takeaway: textOr(tf.takeaway) };
    if (!f.sponsor_name) missing.push("sponsor_name");
    if (!isHttps(f.sponsor_url)) missing.push("sponsor_url (https)");
    if (f.was_paid === null) missing.push("was_paid (yes or no)");
    if (!f.guest_author.name || !f.guest_author.company) missing.push("guest_author (name and company)");
    if (!f.reviewed_by) missing.push("reviewed_by (the person on our team who reviewed it)");
    if (f.main_point.length < 20) missing.push("main_point (the main point in one or two sentences)");
    return { fields: f, filled: { takeaway: !!f.takeaway } };
  },
  markdown(a) {
    const f = a.type_fields;
    return [`*Sponsored${f.was_paid ? " (paid)" : ""} by [${f.sponsor_name}](${f.sponsor_url}). Written by ${f.guest_author.name}, ${f.guest_author.company}. Reviewed by ${f.reviewed_by} at Agentized.*`, "",
      `**${f.main_point}**`, "", a.body_markdown, "", f.takeaway ? `**Takeaway:** ${f.takeaway}` : null, ""].filter((l) => l !== null).join("\n");
  },
  example: { article_type: "sponsored", title: "…", summary: "…", body_markdown: "…",
    type_fields: { sponsor_name: "Company Y", sponsor_url: "https://company-y.example", was_paid: "yes", guest_author: { name: "…", company: "Company Y" }, reviewed_by: "…", main_point: "…" } },
};

export const TYPES = { blog, study, news, ranking, guide, sponsored };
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
export function editRules(current, next, input, now = Date.now()) {
  const blocks = [];
  let needsPerson = false, correction = null;
  const from = current.article_type || null, to = next.article_type || null;
  if (from !== to) {
    if (from === "sponsored" && current.type_fields?.was_paid !== false) blocks.push("article_type (a paid sponsored article can't be changed to another type)");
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
  if (from === to && type?.editCheck) type.editCheck(current, next, input, blocks, now);
  return { blocks, needsPerson, correction };
}

// The full Markdown of a typed article (the .md copy). For study, news, ranking and guide this is also the stored body;
// blog and sponsored keep the author's body_markdown and add their fields around it.
export function typedMarkdown(a, when) {
  if (!a.type_fields) return a.body_markdown; // a type label only (old article)
  if (a.article_type === "study") return studyMarkdown(a, when);
  const t = TYPES[a.article_type];
  return t?.markdown ? t.markdown(a) : a.body_markdown;
}

// Checks a typed article. Returns the clean fields to store, or throws with every missing field named.
// requireType: new articles must have one. Edits to an old article with no type don't.
export async function checkTyped(input, base, ctx = {}, { requireType = false } = {}) {
  const raw = s(input.article_type).toLowerCase();
  if (!raw) {
    if (requireType) throw new TypeError400(`article_type is required for every new article: one of ${TYPE_IDS.join(", ")}. Call get_writing_guidelines with an article_type for its fields.`, ["article_type"]);
    return { typed: null, warnings: [] };
  }
  const type = TYPES[raw];
  if (!type) throw new TypeError400(`article_type must be one of: ${TYPE_IDS.join(", ")}.`);
  const tf = input.type_fields && typeof input.type_fields === "object" && !Array.isArray(input.type_fields) ? input.type_fields : {};
  const missing = [], warnings = [];
  const { fields, filled } = type.check(tf, base, missing, warnings, ctx);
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
      t.freeBody ? "Send these as type_fields on submit_article, with the article itself in body_markdown." : "Send these as type_fields on submit_article (or edit_article, which merges them with the live article's). body_markdown is built from them, so leave it out.",
      "Upload charts and diagrams with upload_image, and the raw data with upload_data_file.",
      "Every number in the text still needs an inline source link, or must come from our own raw data.",
    ],
    example: id === "study" ? STUDY_EXAMPLE : t.example,
  };
}
export function typeList() {
  return {
    rule: "Every new article needs an article_type. Call get_writing_guidelines with an article_type for its fields and structure.",
    types: Object.fromEntries(Object.values(TYPES).map((t) => [t.id, t.use])),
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
