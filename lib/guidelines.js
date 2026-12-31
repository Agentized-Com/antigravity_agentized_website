// Writing guidelines for agents that publish to agentized.com/articles.
// Served by the MCP tool get_writing_guidelines and by GET /api/guidelines. Edit here; both update together.
import { IFRAME_RE, unsupportedIframes } from "./video.js";

export const GUIDELINES = `# Agentized article guidelines

Read these before writing. Articles go out under a real person's name on agentized.com, and the author
approves every one before it is published.

## 1. Sources and facts (required)

- Every number, statistic, survey result, date, quote or claim about a named company must have a source.
  Link it inline where the claim appears: [Gartner, June 2025](https://...).
- Link to the original source: the study, the filing, the company's own page, the regulation itself.
  Do not cite a blog post or news story that is repeating someone else's number; find the original.
- End every article with a "## Sources" section listing each source used: title, publisher, date, link.
- If you cannot find a source for a claim, cut the claim. Do not soften it into "studies show" or "experts say".
- Quote people only with their exact words and a link to where they said them.
- Check that each link works and actually says what you are using it for.
- Prefer sources from the last 24 months. If you use an older one, say its year in the sentence.

## 2. Never invent anything about Agentized

- No client names, client results, case studies, testimonials, logos, metrics or prices for Agentized
  unless the author has given them to you in writing for this article.
- Agentized has no published client results yet. Do not imply that it does.
- What you can say about Agentized: what it does, how an engagement works (Agentic Value Assessment,
  4–6 weeks, then a 90-Day Pilot), how it measures value, and the book AGENT SHOCK by Jas Dhillon and
  Mark Fidelman. Use the wording on agentized.com/consulting and agentized.com/assessment.
- Mention Agentized at most once or twice, near the end. The article should be useful to someone who
  never hires Agentized.

## 3. What makes a good Agentized article

- Write for one reader. Pick who it is for (a small business owner, a mid-size operations lead, an
  executive) and write to their problem. Name that reader in the title or first paragraph.
- Answer first. The first paragraph answers the question in the title in two or three sentences.
  Explanation comes after. AI search tools quote the first answer they find, so make it the right one.
- One main idea per article. If you have two, write two articles.
- Be specific. Prefer real workflows, real numbers (with sources), real trade-offs and concrete steps
  over general statements about "transformation" or "the future of AI".
- Use question-style headings (## How much does an AI agent cost?) that match what buyers actually ask.
- Give the reader something to do: a checklist, a short test, a decision rule, or the first step.
- Length: 800–1,800 words. Shorter is fine if it is complete.
- Add a "## FAQ" section with 3–5 questions buyers ask, each written as "### The question?" with a short,
  direct answer under it. AI search tools quote these answers often, and the site marks them up for them.
- Good topics: choosing a first workflow, the cost of AI agents, why pilots stall, measuring ROI,
  governance and approvals for agents, build vs buy, getting a team to adopt agents.

## How AI search tools find and quote articles

These come from Agentized's own research into what ChatGPT, Claude and Gemini search for and cite.

- They search the way a buyer would, often with the buyer type and the year: "best AI consultants for
  small business 2026". Put the reader and, when it is true, the year in the title.
- Claude and Gemini look for lists and comparisons ("best", "top", "how to choose"). ChatGPT prefers plain,
  factual pages from sources it trusts. Write a clear, sourced page and both kinds of tools can use it.
- They quote the first clear answer they find. Answer the title in the first two or three sentences.
- They reuse question-and-answer pairs. Use question headings and a FAQ section.
- Each article gets its own page, a Markdown copy for AI agents, a place in the sitemap, the RSS feed and
  llms.txt, and search engines are told about it the moment it is published. You do not need to do any of that.

## 4. Style: plain words a 12-year-old can follow

Write so a 12-year-old could read the article and explain it back. Busy executives read faster this way too.

- Say exactly what you mean. Use the literal words, not a figure of speech.
  Write "this costs less" — not "this moves the needle" or "low-hanging fruit".
- No idioms or business slang: move the needle, low-hanging fruit, game changer, deep dive, double down,
  table stakes, north star, secret sauce, silver bullet, at the end of the day, circle back, boil the ocean,
  win-win, think outside the box, hit the ground running, in the weeds, synergy, paradigm shift.
- No vague buzzwords: leverage (as a verb), unlock, empower, streamline, robust, holistic, seamless,
  best-in-class, end-to-end, cutting-edge, revolutionary, transformative, delve.
  Say what actually happens instead: "the agent answers the email" — not "the agent streamlines communication".
- Avoid insider words. If a word is needed (like "workflow" or "API"), explain it in plain words the first
  time: "a workflow (the steps a task goes through, from start to finish)". Spell out every acronym once.
- Short sentences: about 20 words or fewer. One idea per sentence. Short paragraphs: 2–4 sentences.
- Use common words: "use" not "utilize", "help" not "facilitate", "start" not "commence", "buy" not "procure".
- Active voice: "the agent sends the invoice", not "the invoice is sent".
- Give a concrete example for every abstract point.
- Use "AI agent" correctly: software that takes steps toward a goal (for example, it reads an email and
  books the meeting), not just a chatbot that answers questions.
- No exclamation marks, no emoji, no rhetorical questions to open the article. US English.
- Aim for a reading level of grade 8 or lower. The dry run checks this.

## 5. Title, summary, tags and images

- Title: under 70 characters, says exactly what the reader gets. Include the reader or the year only if
  it is true and useful (e.g. "AI Agent Costs for Small Businesses (2026)").
- Summary: one or two sentences, under 300 characters, that answer the title. It appears in the
  approval email, the article list and search results.
- Tags: 2–5 short topic tags.
- Every article must have an image. At minimum, set a cover image (upload it with upload_image and
  pass the URL as cover_image_url). Do not submit an article without one.
- Images: only images you have the right to use (your own, the author's, or clearly licensed).
  Do not use the cover image again in the article text; it would show twice.
  Give every image alt text that describes it. No stock photos of robots or handshakes. Charts and
  diagrams that explain something are best. No fake screenshots or invented data in images.

## Tables and diagrams (required)

Readers scan. Long runs of look-alike paragraphs are hard to compare, so structure them.

- Comparing options? Use a table. When an article covers three or more options (firms, tools, plans, models)
  and says the same kinds of things about each (what it is, pros, cons, price, best for), put them in one
  Markdown table: one row per option, one column per point. Keep each cell short (a few words).
  Do not give each option its own heading followed by "Pros:", "Cons:", "Pricing:" and "Best for:" lines.
  If an option needs more explanation, add one or two sentences after the table, not a full block per option.
- Explaining steps, a process or a decision? Add a diagram. When the article walks through steps in order,
  a decision ("if this, do that"), a timeline, or how parts connect, add a diagram image that shows it
  (a flowchart, decision tree or timeline). Make it from the article's own content, upload it with
  upload_image, and write alt text that lists the steps in words, since AI search tools read the alt text,
  not the picture. Keep the numbered list in the text too.
- Numbers side by side (prices, scores, before and after) also go in a table or a chart, not a paragraph.

## Videos

- To add a YouTube, Vimeo or Loom video, put its link on a line by itself, with a blank line before and after:
  https://www.youtube.com/watch?v=VIDEO_ID
  The site's own embed code (<iframe src="https://www.youtube.com/embed/VIDEO_ID" ...></iframe>) also works.
- Other video sites and other HTML are shown as plain text. If you want a link instead of a player, use a normal
  Markdown link: [Watch the demo](https://...).
- Add one sentence under each video that says what it shows. AI search tools cannot watch the video, so that
  sentence is what they read.
- Only use videos the author has the right to share.

## Changing a published article

- Use edit_article (or POST /api/edit) with the slug and only the fields that change. body_markdown is the full new
  text, not just the changed part, so get the current article first and edit that.
- The address stays the same. The page shows the update date, and search engines are told about the change.
- Fix mistakes and update numbers this way. Do not publish a second copy of the same article.

## 6. Before you submit

- [ ] The first paragraph answers the title.
- [ ] Every number and claim has an inline link to its original source.
- [ ] There is a "## Sources" section.
- [ ] Nothing about Agentized's clients, results or prices was invented.
- [ ] Title under 70 characters; summary under 300.
- [ ] The article has a cover image.
- [ ] Three or more options compared on the same points are in a table, not one block each.
- [ ] Steps, processes and decisions have a diagram (with alt text that lists the steps).
- [ ] Images have alt text and you have the right to use them.
- [ ] No idioms, slang or buzzwords; every insider word is explained; a 12-year-old could follow it.

Then call submit_article. The author gets an email with a preview and a Publish button.

If the author has allowed your agent to publish without asking (you send the same agent_id each time), the article goes
live the moment you submit it. No one checks it first, so run the dry run and fix every warning before you submit.
`;

// Idioms, slang and buzzwords that a 12-year-old would not understand literally.
const UNCLEAR = new RegExp("\\b(" + [
  "move the needle", "low[- ]hanging fruit", "game[- ]chang\\w*", "deep[- ]dive\\w*", "double down", "table stakes",
  "north star", "secret sauce", "silver bullet", "at the end of the day", "circle back", "boil(ing)? the ocean",
  "win[- ]win", "outside the box", "hit the ground running", "in the weeds", "synerg\\w*", "paradigm shift\\w*",
  "leverag(e|es|ed|ing)", "unlock\\w*", "empower\\w*", "streamlin\\w*", "robust", "holistic\\w*", "seamless\\w*",
  "best[- ]in[- ]class", "end[- ]to[- ]end", "cutting[- ]edge", "bleeding[- ]edge", "revolutionar\\w*", "transformative",
  "delve\\w*", "unleash\\w*", "utiliz\\w*", "facilitat\\w*", "operationaliz\\w*", "value[- ]add", "bandwidth",
  "touch base", "drill down", "net[- ]net", "learnings", "ideat\\w*", "next[- ]level", "level up", "needle[- ]mover",
].join("|") + ")\\b", "gi");

const plainText = (md) => md
  .replace(/```[\s\S]*?```/g, " ")
  .replace(IFRAME_RE, " ")
  .replace(/^\s*<?https?:\/\/\S+>?\s*$/gm, " ")
  .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
  .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/^#+\s.*$/gm, " ")
  .replace(/^\s*(\||[-*]\s*\[[ x]\])/gm, " ")
  .replace(/[*_`>#|]/g, " ");

const sentences = (md) => plainText(md).split(/(?<=[.!?])\s+|\n{2,}|\n\s*[-*\d.]+\s+/).map((x) => x.trim()).filter((x) => /[a-z]/i.test(x));

function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

// Flesch–Kincaid grade level: roughly the US school grade needed to read the text easily.
function readingGrade(md) {
  const sents = sentences(md);
  const words = sents.join(" ").split(/\s+/).filter((w) => /[a-z]/i.test(w));
  if (sents.length === 0 || words.length < 50) return 0;
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return Math.round(0.39 * (words.length / sents.length) + 11.8 * (syl / words.length) - 15.59);
}

const longSentences = (md) => sentences(md).filter((x) => x.split(/\s+/).length > 30);

// Light checks run on every submission. They never block a submission; they are returned to the agent
// as warnings so it can fix the article before the author reviews it. Typed articles (article_type) are built from
// checked fields, so the checks about sources, length, cover and step diagrams are left to the type's own checks.
export function reviewArticle({ title, summary, body_markdown, cover_image_url, article_type, type_fields }) {
  const typed = Boolean(type_fields) && ["study", "news", "ranking", "guide"].includes(article_type); // their body is built from checked fields
  const warnings = [];
  const body = String(body_markdown || "");
  const words = body.split(/\s+/).filter(Boolean).length;
  const links = body.match(/(?<!!)\[[^\]]*\]\(https?:\/\/[^)]+\)/g) || []; // text links only; images are not sources
  if (!typed && !/^#{2,3}\s*Sources\b/im.test(body)) warnings.push('No "## Sources" section. List every source used at the end of the article.');
  if (!typed && /\d+(\.\d+)?\s?%|\$\s?\d/.test(body) && links.length === 0) warnings.push("The article has numbers but no linked sources. Every number needs an inline link to its original source.");
  if (!typed && words < 500) warnings.push(`The article is short (${words} words). 800–1,800 words is the target unless the topic is fully covered.`);
  if (words > 3000) warnings.push(`The article is long (${words} words). Consider splitting it into two articles.`);
  if (String(title || "").length > 70) warnings.push("The title is over 70 characters.");
  if (!String(summary || "").trim()) warnings.push("There is no summary. It appears in the approval email, the article list and search results.");
  const text = `${title}\n${summary}\n${body}`;
  const found = [...new Set((text.match(UNCLEAR) || []).map((w) => w.toLowerCase()))];
  if (found.length) warnings.push(`Replace idioms, slang and buzzwords with plain, literal words: ${found.join(", ")}.`);
  const grade = readingGrade(body);
  if (grade > 8) warnings.push(`Reading level is about grade ${grade}. Aim for grade 8 or lower: shorter sentences and more common words.`);
  const longest = longSentences(body);
  if (longest.length) warnings.push(`${longest.length} sentence(s) are over 30 words. Split them. First one: "${longest[0].slice(0, 90)}…"`);
  if (/!\[\s*\]\(/.test(body)) warnings.push("An image has no alt text.");
  if (!typed && cover_image_url && body.includes(cover_image_url)) warnings.push("The cover image is also in the article text. It will show only once, where it is in the text. Use a different cover image if you want one at the top.");
  const blocks = (body.match(/^\*\*(?:Pros|Cons)[^*]*\*\*/gim) || []).length;
  if (blocks >= 6) warnings.push(`The article lists pros and cons option by option (${blocks} "Pros"/"Cons" lines). Put the options in one comparison table: one row per option, one column per point.`);
  const steps = (body.match(/^\d+\.\s/gm) || []).length;
  if (!typed && steps >= 4 && !/!\[[^\]]+\]\(/.test(body)) warnings.push("The article has numbered steps but no diagram. Add a diagram image (flowchart, decision tree or timeline) that shows them.");
  const badFrames = unsupportedIframes(body);
  if (badFrames.length) warnings.push(`Only YouTube, Vimeo and Loom videos can be embedded. ${badFrames.length} other iframe(s) will show as plain text: ${badFrames[0].slice(0, 90)}`);
  return warnings;
}
