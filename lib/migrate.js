// Copies everything from the Vercel Blob store into DynamoDB, one page at a time (the admin Developer tab calls it in a
// loop). Safe to run again: an object is skipped when DynamoDB already has it from the same upload time or later.
// Upload times are kept, so time windows (rate limits, the daily image limit) still work after the move.
import { list } from "@vercel/blob";

export async function copyBlobPage({ to, cursor, limit = 60, listImpl = list, from }) {
  if (!to || to.backend !== "dynamodb") throw new Error("DynamoDB is not connected, so there is nothing to copy to.");
  const page = await listImpl({ cursor, limit });
  const done = { copied: 0, skipped: 0, failed: [] };
  for (const b of page.blobs) {
    try {
      const at = new Date(b.uploadedAt).toISOString();
      const have = await to.stat(b.pathname);
      if (have && have.uploadedAt >= at) { done.skipped++; continue; }
      if (b.pathname.endsWith(".json")) {
        const obj = await from.readRecord(b.pathname);
        if (obj === null) throw new Error("empty");
        await to.writeRecord(b.pathname, obj, at);
      } else {
        const file = await from.readBinary(b.pathname);
        if (!file) throw new Error("empty");
        await to.writeFile(b.pathname, file.buf, file.contentType, true, at);
      }
      done.copied++;
      if (/^(leads|readiness\/leads)\//.test(b.pathname)) done.leads = (done.leads || 0) + 1;
    } catch (err) {
      done.failed.push(`${b.pathname}: ${err.message}`);
    }
  }
  return { ...done, next: page.hasMore ? page.cursor : null };
}
