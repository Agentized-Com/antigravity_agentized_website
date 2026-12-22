// Authenticator-app codes (TOTP, RFC 6238): 6 digits, 30 seconds, SHA-1, the settings every app supports
// (Apple Passwords, Google Authenticator, Microsoft Authenticator, 1Password, Authy).
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(buf) {
  let bits = 0, val = 0, out = "";
  for (const b of buf) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { out += ALPHABET[(val >>> (bits - 5)) & 31]; bits -= 5; }
    val &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(val << (5 - bits)) & 31];
  return out;
}
export function unbase32(s) {
  let bits = 0, val = 0; const out = [];
  for (const c of String(s).replace(/[\s=]/g, "").toUpperCase()) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error("Bad key.");
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; val &= (1 << bits) - 1; }
  }
  return Buffer.from(out);
}
export const newSecret = () => base32(randomBytes(20));

export function hotp(secret, counter, key = unbase32(secret)) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", key).update(msg).digest(), o = h[19] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, "0");
}

// Returns the 30-second step the code belongs to (now, or one step either side for clock drift), or null.
// Steps at or before lastStep are refused so a code can't be used twice.
export function checkTotp(secret, code, { now = Date.now(), lastStep = -1 } = {}) {
  const given = String(code || "").replace(/\D/g, "");
  if (given.length !== 6) return null;
  const key = unbase32(secret), step = Math.floor(now / 30000);
  for (const s of [step, step - 1, step + 1]) {
    if (s <= lastStep) continue;
    if (timingSafeEqual(Buffer.from(hotp(null, s, key)), Buffer.from(given))) return s;
  }
  return null;
}

export const otpauthUrl = (secret, email, issuer = "Agentized Admin") =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${email}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
