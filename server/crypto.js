/* Encryption, signing and hashing for member data (HIPAA 45 CFR 164.312(a)(2)(iv), (c)(2); PIPA safety measures).
   seal/open    AES-256-GCM per value, random 96-bit IV, the record id and field name bound as additional data so a
                ciphertext copied into another record or field fails to open
   keyring      ANSIM_KEYS="k1:<base64 32 bytes>,k2:<...>" and ANSIM_KEY_ID=k2. New data uses the active key; old keys
                stay to open old data until it is re-sealed. In production the keys come from a KMS, never a file.
   tokens       HMAC-SHA256 signed, expiring (QR upload links, member sessions)
   hmacId       keyed hash for lookups and logs (an IP address or phone number is never stored in clear) */
'use strict';
const crypto = require('crypto');

class CryptoError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
const b64u = buf => Buffer.from(buf).toString('base64url');

function keyring(env) {
  env = env || process.env;
  const keys = new Map();
  String(env.ANSIM_KEYS || '').split(',').map(s => s.trim()).filter(Boolean).forEach(pair => {
    const i = pair.indexOf(':'), kid = pair.slice(0, i), raw = Buffer.from(pair.slice(i + 1), 'base64');
    if (i < 1 || !/^[A-Za-z0-9_-]{1,16}$/.test(kid)) throw new CryptoError('key_format', 'ANSIM_KEYS entries are kid:base64');
    if (raw.length !== 32) throw new CryptoError('key_length', `key ${kid} must be 32 bytes`);
    keys.set(kid, raw);
  });
  if (!keys.size) {
    if (env.ANSIM_ENV === 'production') throw new CryptoError('no_keys', 'ANSIM_KEYS is required in production');
    keys.set('dev', crypto.randomBytes(32));   // throwaway key: data written with it cannot be read after a restart
  }
  const active = env.ANSIM_KEY_ID || [...keys.keys()][keys.size - 1];
  if (!keys.has(active)) throw new CryptoError('no_active_key', `ANSIM_KEY_ID ${active} is not in ANSIM_KEYS`);
  // purpose keys derived from the first key, so lookups and tokens survive a rotation of the data key
  const root = [...keys.values()][0];
  const derive = label => Buffer.from(crypto.hkdfSync('sha256', root, Buffer.alloc(0), Buffer.from('ansim:' + label), 32));
  return { keys, active, dev: keys.has('dev') && keys.size === 1, tokenKey: derive('token'), idKey: derive('id') };
}

const VER = 1;
function seal(ring, data, aad) {
  const kid = Buffer.from(ring.active), key = ring.keys.get(ring.active), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(String(aad || '')));
  const ct = Buffer.concat([c.update(Buffer.isBuffer(data) ? data : Buffer.from(String(data))), c.final()]);
  return Buffer.concat([Buffer.from([VER, kid.length]), kid, iv, c.getAuthTag(), ct]);
}
function open(ring, box, aad) {
  box = Buffer.from(box);
  if (box[0] !== VER) throw new CryptoError('box_version', 'unknown ciphertext version');
  const kl = box[1], kid = box.subarray(2, 2 + kl).toString(), key = ring.keys.get(kid);
  if (!key) throw new CryptoError('key_missing', `key ${kid} is not loaded`);
  const iv = box.subarray(2 + kl, 14 + kl), tag = box.subarray(14 + kl, 30 + kl), ct = box.subarray(30 + kl);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(Buffer.from(String(aad || ''))); d.setAuthTag(tag);
  try { return Buffer.concat([d.update(ct), d.final()]); } catch (e) { throw new CryptoError('tampered', 'ciphertext failed authentication'); }
}
const sealJSON = (ring, obj, aad) => seal(ring, JSON.stringify(obj), aad);
const openJSON = (ring, box, aad) => box == null ? null : JSON.parse(open(ring, box, aad).toString());
const keyOf = box => { box = Buffer.from(box); return box.subarray(2, 2 + box[1]).toString(); };

/* ---------- tokens ---------- */
function signToken(ring, payload, ttlSec, now) {
  const body = Object.assign({}, payload, { exp: Math.floor((now || Date.now()) / 1000) + ttlSec });
  const p = b64u(JSON.stringify(body));
  return `${p}.${b64u(crypto.createHmac('sha256', ring.tokenKey).update(p).digest())}`;
}
function verifyToken(ring, token, typ, now) {
  const [p, s] = String(token || '').split('.');
  if (!p || !s) throw new CryptoError('token_format');
  const want = crypto.createHmac('sha256', ring.tokenKey).update(p).digest(), got = Buffer.from(s, 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) throw new CryptoError('token_signature');
  const body = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (typ && body.typ !== typ) throw new CryptoError('token_type');
  if (body.exp * 1000 < (now || Date.now())) throw new CryptoError('token_expired');
  return body;
}

const hmacId = (ring, s) => crypto.createHmac('sha256', ring.idKey).update(String(s)).digest('hex').slice(0, 32);
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');
const randomId = (prefix, n) => `${prefix}-${crypto.randomBytes(n || 6).toString('hex')}`;
const secret = () => b64u(crypto.randomBytes(32));
// a new key line for ANSIM_KEYS
const newKey = kid => `${kid}:${crypto.randomBytes(32).toString('base64')}`;

module.exports = { keyring, seal, open, sealJSON, openJSON, keyOf, signToken, verifyToken, hmacId, sha256, randomId, secret, newKey, CryptoError };

if (require.main === module) console.log(newKey(process.argv[2] || 'k1'));
