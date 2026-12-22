// Vercel BotID on the server: true when Vercel says a request to a public form came from a bot (not a known good one,
// like a search engine). Pages load /forms.js, which lets BotID vouch for real browsers. If BotID itself fails, the
// request is let through: a lost lead is worse than one spam message.
import { checkBotId } from "botid/server";

export async function isBot(request) {
  try {
    const v = await checkBotId({ advancedOptions: { headers: Object.fromEntries(request.headers) } });
    return !!(v.isBot && !v.isVerifiedBot);
  } catch (e) {
    console.error("BotID check failed", e);
    return false;
  }
}

// The hidden "leave this empty" box on the forms (class hp-field): people never see it, so anything typed there came from a bot.
export function filledHoneypot(raw, contentType = "") {
  try {
    const v = /json/i.test(contentType) ? JSON.parse(raw || "{}").hp_leave_empty : new URLSearchParams(raw).get("hp_leave_empty");
    return !!(v && String(v).trim());
  } catch { return false; }
}
