// /approve (vercel.json rewrites it here): the author's approval page.
//   GET  ?a=<author>&d=<draft id>&t=<token>  -> preview with Publish / Don't publish buttons (opening it changes nothing)
//   POST a, d, t, action=publish|publish_trust|decline|delete|keep   (publish also applies an edit request)
//        publish -> live (redirects to the article); publish_trust -> same, and this agent may publish without asking
//        from now on; delete -> removed; decline / keep -> nothing changes
//   GET  ?a=<author>&g=<agent>&t=<token>  -> "Stop auto-publishing" page (link in each auto-post email); POST action=revoke
import { ApiError, approveDraft, checkRevokeLink, findAuthor, previewDraft, rejectDraft, revokeTrust } from "../lib/articles.js";
import { store } from "../lib/runtime.js";
import { notifySearchEngines } from "../lib/indexnow.js";
import { approvalPage, messagePage, revokePage } from "../lib/render.js";
import { traced } from "../lib/master-log.js";

const HTML = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const page = (html, status = 200) => new Response(html, { status, headers: HTML });

function failure(err) {
  if (!(err instanceof ApiError)) console.error(err);
  const msg = err instanceof ApiError ? err.message : "Something went wrong. Please try the link again.";
  const published = /^Already published: (https:\/\/\S+)$/.exec(msg);
  if (published) return page(messagePage("Already published", "This article is already live.", { href: published[1], label: "View the article" }));
  return page(messagePage("Can't open this approval", msg, { href: "/articles", label: "See all articles" }), err.status || 500);
}

export default traced("Approval page (email link)", {
  async fetch(request) {
    try {
      if (request.method === "GET") {
        const q = new URL(request.url).searchParams;
        if (q.get("g")) {
          const params = { a: q.get("a"), g: q.get("g"), t: q.get("t") };
          await checkRevokeLink(params, { store });
          return page(revokePage(params, findAuthor(params.a).name));
        }
        const params = { a: q.get("a"), d: q.get("d"), t: q.get("t") };
        const rec = await previewDraft(params, { store });
        return page(approvalPage(rec, params, findAuthor(params.a).name));
      }
      if (request.method === "POST") {
        const form = await request.formData();
        const params = { a: form.get("a"), d: form.get("d"), t: form.get("t") };
        const action = form.get("action");
        if (action === "revoke") {
          await revokeTrust({ a: form.get("a"), g: form.get("g"), t: form.get("t") }, { store });
          return page(messagePage("Auto-publishing is off", "This agent will need your approval by email before it can publish again.", { href: "/articles", label: "See all articles" }));
        }
        if (action === "decline" || action === "keep") {
          const { status } = await rejectDraft(params, { store });
          const all = { href: "/articles", label: "See all articles" };
          if (status === "kept") return page(messagePage("Kept", "The article was not deleted. It is still on the site.", all));
          if (status === "unchanged") return page(messagePage("Not changed", "The changes were declined. The live article stays as it was.", all));
          return page(messagePage("Not published", "The article was declined and will not appear on the site.", all));
        }
        if (!["publish", "publish_trust", "delete"].includes(action)) return page(messagePage("Unknown action", "Please use the buttons on the preview page."), 400);
        const result = await approveDraft({ ...params, trust: action === "publish_trust" }, { store });
        const changed = result.status === "deleted" ? `https://www.agentized.com/articles/${result.slug}` : result.url;
        await notifySearchEngines([changed, "https://www.agentized.com/articles"]);
        if (result.status === "deleted") {
          return page(messagePage("Deleted", "The article was removed from agentized.com. It may take a minute or two to disappear everywhere." +
            (result.trusted ? " This agent can now publish, change and delete your articles without asking." : ""), { href: "/articles", label: "See all articles" }));
        }
        return new Response(null, { status: 303, headers: { Location: result.url, "Cache-Control": "no-store" } });
      }
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    } catch (err) {
      return failure(err);
    }
  },
});
