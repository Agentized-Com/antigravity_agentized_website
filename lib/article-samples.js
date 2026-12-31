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

export const SAMPLES = { study };
export const SAMPLE_BANNER = `<div style="background:#EE5F27;color:#fff;font-family:Archivo,sans-serif;font-size:14px;font-weight:600;text-align:center;padding:10px 16px;position:relative;z-index:200">Sample layout. The numbers are made up, and this page is never published.</div>`;
