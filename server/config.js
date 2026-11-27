/* Server configuration from the environment, checked before the server starts.
   Production refuses to start without what the pilot's safeguards depend on: encryption keys, a record that the LLM
   account keeps member data out of training, a live provider that the consent text names as an overseas recipient,
   an https address, a legally reviewed consent text with every [placeholder] filled in, a contact address, the pilot's
   end date (everything is erased after it), a text-message provider the consent text names (when one is used), and
   shadow review unless gated release has been signed off. Staff sign-in needs an authenticator code in production. */
'use strict';
const path = require('path');
const consent = require('./consent.js');
const { RECIPIENT } = require('./llm.js');
const N = require('./notify.js');

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function load(env) {
  env = env || process.env;
  const mode = env.ANSIM_ENV || 'development';
  return {
    mode,
    port: +(env.PORT || env.ANSIM_PORT || 8780),
    host: env.ANSIM_HOST || (mode === 'production' ? '0.0.0.0' : '127.0.0.1'),
    dataDir: env.ANSIM_DATA_DIR || path.join(process.cwd(), '.data'),
    publicUrl: (env.ANSIM_PUBLIC_URL || `http://localhost:${env.PORT || env.ANSIM_PORT || 8780}`).replace(/\/$/, ''),
    llm: env.ANSIM_LLM || 'replay',
    // who checked the API account's data terms and when (e.g. "Anthropic commercial terms, inputs not used for
    // training, checked 2026-11-25"); the pilot has no BAA, so member data rests on consent plus this record
    llmTerms: String(env.ANSIM_LLM_TERMS || '').trim(),
    keys: !!String(env.ANSIM_KEYS || '').trim(),
    consentVersion: env.ANSIM_CONSENT_VERSION || consent.CURRENT,
    policy: { mode: env.ANSIM_POLICY === 'gated' ? 'gated' : 'shadow' },
    gatedSignoff: String(env.ANSIM_GATED_SIGNOFF || '').trim(),
    // demo date for development; production always uses today
    asOf: mode === 'production' ? null : (env.ANSIM_AS_OF || null),
    // behind a load balancer or reverse proxy that sets X-Forwarded-For
    trustProxy: env.ANSIM_TRUST_PROXY === '1',
    qrTtlDays: +(env.ANSIM_QR_TTL_DAYS || 30),
    sessionTtlMin: +(env.ANSIM_SESSION_TTL_MIN || 120),
    // the team's contact address, printed on the consent text, the privacy page and every note
    contact: String(env.ANSIM_CONTACT_EMAIL || '').trim(),
    // the last day of the pilot: the next day every member's data is erased (consent records and the audit chain stay)
    pilotEnd: String(env.ANSIM_PILOT_END || '').trim() || null,
    // a safety cap: members are also erased this many days after they registered (optional)
    retentionDays: env.ANSIM_RETENTION_DAYS ? +env.ANSIM_RETENTION_DAYS : null,
    // original report images and PDF text are erased this many days after the note is released (consent text: 30)
    originalsDays: +(env.ANSIM_ORIGINALS_DAYS || 30),
    // the follow-up survey goes out this many days after the note is released (consent text: 4 weeks)
    surveyDays: +(env.ANSIM_SURVEY_DAYS || 28),
    // messages to members: manual (the coordinator sends them from the team phone) or twilio (text messages)
    notify: N.config(env),
    staff: {
      requireTotp: mode === 'production' || env.ANSIM_REQUIRE_TOTP === '1',
      sessionHours: +(env.ANSIM_STAFF_SESSION_HOURS || 12),
      idleMin: +(env.ANSIM_STAFF_IDLE_MIN || 30)
    }
  };
}

function problems(cfg, env) {
  env = env || process.env;
  const out = [];
  if (cfg.pilotEnd && !DATE.test(cfg.pilotEnd)) out.push('ANSIM_PILOT_END must be a date (YYYY-MM-DD)');
  if (!(cfg.originalsDays > 0 && cfg.originalsDays <= 30)) out.push('ANSIM_ORIGINALS_DAYS must be 1 to 30 (the consent text promises 30 days at most)');
  if (cfg.mode !== 'production') return out;
  if (!cfg.keys) out.push('ANSIM_KEYS is required (encryption keys, from the secret manager)');
  if (!cfg.llmTerms) out.push('ANSIM_LLM_TERMS is required (record that the LLM account keeps member data out of model training)');
  let named = [];
  try { named = consent.recipients(cfg.consentVersion); } catch (e) { /* a missing text is reported below */ }
  if (!['anthropic', 'bedrock'].includes(cfg.llm)) out.push('ANSIM_LLM must be anthropic or bedrock');
  else if (!named.includes(RECIPIENT[cfg.llm])) out.push(`consent text ${cfg.consentVersion} does not name the LLM provider (${RECIPIENT[cfg.llm]}) as an overseas recipient`);
  if (!/^https:\/\//.test(cfg.publicUrl)) out.push('ANSIM_PUBLIC_URL must be https');
  if (!cfg.trustProxy) out.push('ANSIM_TRUST_PROXY=1 is required behind Caddy (otherwise every member shares one address for the rate limits)');
  try { consent.assertUsable(cfg.consentVersion, env); } catch (e) { out.push(`consent text ${cfg.consentVersion} is not approved by legal review`); }
  try { const open = consent.placeholders(cfg.consentVersion); if (open.length) out.push(`consent text ${cfg.consentVersion} still has [placeholders]: ${open.slice(0, 5).join(', ')}`); } catch (e) { /* reported above */ }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cfg.contact)) out.push('ANSIM_CONTACT_EMAIL is required (printed on the consent text, privacy page and notes)');
  if (!cfg.pilotEnd) out.push('ANSIM_PILOT_END is required (every member is erased after this date, as the consent text says)');
  out.push(...N.problems(cfg.notify, named));
  if (cfg.policy.mode === 'gated' && !cfg.gatedSignoff) out.push('ANSIM_POLICY=gated needs ANSIM_GATED_SIGNOFF (who approved gated release, on what eval result)');
  return out;
}

module.exports = { load, problems };
