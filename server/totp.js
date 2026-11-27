/* Time-based one-time passwords (RFC 6238, HMAC-SHA1, 6 digits, 30-second steps) for staff sign-in, so that a
   leaked staff token alone does not open health data. Works with any authenticator app (Google Authenticator,
   Microsoft Authenticator, 1Password). The secret is stored encrypted (server/store.js); a code is accepted once
   (the last used step is remembered) and one step of clock drift either way. */
'use strict';
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  const clean = String(s).toUpperCase().replace(/[\s=-]/g, ''), out = [];
  let bits = 0, val = 0;
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw Object.assign(new Error('bad base32'), { code: 'totp_secret' });
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
const newSecret = () => base32(crypto.randomBytes(20));

function hotp(secretB32, counter, digits) {
  const key = unbase32(secretB32), msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(msg).digest(), o = h[h.length - 1] & 15;
  const bin = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 10 ** (digits || 6)).padStart(digits || 6, '0');
}
const step = (ms) => Math.floor((ms == null ? Date.now() : ms) / 30000);
const code = (secret, ms, digits) => hotp(secret, step(ms), digits);

// returns the matching step, or null. lastStep: the step accepted last time (a code is never accepted twice)
function verify(secret, input, opts) {
  opts = opts || {};
  const c = String(input || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const now = step(opts.now);
  for (const d of [0, -1, 1]) {
    const s = now + d;
    if (opts.lastStep != null && s <= opts.lastStep) continue;
    const want = Buffer.from(hotp(secret, s)), got = Buffer.from(c);
    if (crypto.timingSafeEqual(want, got)) return s;
  }
  return null;
}

// what an authenticator app scans: otpauth://totp/Ansim%20pilot:<label>?secret=...&issuer=Ansim%20pilot
const uri = (secret, label) => `otpauth://totp/${encodeURIComponent('Ansim pilot:' + label)}?secret=${secret}&issuer=${encodeURIComponent('Ansim pilot')}&algorithm=SHA1&digits=6&period=30`;

module.exports = { newSecret, hotp, code, verify, uri, base32, unbase32, step };
