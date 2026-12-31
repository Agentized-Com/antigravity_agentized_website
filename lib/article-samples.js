// One sample article per type, to check each layout. Shown only to signed-in dashboard users at
// /api/article-page?sample=<type>, marked noindex, never stored and never published. The numbers are made up, and the
// page says so at the top.
const svg = (w, h, body) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" font-family="Archivo, Arial, sans-serif">${body}</svg>`)}`;

// Horizontal bars: rows of [label, value], max 100.
function bars(rows, { dark = false, unit = "%" } = {}) {
  const W = 760, rowH = 34, H = rows.length * rowH + 30, L = 170, max = 100;
  const ink = dark ? "#F8F7F1" : "#152219", faint = dark ? "rgba(248,247,241,.25)" : "rgba(21,34,25,.12)", bar = dark ? "#7BD3A6" : "#17402C";
  let b = `<line x1="${L}" x2="${L}" y1="6" y2="${H - 20}" stroke="${faint}"/>`;
  rows.forEach(([label, v], i) => {
    const y = 10 + i * rowH, w = ((W - L - 70) * v) / max;
    b += `<text x="${L - 12}" y="${y + 17}" text-anchor="end" font-size="14" fill="${ink}">${label}</text><rect x="${L}" y="${y + 4}" width="${w}" height="18" rx="3" fill="${bar}"/><text x="${L + w + 8}" y="${y + 18}" font-size="13" font-weight="700" fill="${ink}">${v}${unit}</text>`;
  });
  return svg(W, H, b);
}
// Dot grid: n dots, the first k filled.
function dots(k, n, cols = 14) {
  const r = 11, gap = 30, rows = Math.ceil(n / cols), W = cols * gap + 10, H = rows * gap + 10;
  let b = "";
  for (let i = 0; i < n; i++) b += `<circle cx="${20 + (i % cols) * gap}" cy="${20 + Math.floor(i / cols) * gap}" r="${r}" fill="${i < k ? "#17402C" : "#DDEEE2"}"/>`;
  return svg(W, H, b);
}

const study = {
  slug: "sample-study", title: "Which AI assistants name the same consulting firm first?", author: { first_name: "Mark", name: "Mark Fidelman" },
  published_at: "2027-01-15T15:00:00.000Z",
  summary: "Asked the same buyer question, four AI assistants agreed on the first firm to call in 9 of 25 cases. Rephrase the question slightly and agreement fell to 4.",
  tags: ["sample"], article_type: "study", skipped_sections: [],
  type_fields: {
    research_question: "When a buyer asks an AI assistant which AI consulting firm to call, do the assistants agree on the first name?",
    questions_asked: ["Which AI consulting firm should a mid-size manufacturer call first?", "I run a mid-size manufacturer. Who should I call first about AI agents?"],
    services_tested: [
      { name: "ChatGPT", model: "Sample model A", access: "api", web_search: "on" }, { name: "Claude", model: "Sample model B", access: "api", web_search: "on" },
      { name: "Gemini", model: "Sample model C", access: "api", web_search: "off" }, { name: "Perplexity", model: "Sample model D", access: "api", web_search: "on" },
    ],
    date_started: "2027-01-05", date_ended: "2027-01-06", runs_per_question: 3, total_answers: 22, failed_answers: 2,
    stats: null,
    figures: [
      { image_url: bars([["ChatGPT", 72], ["Claude", 64], ["Gemini", 41], ["Perplexity", 58]], { dark: true }), caption: "Share of answers where each assistant's first firm matched at least one other assistant. Sample numbers.", alt: "Bar chart: ChatGPT 72%, Claude 64%, Gemini 41%, Perplexity 58%.", label: "Agreement by assistant", usage_basis: "own_work", credit: "Illustration by Agentized", source_url: "", made_from: ["https://www.agentized.com/media/data/mark/00000000-0000-0000-0000-000000000000/sample.csv"] },
      { image_url: bars([["Original", 36], ["Rephrased", 16]]), caption: "Cases where all four assistants named the same first firm, by wording. Sample numbers.", alt: "Bar chart: original wording 36%, rephrased 16%.", label: "Agreement by wording", usage_basis: "own_work", credit: "Illustration by Agentized", source_url: "", made_from: ["https://www.agentized.com/media/data/mark/00000000-0000-0000-0000-000000000000/sample.csv"] },
      { image_url: dots(11, 25, 13), caption: "Each dot is one question asked twice to the same assistant. Filled: the first firm changed. Sample numbers.", alt: "Dot grid: 11 of 25 filled.", label: "Asked again", usage_basis: "own_work", credit: "Illustration by Agentized", source_url: "", made_from: ["https://www.agentized.com/media/data/mark/00000000-0000-0000-0000-000000000000/sample.csv"] },
    ],
    findings: [
      { label: "First choices", headline: "One question, nine matches out of 25", text: "This is sample text that shows where a finding goes. Each finding has a small label, a plain headline, short text with the numbers, and usually one figure built from the raw data.\n\n> Which AI consulting firm should a mid-size manufacturer call first?\n\nA pull quote like the one above shows the exact question.", figure: 2 },
    ],
    repeat_finding: { label: "Repeat questions", headline: "Ask again without changing a word", text: "Sample text. When the same question went to the same assistant a second time, the first firm changed in 11 of 25 cases. This section exists because a single answer can't show how stable an assistant is.", figure: 3 },
    what_this_means: "Sample text. This section says what readers should take from the findings, and what they shouldn't. Keep it to what the data supports.",
    scope_note: "Sample scope. We recorded which firm each assistant named first. We did not check whether any firm is good.",
    results_table: { title: "Every result", columns: ["Assistant", "Answers", "First firm matched", "Changed on repeat"], rows: [["ChatGPT", "6/6", "4/6", "2/6"], ["Claude", "6/6", "4/6", "3/6"], ["Gemini", "5/6", "2/5", "3/5"], ["Perplexity", "5/6", "3/5", "3/5"]], note: "Sample numbers. Denominators count answers received." },
    counting_method: "Sample text. A **match** is two assistants naming the same firm first in the same run. We grouped spelling variants and parent companies. A **change** is a different first firm for the same assistant and question.",
    collection: "Sample text. Two requests to Gemini and Perplexity returned errors after three retries, so they count as failed. Nothing else was excluded.",
    method: "Sample text: the study design, how the questions and services were chosen, and when the data was collected.",
    limitations: "Sample text: 25 cases can't represent every buyer question. API answers can differ from what a person sees in the app.",
    run_by: "Sample: the person who ran it, and their role.", funded_by: "Agentized", conflicts: "Agentized sells AI consulting and is one of the firms that could be named. Sample text.",
    suggested_citation: "Fidelman, Mark. Which AI assistants name the same consulting firm first? Agentized, January 2027. Sample citation.",
    raw_data_url: "https://www.agentized.com/media/data/mark/00000000-0000-0000-0000-000000000000/sample.csv",
    sources: [],
  },
};

// A flat illustration placeholder for sample images: a labelled panel, clearly not a photo.
function panel(label, { w = 1200, h = 640, dark = true } = {}) {
  const bg = dark ? "#0E2A1D" : "#F8F7F1", ink = dark ? "#7BD3A6" : "#17402C";
  return svg(w, h, `<rect width="${w}" height="${h}" fill="${bg}"/><rect x="40" y="40" width="${w - 80}" height="${h - 80}" fill="none" stroke="${ink}" stroke-width="2" stroke-dasharray="10 8"/><text x="${w / 2}" y="${h / 2 + 10}" text-anchor="middle" font-size="34" fill="${ink}">${label}</text>`);
}
// A simple flowchart for the guide sample.
function flow(steps) {
  const W = 900, bw = 190, gap = (W - 40 - steps.length * bw) / Math.max(1, steps.length - 1);
  let b = "";
  steps.forEach((t, i) => {
    const x = 20 + i * (bw + gap);
    b += `<rect x="${x}" y="40" width="${bw}" height="70" rx="8" fill="#DDEEE2" stroke="#17402C"/><text x="${x + bw / 2}" y="82" text-anchor="middle" font-size="16" fill="#152219">${i + 1}. ${t}</text>`;
    if (i < steps.length - 1) b += `<line x1="${x + bw}" y1="75" x2="${x + bw + gap - 6}" y2="75" stroke="#17402C" stroke-width="2"/><path d="M${x + bw + gap - 6} 69 l8 6 -8 6z" fill="#17402C"/>`;
  });
  return svg(W, 150, b);
}
const author = { first_name: "Mark", name: "Mark Fidelman" }, when = "2027-01-15T15:00:00.000Z";
const ex = (p) => `https://example.com/${p}`;

const news = {
  slug: "sample-news", title: "Sample: a software company launches an agent builder for small firms", author, published_at: when, tags: ["sample"],
  summary: "Sample one-line summary: what happened, in one sentence.", article_type: "news", skipped_sections: [],
  updates: [{ at: "2027-01-15T18:30:00.000Z", note: "Sample update: added the company's answer on pricing." }],
  type_fields: {
    event_date: "2027-01-15", event_time: "9:00 a.m. ET",
    lead_paragraph: "Sample text. The first paragraph says who did what, when and where, with a link to the [original announcement](https://example.com/announcement).",
    confirmed_facts: ["Sample fact, with its [source](https://example.com/announcement).", "Another sample fact, with its [source](https://example.com/filing)."],
    unconfirmed: ["Sample: pricing outside the US.", "Sample: when it reaches other countries."],
    details: "Sample text with the details. Quotes go below, each linked to where it was said.",
    quotes: [{ text: "Sample quote from the announcement.", speaker: "Sample Name, chief executive", source_url: ex("announcement") }],
    background: "Sample text on what led up to it.", why_it_matters: "Sample text on why it matters for businesses.",
    primary_sources: [{ title: "Sample company announcement", url: ex("announcement") }],
    secondary_sources: [{ title: "Sample story from outlet A", url: "https://outlet-a.example/story" }, { title: "Sample story from outlet B", url: "https://outlet-b.example/story" }],
    images: [
      { image_url: panel("Lead image from a press kit"), caption: "Sample caption for the lead image.", alt: "Sample placeholder panel.", credit: "Sample Company press kit", source_url: ex("press"), usage_basis: "press_kit" },
      { image_url: panel("Chart made by Agentized", { dark: false, h: 420 }), caption: "Sample chart we made from the announcement.", alt: "Sample chart placeholder.", credit: "Illustration by Agentized", usage_basis: "own_work", kind: "chart", reason: "No source had a chart.", made_from: [ex("announcement")] },
    ],
  },
};

const ranking = {
  slug: "sample-ranking", title: "Sample: best AI receptionists for small clinics", author, published_at: when, tags: ["sample"],
  summary: "Sample summary: our pick, and the best for each need.", article_type: "ranking", skipped_sections: [],
  type_fields: {
    entries: [
      { name: "Sample Tool A", url: ex("a"), what_it_is: "Sample: what it is, in one sentence.", best_for: "clinics with one front desk", price: "$99/month (sample)", pro: "Sample pro.", con: "Sample con.", source_url: ex("a/pricing"), is_paid: false },
      { name: "Sample Tool B", url: ex("b"), what_it_is: "Sample: what it is.", best_for: "clinics with several locations", price: "Not published", pro: "Sample pro.", con: "Sample con.", source_url: ex("b/features"), is_paid: false },
      { name: "Sample Tool C", url: ex("c"), what_it_is: "Sample: what it is.", best_for: "the lowest price", price: "$29/month (sample)", pro: "Sample pro.", con: "Sample con.", source_url: ex("c/pricing"), is_paid: false },
      { name: "Sample Sponsor D", url: ex("d"), what_it_is: "Sample: a paid entry. It is labelled and kept out of the ranking.", best_for: "sample need", price: "$49/month (sample)", pro: "Sample pro.", con: "Sample con.", source_url: ex("d/pricing"), is_paid: true },
    ],
    best_overall: "Sample Tool A", selection_method: "Sample text: what we compared (published features, prices and reviews) and how we weighed them.",
    prices_checked_date: "2027-01-14", agentized_included: false, linked_study: null, raw_data_url: null,
    how_to_choose: "Sample text on how to choose.", faq: [{ q: "Sample question?", a: "Sample answer." }],
    disclosure: "Sample: no company paid to be ranked. Sample Sponsor D paid to be listed and is marked Sponsored.", sources: [],
  },
};

const guide = {
  slug: "sample-guide", title: "Sample: how to test an AI agent on one task before you buy", author, published_at: when, tags: ["sample"],
  summary: "Sample summary of the guide.", article_type: "guide", skipped_sections: [],
  type_fields: {
    short_answer: "Sample answer. Pick one repeated task and measure it for two weeks. Then run the agent on the same task and compare.",
    audience: "Sample: owners and managers of companies with 20 to 500 people.", you_need: ["Sample: a task you do every week", "Sample: two weeks of numbers"], mode: "steps",
    steps: [{ title: "Pick the task", text: "Sample text for step one." }, { title: "Measure it", text: "Sample text for step two." }, { title: "Run the agent", text: "Sample text for step three." }, { title: "Compare", text: "Sample text for step four." }],
    diagram: { image_url: flow(["Pick", "Measure", "Run", "Compare"]), caption: "Sample diagram of the four steps.", alt: "Flowchart: pick, measure, run, compare.", credit: "Illustration by Agentized", usage_basis: "own_work", made_from: [ex("source")] },
    last_checked_date: "2027-01-14", example: "Sample worked example.", common_mistakes: ["Sample mistake one.", "Sample mistake two."],
    faq: [{ q: "Sample question?", a: "Sample answer." }], sources: [{ title: "Sample source", url: ex("source") }],
  },
};

const blog = {
  slug: "sample-blog", title: "Sample: what we learned from our first agent pilots", author, published_at: when, tags: ["sample"],
  summary: "Sample summary.", article_type: "blog", skipped_sections: [],
  body_markdown: "Sample body text. A blog post is free-form: the author's own lessons and opinions, in a narrow column.\n\n## A sample heading\n\nMore sample text.\n\n## Sources\n\n- [Sample source](https://example.com/source)",
  type_fields: { main_point: "Sample main point: the one thing the post argues, in a sentence or two.", is_opinion: true, takeaway: "Sample takeaway readers should remember." },
};

const sponsored = {
  slug: "sample-sponsored", title: "Sample: a guest post from a partner company", author, published_at: when, tags: ["sample"],
  summary: "Sample summary.", article_type: "sponsored", skipped_sections: [],
  body_markdown: "Sample body text from the guest author. Links to the sponsor, like [their site](https://sponsor.example/product), get rel=\"sponsored\" when the post was paid.",
  type_fields: { sponsor_name: "Sample Sponsor", sponsor_url: "https://sponsor.example", was_paid: true, guest_author: { name: "Sample Guest", company: "Sample Sponsor" }, reviewed_by: "Sample team member", main_point: "Sample main point of the guest post.", takeaway: "Sample takeaway." },
};

export const SAMPLES = { study, news, ranking, guide, blog, sponsored };
export const SAMPLE_BANNER = `<div style="background:#EE5F27;color:#fff;font-family:Archivo,sans-serif;font-size:14px;font-weight:600;text-align:center;padding:10px 16px;position:relative;z-index:200">Sample layout. The text and numbers are made up, and this page is never published. Other samples: ${Object.keys({ study, news, ranking, guide, blog, sponsored }).map((t) => `<a href="/api/article-page?sample=${t}" style="color:#fff;text-decoration:underline;margin:0 4px">${t}</a>`).join("")}</div>`;
