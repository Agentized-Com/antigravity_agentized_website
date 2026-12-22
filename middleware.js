// Vercel Routing Middleware: runs before every page request (static files included), so it can see AI crawlers that
// never run any code on the site. When the User-Agent is a known AI bot, it reports the bot and the path to
// /api/track in the background. It never changes, delays or blocks the response, and any error is ignored.
import { waitUntil } from "@vercel/functions";
import { aiBotOf } from "./lib/ai-bots.js";

export const config = {
  // Pages, articles, robots.txt, llms.txt and sitemaps; not the API, the dashboard, Vercel's own paths or images, CSS and JS.
  matcher: ["/((?!api/|admin|_vercel/|media/|Images/|downloads/|.*\\.(?:css|js|mjs|map|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|otf|mp4|webm|pdf|pptx|zip)$).*)"],
};

async function secret() {
  const key = process.env.NITROSEND_API_KEY || process.env.BLOB_READ_WRITE_TOKEN || "";
  if (!key) return "";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`agz-bot-track:${key}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default function middleware(request) {
  try {
    const ua = request.headers.get("user-agent") || "";
    if (!aiBotOf(ua)) return;
    const url = new URL(request.url);
    waitUntil((async () => {
      const s = await secret();
      if (!s) return;
      await fetch(new URL("/api/track", url.origin), {
        method: "POST", headers: { "content-type": "application/json", "x-agz-bot": s },
        body: JSON.stringify({ page: url.pathname.slice(0, 160), ua: ua.slice(0, 300) }),
      });
    })().catch(() => {}));
  } catch { /* never affect the page */ }
}
