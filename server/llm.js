/* LLM adapters with the one interface the reader core calls:
     C = { name, images: true, maxCount, s(prompt, { images, signal, onText }) -> Promise<{ text }> }
   In the demo, C comes from window.claude.use('sample'). Here it is one of:
     replay    stored answers (tests, synthetic eval runs, no network)
     anthropic Claude API (commercial terms: API inputs are not used for model training)
     bedrock   Claude on Amazon Bedrock (AWS processes the data)
   Member health data (dataClass 'phi') reaches a live provider only when both hold:
     1. ANSIM_LLM_TERMS records that the API account's data terms were checked (inputs kept out of training)
     2. the consent text the member agreed to names that provider as an overseas recipient (PIPA Article 28-8)
   The pilot runs without a corporation, so there is no BAA; the legal basis is the member's consent.
   Synthetic data (the 40 eval cases, demo samples) may use a live provider without either, to measure accuracy. */
'use strict';

const DEFAULTS = { model: 'claude-opus-5-5', effort: 'high', maxTokens: 64000, maxCount: 6 };

class LlmError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

// who receives the data abroad when a provider is used: the id the consent text lists under its recipients
const RECIPIENT = { anthropic: 'anthropic', bedrock: 'aws' };

// which provider may see which data; throws before any request is built.
// recipients: ids from the member's consent text (server/consent.js recipients)
function assertAllowed(provider, dataClass, env, recipients) {
  env = env || process.env;
  if (provider === 'replay') return;
  if (!['synthetic', 'phi'].includes(dataClass)) throw new LlmError('data_class', `dataClass must be 'synthetic' or 'phi', got ${JSON.stringify(dataClass)}`);
  if (dataClass !== 'phi') return;
  if (!String(env.ANSIM_LLM_TERMS || '').trim())
    throw new LlmError('terms_required', `member data needs an API account whose terms keep inputs out of model training; set ANSIM_LLM_TERMS to the record of that check before using ${provider}`);
  const who = RECIPIENT[provider];
  if (!who || !(recipients || []).includes(who))
    throw new LlmError('recipient_not_disclosed', `the member's consent text does not name ${who || provider} as an overseas recipient`);
}

const mediaType = buf => buf[0] === 0x89 && buf[1] === 0x50 ? 'image/png' : buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg' : buf[0] === 0x52 && buf[1] === 0x49 ? 'image/webp' : null;

// the Messages API request for one reader call: page images first, then the reader's prompt
function buildRequest(prompt, images, cfg) {
  cfg = Object.assign({}, DEFAULTS, cfg);
  const content = (images || []).map((buf, i) => {
    const media_type = mediaType(buf);
    if (!media_type) throw new LlmError('image_type', `image ${i + 1} is not JPEG, PNG or WebP`);
    return { type: 'image', source: { type: 'base64', media_type, data: Buffer.from(buf).toString('base64') } };
  });
  content.push({ type: 'text', text: prompt });
  return {
    model: cfg.model,
    max_tokens: cfg.maxTokens,
    // Claude Opus 5.5 always thinks; effort sets how hard. Reading every digit is accuracy-sensitive work.
    thinking: { type: 'adaptive' },
    output_config: { effort: cfg.effort },
    messages: [{ role: 'user', content }]
  };
}

function textOf(msg) {
  if (msg.stop_reason === 'refusal') throw new LlmError('refusal', `model declined${msg.stop_details && msg.stop_details.category ? ' (' + msg.stop_details.category + ')' : ''}`);
  if (msg.stop_reason === 'max_tokens') throw new LlmError('max_tokens', 'answer was cut off at max_tokens');
  return msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
}

/* ---------- replay: answers keyed by call kind, in call order ---------- */
// fixtures: { extract: [json | text, ...] one per batch, verify: [json, ...] or one json for every batch,
//             translate: { "<Korean passage>": "<English>" } (a dictionary; passages not in it stay untranslated) }
function replay(fixtures, opts) {
  const f = fixtures || {}, n = { extract: 0, verify: 0, translate: 0 }, log = [];
  const pick = (k, i) => { const v = f[k]; return Array.isArray(v) ? v[Math.min(i, v.length - 1)] : v; };
  return {
    name: 'replay', images: true, maxCount: (opts && opts.maxCount) || DEFAULTS.maxCount, log,
    async s(prompt, o) {
      const kind = /^You double-check/.test(prompt) ? 'verify' : /^You translate/.test(prompt) ? 'translate' : 'extract';
      if (kind === 'translate' && f.translate && !Array.isArray(f.translate)) {
        const list = JSON.parse(prompt.slice(prompt.lastIndexOf('Passages (JSON):') + 16));
        log.push({ kind, images: 0, chars: prompt.length });
        return { text: JSON.stringify({ t: list.filter(p => f.translate[p.ko]).map(p => ({ i: p.i, en: f.translate[p.ko] })) }) };
      }
      const v = pick(kind, n[kind]++);
      log.push({ kind, images: ((o && o.images) || []).length, chars: prompt.length });
      if (v == null) return { text: kind === 'verify' ? '{"checks": [], "missing": []}' : kind === 'translate' ? '{"t": []}' : '{"items": []}' };
      const text = typeof v === 'string' ? v : JSON.stringify(v);
      if (o && o.onText) o.onText({ text });
      return { text };
    }
  };
}

/* ---------- live Claude ---------- */
// cfg: { provider: 'anthropic' | 'bedrock', dataClass, recipients, model, effort, awsRegion, fallbacks, client }
function claude(cfg) {
  cfg = Object.assign({ provider: 'anthropic' }, cfg);
  assertAllowed(cfg.provider, cfg.dataClass, cfg.env, cfg.recipients);
  let client = cfg.client || null;
  const getClient = () => {
    if (client) return client;
    if (cfg.provider === 'bedrock') {
      const { AnthropicBedrockMantle } = require('@anthropic-ai/bedrock-sdk');
      client = new AnthropicBedrockMantle({ awsRegion: cfg.awsRegion || process.env.AWS_REGION });
    } else {
      const Anthropic = require('@anthropic-ai/sdk');
      client = new (Anthropic.default || Anthropic)();
    }
    return client;
  };
  // Bedrock model ids take the anthropic. prefix
  const model = cfg.model || (cfg.provider === 'bedrock' ? `anthropic.${DEFAULTS.model}` : DEFAULTS.model);
  // server-side fallback on a policy decline (Claude API only, beta). It can hand the request to another model and beta
  // features may carry their own data terms, so member data never uses it; synthetic data does unless fallbacks: false.
  const useFallback = cfg.provider === 'anthropic' && cfg.fallbacks !== false && cfg.dataClass !== 'phi';
  const log = [];
  return {
    name: cfg.provider, images: true, maxCount: cfg.maxCount || DEFAULTS.maxCount, log, model,
    async s(prompt, o) {
      o = o || {};
      const body = buildRequest(prompt, o.images, Object.assign({}, cfg, { model }));
      const c = getClient(), t0 = Date.now();
      const stream = useFallback
        ? c.beta.messages.stream(Object.assign(body, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }), { signal: o.signal })
        : c.messages.stream(body, { signal: o.signal });
      let acc = '';
      if (o.onText) stream.on('text', d => { acc += d; o.onText({ text: acc }); });
      const msg = await stream.finalMessage();
      // usage only: no prompt text, no answer text, no images in the log
      log.push({ model: msg.model, ms: Date.now() - t0, in: msg.usage && msg.usage.input_tokens, out: msg.usage && msg.usage.output_tokens, stop: msg.stop_reason });
      return { text: textOf(msg) };
    }
  };
}

// from the environment: ANSIM_LLM = replay | anthropic | bedrock
function fromEnv(dataClass, extra) {
  const provider = process.env.ANSIM_LLM || 'replay';
  if (provider === 'replay') return replay((extra && extra.fixtures) || {});
  return claude(Object.assign({ provider, dataClass, model: process.env.ANSIM_MODEL, effort: process.env.ANSIM_EFFORT || DEFAULTS.effort, fallbacks: process.env.ANSIM_LLM_FALLBACK !== 'off' }, extra));
}

module.exports = { replay, claude, fromEnv, buildRequest, assertAllowed, textOf, mediaType, LlmError, DEFAULTS, RECIPIENT };
