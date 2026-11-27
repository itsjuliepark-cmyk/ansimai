/* Consent: which text the member saw, what they agreed to, and whether a given use of their data is allowed.
   Nothing reads a report or calls the LLM before 'process' (collection, sensitive health data, overseas transfer) is
   on record. Withdrawal erases the member's data (server/store.js eraseMember) and keeps the consent record itself.
   A text whose status is not 'approved' (legal review done) cannot be used in production. */
'use strict';
const fs = require('fs');
const path = require('path');
const K = require('./crypto.js');

const DIR = path.join(__dirname, 'consent');
const cache = new Map();
function text(version) {
  if (!cache.has(version)) {
    const f = path.join(DIR, `${version}.json`);
    if (!/^[a-z]{2}\.v\d+$/.test(version) || !fs.existsSync(f)) throw Object.assign(new Error(`consent text ${version} not found`), { code: 'consent_version' });
    cache.set(version, JSON.parse(fs.readFileSync(f, 'utf8')));
  }
  return cache.get(version);
}
const CURRENT = process.env.ANSIM_CONSENT_VERSION || 'ko.v3';
// the hash of what was shown, kept with the record as evidence of the exact wording
const textHash = version => K.sha256(JSON.stringify(text(version).items));

// who receives the data abroad, as the member was told: ids from the text's recipients whose name is filled in (no
// [placeholder]) and printed in the overseas item the member agreed to. server/llm.js sends member data to a provider
// only if its id is here, so naming a company in the list without showing it on screen does not count.
function recipients(version) {
  const t = text(version), it = t.items.find(i => i.id === 'overseas');
  const shown = it ? it.rows.map(r => r.join(' ')).join('\n') : '';
  return (t.recipients || []).filter(r => r.id && r.name && !/[[\]]/.test(r.name) && shown.includes(r.name)).map(r => r.id);
}

// facts still to fill in: every [bracketed] phrase the member would see (production refuses to start while any remain)
function placeholders(version) {
  const t = text(version), shown = [t.title, t.intro, t.withdraw].concat(t.items.flatMap(i => [i.title].concat(i.rows.flat())));
  return [...new Set(shown.join('\n').match(/\[[^\]\n]{1,40}\]/g) || [])];
}

function assertUsable(version, env) {
  const t = text(version);
  if ((env || process.env).ANSIM_ENV === 'production' && t.status !== 'approved')
    throw Object.assign(new Error(`consent text ${version} is ${t.status}; production needs a reviewed text`), { code: 'consent_draft' });
  return t;
}

// answers: { collect: true, sensitive: true, overseas: true, followup: false }
function record(store, memberId, version, answers, method, env) {
  const t = assertUsable(version, env), items = {};
  for (const it of t.items) items[it.id] = answers[it.id] === true;
  const missing = t.items.filter(it => it.required && !items[it.id]).map(it => it.id);
  if (missing.length) throw Object.assign(new Error(`required consent missing: ${missing.join(', ')}`), { code: 'consent_required', missing });
  const id = store.addConsent(memberId, { version, items, method: method || 'web', evidence: textHash(version) });
  store.event('consent', memberId, null, { version, optional: t.items.filter(it => !it.required && items[it.id]).map(it => it.id) });
  return id;
}

function allowed(store, memberId, purpose) {
  const c = store.consent(memberId);
  if (!c) return false;
  const need = text(c.version).purposes[purpose];
  if (!need) throw new Error(`unknown purpose ${purpose}`);
  return need.every(id => c.items[id] === true);
}
function assertAllowed(store, memberId, purpose) {
  if (!allowed(store, memberId, purpose)) throw Object.assign(new Error(`no consent on record for ${purpose}`), { code: 'consent_missing', purpose });
}

function withdraw(store, memberId, actor) {
  store.withdrawConsents(memberId);
  store.eraseMember(memberId, actor || { id: memberId, role: 'member' });
  store.event('withdraw', memberId);
}

// the text as the upload page shows it
function publicText(version) { const t = text(version || CURRENT); return { version: t.version, status: t.status, title: t.title, intro: t.intro, items: t.items, withdraw: t.withdraw }; }

module.exports = { text, textHash, recipients, record, allowed, assertAllowed, withdraw, publicText, assertUsable, placeholders, CURRENT };
