#!/usr/bin/env node
/* The live model path, end to end, on a fictional report (sample/c28, synthetic data only).
     node server/live_smoke.js            through the real @anthropic-ai/sdk against a local stand-in for the Messages API
                                          (no key, no network): checks the requests the server builds and that the
                                          pipeline reads, checks and translates through the SDK's streaming helper
     node server/live_smoke.js --live     the same report through the real Claude API with ANTHROPIC_API_KEY (or an
                                          `ant auth login` profile): run once after the API account is set up, before
                                          the pilot. Synthetic data only, so it needs no member consent. Prints the time,
                                          token use and cost, and how the reading compares with the stored one.
   Member data never goes through this script. */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const L = require('./llm.js');
const { readReport } = require('./pipeline.js');
const { cost } = require('./worker.js');

const ROOT = path.join(__dirname, '..');
const LIVE = process.argv.includes('--live');
const C28 = JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', 'c28.json'), 'utf8'));
const DICT = JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', 'translations.json'), 'utf8')).translate;
const pages = [1, 2].map(n => ({ n, images: [fs.readFileSync(path.join(ROOT, 'sample', `c28_p${n}.jpg`))] }));
const member = { ref: 'M-smoke', country: 'KR', birthYear: 1966, sex: 'M' };
let ok = 0, bad = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } };

// a stand-in for POST /v1/messages that streams like the real API: a thinking block, then the answer as text deltas
function standIn(seen) {
  return http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const b = JSON.parse(body), prompt = b.messages[0].content.filter(x => x.type === 'text').map(x => x.text).join('');
      seen.push({ path: req.url, beta: req.headers['anthropic-beta'] || null, model: b.model, thinking: b.thinking, effort: b.output_config && b.output_config.effort, max_tokens: b.max_tokens, stream: b.stream, fallbacks: b.fallbacks, images: b.messages[0].content.filter(x => x.type === 'image').map(x => x.source.media_type), last: b.messages[0].content[b.messages[0].content.length - 1].type });
      let answer;
      if (/^You double-check/.test(prompt)) answer = '{"checks": [], "missing": []}';
      else if (/^You translate/.test(prompt)) { const list = JSON.parse(prompt.slice(prompt.lastIndexOf('Passages (JSON):') + 16)); answer = JSON.stringify({ t: list.map(p => ({ i: p.i, en: DICT[p.ko] || '' })) }); }
      else answer = JSON.stringify(C28);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'request-id': 'req_smoke' });
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(Object.assign({ type }, data))}\n\n`);
      ev('message_start', { message: { id: 'msg_smoke', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 1 } } });
      ev('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
      ev('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'sig' } });
      ev('content_block_stop', { index: 0 });
      ev('content_block_start', { index: 1, content_block: { type: 'text', text: '' } });
      for (let i = 0; i < answer.length; i += 400) ev('content_block_delta', { index: 1, delta: { type: 'text_delta', text: answer.slice(i, i + 400) } });
      ev('content_block_stop', { index: 1 });
      ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 900 } });
      ev('message_stop', {});
      res.end();
    });
  });
}

(async () => {
  let server = null;
  const seen = [];
  if (!LIVE) {
    server = standIn(seen);
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
    process.env.ANTHROPIC_API_KEY = 'sk-ant-smoke-not-a-key';
  }
  const t0 = Date.now();
  const C = L.claude({ provider: 'anthropic', dataClass: 'synthetic' });
  const rep = await readReport({ id: 'R-smoke', dataClass: 'synthetic', pages, member }, { llm: C, asOf: '2026-11-23' });
  const c = cost(rep.audit.calls);
  console.log(`${LIVE ? 'live Claude API' : 'stand-in API'}: ${rep.audit.calls.length} calls, ${Math.round((Date.now() - t0) / 1000)} s, ${c.in} input and ${c.out} output tokens, about $${c.usd}`);
  console.log(`read ${rep.meta.items.length + rep.meta.other.length} results; ${rep.translation.filter(t => t.en).length}/${rep.translation.length} passages translated; translation problems: ${rep.translation.filter(t => t.problems.length).map(t => t.problems.join('+')).join(', ') || 'none'}`);
  const stored = new Map(C28.items.filter(x => !x.date).map(x => [x.label, String(x.value)]));
  const diff = rep.meta.items.concat(rep.meta.other).filter(r => !r.date && stored.has(r.label) && String(r.value).replace(/\s/g, '') !== stored.get(r.label).replace(/\s/g, ''));
  console.log(`against the stored reading of this sample: ${diff.length ? diff.map(r => `${r.label}: ${r.value} (stored ${stored.get(r.label)})`).join('; ') : 'every value the same'}`);
  if (!LIVE) {
    eq(seen.map(s => s.model), ['claude-opus-5-5', 'claude-opus-5-5', 'claude-opus-5-5'], 'Claude Opus 5.5 for every call');
    eq(seen.every(s => s.thinking && s.thinking.type === 'adaptive' && s.effort === 'high' && s.max_tokens === 64000 && s.stream === true), true, 'adaptive thinking, effort high, streaming, 64K output room');
    eq(seen.slice(0, 2).map(s => [s.images.length > 0, s.last]), [[true, 'text'], [true, 'text']], 'page images first, prompt last');
    eq(seen[2].images.length, 0, 'the translation call sends text only, no images');
    eq(seen.every(s => s.beta === 'server-side-fallback-2026-07-01' && s.fallbacks === 'default'), true, 'synthetic data: server-side refusal fallback on');
    eq([rep.translation.every(t => t.en), rep.audit.calls.every(x => x.stop === 'end_turn' && x.in === 1200)], [true, true], 'the SDK stream is read to the end; usage logged without content');
    // member data: refused without the terms record, and without the beta fallback when allowed
    const code = f => { try { f(); return 'ok'; } catch (e) { return e.code; } };
    eq(code(() => L.claude({ provider: 'anthropic', dataClass: 'phi', env: {}, recipients: ['anthropic'] })), 'terms_required', 'member data needs the terms record');
    const before = seen.length;
    const P = L.claude({ provider: 'anthropic', dataClass: 'phi', env: { ANSIM_LLM_TERMS: 'smoke' }, recipients: ['team', 'anthropic'] });
    await P.s('You translate short passages\nPassages (JSON):\n[]', {});
    eq([seen[before].beta, seen[before].fallbacks, seen[before].path.includes('beta=true')], [null, undefined, false], 'member data: plain Messages API, no beta fallback');
    server.close();
    console.log(`live path through the SDK: ${ok} passed, ${bad} failed`);
    process.exitCode = bad ? 1 : 0;
  }
})().catch(e => { console.error('failed:', e.code || e.name, e.status || '', e.message ? String(e.message).slice(0, 200) : ''); process.exit(1); });
