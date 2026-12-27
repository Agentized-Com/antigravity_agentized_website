// The Markdown copies of the offer pages: built from the real HTML, so check the output keeps the page's content
// and drops the menu, footer, form and buttons.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PAGES, pageMarkdown } from "../lib/page-markdown.js";
import handler from "../api/page-md.js";

const FOOT = (p) => `Published by Agentized (https://www.agentized.com). Canonical page: https://www.agentized.com/${p}\n`;
const h1 = (file) => readFileSync(file, "utf8").match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/\s+/g, " ").trim();

for (const [page, file] of Object.entries(PAGES)) {
  test(`${page}.md: H1 first, footer last, no HTML, menu or footer text`, () => {
    const md = pageMarkdown(page);
    assert.equal(md.split("\n")[0], `# ${h1(file)}`);
    assert.ok(md.endsWith(FOOT(page)));
    assert.doesNotMatch(md, /<[a-z\/][^>]*>/i, "no HTML tags");
    for (const junk of ["SOLUTIONS", "Leave this empty", "Step 1 of 2", "All rights reserved"]) assert.ok(!md.includes(junk), junk);
    // Every FAQ question on the page shows up as a heading.
    for (const q of readFileSync(file, "utf8").matchAll(/<div class="faq-item">\s*<h3>([^<]+)<\/h3>/g))
      assert.ok(md.includes(`### ${q[1].replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&").replace(/&rsquo;/g, "’")}`), q[1]);
  });
}

test("quiz.md lists the eight questions in the script's order", () => {
  const md = pageMarkdown("quiz");
  const qs = [...readFileSync("quiz/quiz.js", "utf8").matchAll(/\{q:"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(qs.length, 8);
  assert.ok(md.includes("## The eight questions\n\n" + qs.map((q, i) => `${i + 1}. ${q}`).join("\n")));
});

test("route: Markdown with canonical link; unknown page is 404", async () => {
  const res = await handler.fetch(new Request("https://www.agentized.com/api/page-md?page=faq"));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(res.headers.get("link"), '<https://www.agentized.com/faq>; rel="canonical"');
  assert.equal((await handler.fetch(new Request("https://www.agentized.com/api/page-md?page=pricing"))).status, 404);
});

test("llms.txt links each offer page's Markdown copy", () => {
  const llms = readFileSync("llms-base.txt", "utf8");
  for (const p of Object.keys(PAGES)) assert.ok(llms.includes(`([Markdown copy](https://www.agentized.com/${p}.md))`), p);
});
