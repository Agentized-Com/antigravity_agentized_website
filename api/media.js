// GET /media/images/<file>  (vercel.json rewrites /media/:path* here)
// Streams an uploaded image from the site's store (DynamoDB when connected, else the private Blob store).
// Image names are random and never reused, so the CDN can cache them for a year.
import { store } from "../lib/runtime.js";
import { traced } from "../lib/master-log.js";

const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

export default traced("Media", {
  async fetch(request) {
    const path = new URL(request.url).searchParams.get("path") || "";
    if (!/^images\/([a-z]+\/)?[a-f0-9-]+\.(png|jpg|webp|gif)$/.test(path)) return new Response("Not found", { status: 404 });
    try {
      const file = await store.readBinary(path);
      if (!file) return new Response("Not found", { status: 404 });
      return new Response(file.buf, {
        headers: {
          "Content-Type": TYPES[path.split(".").pop()],
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (err) {
      console.error(err);
      return new Response("Not found", { status: 404 });
    }
  },
});
