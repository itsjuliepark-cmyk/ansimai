/* Reading jobs and housekeeping.
   Reading: one job per submitted upload. Runs the pipeline, stores the encrypted result, routes the report.
   Transient failures (rate limits, overload, network, 5xx) retry with backoff; anything else, or a fourth failure,
   marks the report failed so it appears in the review queue for a person to handle. A crash mid-job leaves it
   "running"; requeueStale() puts it back on start. Nothing is read without consent on record.
   Housekeeping (every minute): messages due, originals past 30 days, the pilot's end, the retention cap, and once a
   day the audit chain head written to the log so a copy lives outside the database. */
'use strict';
const consent = require('./consent.js');
const T = require('./terminology.js');
const LC = require('./lifecycle.js');
const { readReport } = require('./pipeline.js');

const BACKOFF_SEC = [30, 120, 600];
const MAX_ATTEMPTS = 4;
// list price per million tokens (USD), for the pilot's cost per report; update when the price changes
const PRICE = { 'claude-opus-5-5': [4, 20], 'anthropic.claude-opus-5-5': [4, 20] };

function transient(e) {
  const s = e && (e.status || (e.error && e.error.status));
  if ([408, 409, 429, 500, 502, 503, 504, 529].includes(s)) return true;
  if (e && ['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'EAI_AGAIN', 'UND_ERR_SOCKET', 'rate_limited', 'overloaded'].includes(e.code)) return true;
  return !!(e && /Connection|Timeout/i.test(e.name || ''));
}
function cost(calls) {
  let usd = 0, inTok = 0, outTok = 0;
  for (const c of calls || []) {
    inTok += c.in || 0; outTok += c.out || 0;
    const p = PRICE[c.model]; if (p) usd += ((c.in || 0) * p[0] + (c.out || 0) * p[1]) / 1e6;
  }
  return { calls: (calls || []).length, in: inTok, out: outTok, usd: Math.round(usd * 10000) / 10000 };
}
// the member profile the engine needs, from the stored (encrypted) profile
const memberInput = (m) => Object.assign({ ref: m.id }, m.profile || {});

class Worker {
  // llmFor(dataClass, { recipients }) returns an adapter (server/llm.js); asOf() the date the plan is computed for.
  // cfg: the server configuration (server/config.js) for housekeeping; tests pass only what they use
  constructor({ store, llmFor, asOf, policy, log, cfg, noteOpts }) {
    this.store = store; this.llmFor = llmFor; this.asOf = asOf || (() => new Date().toISOString().slice(0, 10));
    this.cfg = Object.assign({ publicUrl: 'http://localhost:8780', qrTtlDays: 30, originalsDays: 30, surveyDays: 28, notify: { channel: 'manual' } }, cfg || {});
    this.noteOpts = noteOpts || {};
    this.policy = policy || { mode: 'shadow' }; this.log = log || (() => {}); this.timer = null; this.busy = false;
  }
  codeList() { return this.store.codeList(T.readList()); }

  async runRead(job) {
    const s = this.store, rep0 = s.report(job.ref_id);
    if (!rep0 || rep0.status === 'erased') return;
    const m = s.member(rep0.member_id);
    if (!m || m.status !== 'active') return;
    consent.assertAllowed(s, m.id, 'process');
    const dataClass = m.profile && m.profile.synthetic ? 'synthetic' : 'phi';
    // the overseas recipients named in the text this member agreed to; server/llm.js refuses a provider not among them
    const recipients = consent.recipients(s.consent(m.id).version);
    const llm = this.llmFor(dataClass, { recipients }), asOf = this.asOf();
    s.setReport(rep0.id, { status: 'reading' });
    const rep = await readReport({ id: rep0.id, dataClass, pages: s.pipelinePages(rep0.upload_id), member: memberInput(m) },
      { llm, asOf, policy: this.policy, list: this.codeList(), note: this.noteOpts });
    // the member may have withdrawn, or the pilot ended, while the model was reading: then nothing is written back
    const now = s.report(rep0.id), still = s.member(m.id);
    if (!now || now.status !== 'reading' || !still || still.status !== 'active') { s.audit({ id: 'worker', role: 'system' }, 'report.read_discarded', rep0.id); return; }
    const spent = cost(rep.audit.calls), before = rep0.cost;
    if (before) ['calls', 'in', 'out'].forEach(k => { spent[k] += before[k] || 0; }), spent.usd = Math.round((spent.usd + (before.usd || 0)) * 10000) / 10000;
    const released = rep.triage.decision === 'auto';
    s.setReport(rep0.id, {
      status: released ? 'released' : 'review', decision: rep.triage.decision, priority: rep.triage.priority, would_auto: rep.triage.wouldAuto ? 1 : 0,
      version: 1, read_at: s.iso(), released_at: released ? s.iso() : null, error: null,
      data: { asOf, dataClass, meta: rep.meta, member: memberInput(m), outputs: { coded: rep.coded, triage: rep.triage, note: rep.note, summary: rep.summary, translation: rep.translation }, audit: rep.audit },
      versions: rep.audit.versions, cost: spent
    });
    // pseudonymous counts only: how much was read, how much the report itself flagged, what the engine would have
    // raised internally (never shown to the member in the pilot), how much needed translating
    s.event('read_done', m.id, rep0.id, { decision: rep.triage.decision, wouldAuto: rep.triage.wouldAuto, priority: rep.triage.priority, risks: rep.triage.risks,
      unmapped: rep.coded.unmapped.length, ms: rep.audit.ms, internal: rep.coded.plan.length, rows: rep.meta.items.length + rep.meta.other.length,
      flagged: rep.summary.flagged.length, translations: rep.translation.length, failedPages: (rep.meta.failed || []).length });
    if (released) { s.event('note_released', m.id, rep0.id, { by: 'gate' }); LC.afterRelease(s, this.cfg, m.id, rep0.id); }
    s.audit({ id: 'worker', role: 'system' }, 'report.read', rep0.id, { decision: rep.triage.decision, model: rep.audit.model });
  }

  async tick() {
    if (this.busy) return 0;
    this.busy = true; let n = 0;
    try {
      let job;
      while ((job = this.store.claimJob())) {
        n++;
        try {
          if (job.kind === 'read') await this.runRead(job); else throw Object.assign(new Error(`unknown job ${job.kind}`), { code: 'job_kind' });
          this.store.finishJob(job.id);
        } catch (e) {
          const code = e.code || e.name || 'error';
          if (transient(e) && job.attempts < MAX_ATTEMPTS) {
            const at = new Date(this.store.now().getTime() + BACKOFF_SEC[Math.min(job.attempts - 1, BACKOFF_SEC.length - 1)] * 1000).toISOString();
            this.store.retryJob(job.id, code, at);
            this.log('retry', job.id, code);
          } else {
            this.store.failJob(job.id, code);
            if (job.kind === 'read') {
              const r = this.store.report(job.ref_id);
              if (r && r.status !== 'erased') {
                this.store.setReport(job.ref_id, { status: 'failed', error: String(code).slice(0, 80) });
                this.store.event('read_failed', r.member_id, job.ref_id, { code });
              }
            }
            // error codes only: messages can carry content from the document
            this.log('failed', job.id, code);
          }
        }
      }
    } finally { this.busy = false; }
    return n;
  }
  // housekeeping, then the messages that are due
  // one sweep at a time: a slow text-message provider must not let two sweeps send the same message
  async sweep() {
    if (this.sweeping) return { skipped: true };
    this.sweeping = true;
    try {
      const cfg = Object.assign({ log: this.log }, this.cfg);
      const out = LC.housekeeping(this.store, cfg);
      if (out.originals || out.erased) this.log('housekeeping', `originals ${out.originals}`, `erased ${out.erased}`);
      out.messages = await LC.dispatch(this.store, cfg);
      const day = this.store.iso().slice(0, 10);
      if (this.headDay !== day) { const v = this.store.verifyAudit(); out.head = v; this.headDay = day; this.log('audit_head', v.ok ? v.head : `broken at ${v.brokenAt}`, v.checked); }
      return out;
    } finally { this.sweeping = false; }
  }
  start(ms) {
    this.store.requeueStale();
    const safe = p => p.catch(e => this.log('worker', e.code || e.name));
    this.timer = setInterval(() => safe(this.tick()), ms || 2000);
    this.sweepTimer = setInterval(() => safe(this.sweep()), 60000);
    safe(this.sweep());
    return this;
  }
  stop() { clearInterval(this.timer); clearInterval(this.sweepTimer); this.timer = null; }
}

module.exports = { Worker, transient, cost, memberInput };
