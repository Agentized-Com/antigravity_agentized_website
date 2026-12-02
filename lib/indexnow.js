// IndexNow: tells Bing (which powers ChatGPT search and Copilot), Yandex and other engines that a page was
// published, changed or removed, so they recrawl it right away instead of waiting days.
// The key is public by design: it only proves we control agentized.com (served at /<key>.txt).
const SITE = "https://www.agentized.com";

export const INDEXNOW_KEY = "632f4c4b108de3261d07167e6a9d8fa3";

export async function notifySearchEngines(urls, fetchImpl = fetch) {
  try {
    const res = await fetchImpl("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: "www.agentized.com", key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: urls }),
    });
    return res.status;
  } catch (err) {
    console.error("IndexNow ping failed", err);
    return 0;
  }
}
