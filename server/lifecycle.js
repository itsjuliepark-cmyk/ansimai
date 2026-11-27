/* What happens to a member over time, outside a single request:
     registered        welcome message with the personal link; a reminder on the day results should be out (and once
                       more four days later) unless something was uploaded by then
     note released     "your note is ready"; with the optional follow-up consent, the survey 4 weeks later and one reminder
     30 days after the note (or after a report is closed without one): the original images and PDF text are erased
     after the pilot's last day: every member's data is erased (consent records, metric events, audit chain stay)
   housekeeping() runs every minute from the worker. Messages are only scheduled here; dispatch() sends what is due
   (Twilio) or puts it in the coordinator's outbox (manual), after checking it still makes sense to send. */
'use strict';
const K = require('./crypto.js');
const N = require('./notify.js');
const consent = require('./consent.js');

const DAY = 86400000;
const addDays = (iso, d) => new Date(new Date(iso).getTime() + d * DAY).toISOString();
// a reminder on a given date goes out at 15:00 UTC: morning across the US, never at night in Boston or Los Angeles
const morningOf = date => `${date}T15:00:00.000Z`;
// the first 15:00 UTC on or after a moment: messages set "in N days" never go out at night
const nextMorning = iso => { const m = morningOf(String(iso).slice(0, 10)); return m >= iso ? m : morningOf(addDays(iso, 1).slice(0, 10)); };

const qrToken = (ring, memberId, center, days) => K.signToken(ring, { typ: 'qr', m: memberId, c: center || null }, (days || 30) * 86400);
const uploadUrl = (publicUrl, token) => `${publicUrl}/upload/#t=${token}`;
const memberLink = (store, cfg, memberId) => { const m = store.member(memberId); return uploadUrl(cfg.publicUrl, qrToken(store.ring, memberId, m && m.center, cfg.qrTtlDays)); };

// resultDue: YYYY-MM-DD the member expects their results (optional)
function afterRegister(store, memberId, resultDue) {
  store.notify(memberId, 'welcome');
  if (resultDue && /^\d{4}-\d{2}-\d{2}$/.test(resultDue)) {
    const at = morningOf(resultDue) > store.iso() ? morningOf(resultDue) : nextMorning(addDays(store.iso(), 1));
    store.notify(memberId, 'upload_reminder', at, 'r1');
    store.notify(memberId, 'upload_reminder', addDays(at, 4), 'r2');
  }
}
function afterUpload(store, memberId) { store.cancelNotifications(memberId, ['upload_reminder', 'welcome']); }
function afterRelease(store, cfg, memberId, reportId) {
  store.notify(memberId, 'result_ready', null, reportId);
  if (consent.allowed(store, memberId, 'followup')) {
    const days = cfg.surveyDays != null ? cfg.surveyDays : 28;
    store.notify(memberId, 'survey', days ? nextMorning(addDays(store.iso(), days)) : store.iso(), reportId);
    store.notify(memberId, 'survey_reminder', nextMorning(addDays(store.iso(), days + 4)), reportId);
  }
}
function afterSurvey(store, memberId, reportId) {
  for (const n of store.notifications({ member: memberId, status: ['scheduled', 'due'] })) if (['survey', 'survey_reminder'].includes(n.kind) && (!reportId || n.ref_id === reportId)) store.setNotification(n.id, { status: 'cancelled' });
}

// does a due message still make sense? (a reminder after an upload, a survey after an answer or a withdrawn consent)
function stillWanted(store, n) {
  const m = store.member(n.member_id);
  if (!m || m.status !== 'active') return false;
  if (n.kind === 'upload_reminder') return !store.reports({ member: m.id }).length;
  if (n.kind === 'result_ready') { const r = n.ref_id && store.report(n.ref_id); return !!(r && r.status === 'released'); }
  if (n.kind === 'survey' || n.kind === 'survey_reminder') return consent.allowed(store, m.id, 'followup') && !store.surveys(m.id).some(s => s.report === n.ref_id);
  return true;
}

// the text a coordinator sends by hand, with a fresh link and the number to send it to (identity read, audited)
function compose(store, cfg, n, actor) {
  const idn = actor ? store.identity(n.member_id, actor) : store.identityFor(n.member_id, 'notify');
  return { to: idn && idn.phone ? idn.phone : null, toPretty: N.pretty(idn && idn.phone), name: idn && idn.name, text: N.message(n.kind, memberLink(store, cfg, n.member_id), cfg.notify.channel) };
}

// Twilio may receive this member's number only if the consent text they signed names it
const twilioAllowed = (store, memberId) => { const c = store.consent(memberId); return !!(c && consent.recipients(c.version).includes('twilio')); };

async function dispatch(store, cfg, opts) {
  opts = opts || {};
  const out = { due: 0, sent: 0, failed: 0, cancelled: 0 };
  for (const n of store.notifications({ status: ['scheduled'], dueBy: store.iso() })) {
    try { await dispatchOne(store, cfg, opts, n, out); }
    catch (e) { out.failed++; if (cfg.log) cfg.log('notify_error', n.id, (e && (e.code || e.name)) || 'error'); }
  }
  return out;
}
async function dispatchOne(store, cfg, opts, n, out) {
  {
    if (!stillWanted(store, n)) { store.setNotification(n.id, { status: 'cancelled' }); out.cancelled++; return; }
    if (cfg.notify.channel !== 'twilio' || !twilioAllowed(store, n.member_id)) { store.setNotification(n.id, { status: 'due' }); out.due++; return; }
    const msg = compose(store, cfg, n);
    if (!msg.to) { store.setNotification(n.id, { status: 'due', last_error: 'no_phone' }); out.due++; return; }
    try {
      await N.sendTwilio(cfg.notify.twilio, msg.to, msg.text, opts.fetch);
      store.setNotification(n.id, { status: 'sent', sent_at: store.iso(), sent_by: 'twilio', attempts: n.attempts + 1, last_error: null });
      store.event('message_sent', n.member_id, n.ref_id && n.ref_id.startsWith('R-') ? n.ref_id : null, { kind: n.kind, via: 'twilio' });
      out.sent++;
    } catch (e) {
      // a failed send waits 10 minutes; after three tries it moves to the outbox for a person to handle
      const tries = n.attempts + 1, code = String(e.code || 'send').slice(0, 60);
      if (tries >= 3) store.setNotification(n.id, { status: 'due', attempts: tries, last_error: code });
      else store.setNotification(n.id, { attempts: tries, last_error: code, due_at: addDays(store.iso(), 10 / 1440) });
      out.failed++;
      if (cfg.log) cfg.log('notify_failed', n.id, code);
    }
  }
}

// each erasure on its own: one that fails is logged and retried next minute, and never stops the others
function housekeeping(store, cfg) {
  const out = { originals: 0, erased: 0, ended: false, errors: 0 };
  const sys = { id: 'retention', role: 'system' };
  const each = (list, fn) => { for (const x of list) { try { fn(x); } catch (e) { out.errors++; if (cfg.log) cfg.log('housekeeping_error', (e && (e.code || e.name)) || 'error'); } } };
  each(store.uploadsToPurge(cfg.originalsDays || 30), u => { const up = store.upload(u); store.purgeOriginals(u, sys); store.event('originals_erased', up && up.member_id, null); out.originals++; });
  if (pilotOver(cfg, store.iso())) {
    out.ended = true;
    each(store.activeMembers(), id => { store.eraseMember(id, { id: 'pilot_end', role: 'system' }); store.event('pilot_end_erase', id); out.erased++; });
  }
  if (cfg.retentionDays) each(store.expiredMembers(cfg.retentionDays), id => { store.withdrawConsents(id); store.eraseMember(id, sys); store.event('retention_erase', id); out.erased++; });
  if (out.originals || out.erased) { try { store.checkpoint(); } catch (e) { out.errors++; } }
  return out;
}
// the pilot's last day is a US day: everything closes the next day at 12:00 UTC (morning on both US coasts)
const pilotOver = (cfg, iso) => !!(cfg.pilotEnd && String(iso || new Date().toISOString()) >= `${addDays(cfg.pilotEnd + 'T00:00:00.000Z', 1).slice(0, 10)}T12:00:00.000Z`);

module.exports = { afterRegister, afterUpload, afterRelease, afterSurvey, dispatch, housekeeping, compose, stillWanted, memberLink, qrToken, uploadUrl, addDays, pilotOver, nextMorning, twilioAllowed };
