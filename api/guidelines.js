// GET /api/guidelines  -> the writing guidelines for agents, as Markdown (same text as the MCP tool get_writing_guidelines).
import { GUIDELINES } from "../lib/guidelines.js";
import { CORS } from "../lib/runtime.js";
import { traced } from "../lib/master-log.js";

export default traced("Writing guidelines", {
  async fetch() {
    return new Response(GUIDELINES, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, s-maxage=300", ...CORS } });
  },
});
