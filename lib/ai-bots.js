// AI crawlers and AI assistants that fetch pages, matched by the User-Agent they send. Used by middleware.js (which
// spots them on every page request) and lib/track.js (which counts them). Shared so both agree on the names.
export const AI_BOTS = [
  ["GPTBot", "OpenAI (training)"], ["OAI-SearchBot", "OpenAI (ChatGPT search)"], ["ChatGPT-User", "OpenAI (ChatGPT user)"],
  ["ClaudeBot", "Anthropic (training)"], ["Claude-SearchBot", "Anthropic (Claude search)"], ["Claude-User", "Anthropic (Claude user)"], ["anthropic-ai", "Anthropic"],
  ["PerplexityBot", "Perplexity (search)"], ["Perplexity-User", "Perplexity (user)"],
  ["Google-CloudVertexBot", "Google (Vertex AI)"], ["GoogleOther", "Google (other AI)"], ["Gemini-Deep-Research", "Google (Gemini)"],
  ["Applebot", "Apple"], ["Amazonbot", "Amazon"], ["meta-externalagent", "Meta (training)"], ["meta-externalfetcher", "Meta (user)"], ["FacebookBot", "Meta"],
  ["Bytespider", "ByteDance"], ["CCBot", "Common Crawl"], ["DuckAssistBot", "DuckDuckGo (AI answers)"], ["MistralAI-User", "Mistral"],
  ["cohere-ai", "Cohere"], ["YouBot", "You.com"], ["Diffbot", "Diffbot"], ["bingbot", "Microsoft (Bing and Copilot)"],
];
const RE = new RegExp(AI_BOTS.map(([n]) => n.replace(/[-]/g, "\\-")).join("|"), "i");
// The bot's name as listed above, or "" when the User-Agent isn't one of them.
export function aiBotOf(ua) {
  const m = String(ua || "").match(RE);
  return m ? AI_BOTS.find(([n]) => n.toLowerCase() === m[0].toLowerCase())[0] : "";
}
export const botCompany = (name) => (AI_BOTS.find(([n]) => n === name) || [, ""])[1];
