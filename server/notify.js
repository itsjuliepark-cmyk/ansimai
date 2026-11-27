/* Messages to members: a welcome with their personal link, a reminder when their results should be out, "your note is
   ready", the 4-week survey, and a new link when they ask for one. A message never carries health information: it
   says that something is ready and gives a personal link (a fresh 30-day link made when the message goes out).
   Two channels:
     manual  (default) due messages wait in the review console's outbox; the coordinator copies the text and sends it
             from the team phone (text message or KakaoTalk), then marks it sent. No extra company sees the number.
     twilio  text messages through Twilio's REST API. Twilio receives the phone number and the message, so the consent
             text must name it as an overseas recipient (id "twilio") before production starts. */
'use strict';

const TEXT = {
  welcome: '[안심 파일럿] 등록됐어요. 검진 결과가 나오면 이 링크로 결과지를 올려 주세요. 링크는 30일 동안 쓸 수 있어요.',
  upload_reminder: '[안심 파일럿] 검진 결과를 받으셨나요? 결과지 사진이나 PDF를 이 링크로 올려 주세요.',
  result_ready: '[안심 파일럿] 결과지 정리와 주치의께 보여 드릴 영문 노트가 준비됐어요.',
  survey: '[안심 파일럿] 노트를 받으신 지 4주가 지났어요. 1분 설문에 답해 주시면 파일럿에 큰 도움이 돼요.',
  survey_reminder: '[안심 파일럿] 설문에 아직 답하지 않으셨다면 이 링크로 답해 주세요. 1분이면 돼요.',
  link: '[안심 파일럿] 요청하신 링크예요.'
};
const STOP = ' 받지 않으시려면 STOP이라고 답해 주세요.';
const message = (kind, link, channel) => `${TEXT[kind]} ${link}${channel === 'twilio' && kind === 'welcome' ? STOP : ''}`;

// a phone number as typed (010-1234-5678, (617) 555-0101, +82 10 ...) in E.164, or null.
// Korean mobile numbers start 01x; ten digits, or eleven starting with 1, are US numbers.
function e164(input) {
  const raw = String(input || '').trim(), plus = raw.startsWith('+'), d = raw.replace(/\D/g, '');
  if (plus) return d.length >= 8 && d.length <= 15 ? '+' + d : null;
  if (/^01[016789]\d{7,8}$/.test(d)) return '+82' + d.slice(1);
  if (/^8201[016789]\d{7,8}$/.test(d)) return '+82' + d.slice(3);
  if (/^[2-9]\d{9}$/.test(d)) return '+1' + d;
  if (/^1[2-9]\d{9}$/.test(d)) return '+' + d;
  return null;
}
// for screens: +1 6175550101 -> +1 617-555-0101, +82 1012345678 -> 010-1234-5678
function pretty(p) {
  if (!p) return '';
  if (p.startsWith('+1') && p.length === 12) return `+1 ${p.slice(2, 5)}-${p.slice(5, 8)}-${p.slice(8)}`;
  if (p.startsWith('+82')) { const n = '0' + p.slice(3); return n.length === 11 ? `${n.slice(0, 3)}-${n.slice(3, 7)}-${n.slice(7)}` : n; }
  return p;
}

function config(env) {
  env = env || process.env;
  const channel = env.ANSIM_NOTIFY === 'twilio' ? 'twilio' : 'manual';
  return {
    channel,
    twilio: channel === 'twilio' ? { sid: env.TWILIO_ACCOUNT_SID || '', token: env.TWILIO_AUTH_TOKEN || '', from: env.TWILIO_FROM || '', service: env.TWILIO_MESSAGING_SERVICE_SID || '' } : null
  };
}
function problems(ncfg, named) {
  const out = [];
  if (ncfg.channel !== 'twilio') return out;
  const t = ncfg.twilio;
  if (!/^AC[0-9a-f]{32}$/i.test(t.sid) || !t.token) out.push('ANSIM_NOTIFY=twilio needs TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN');
  if (!t.from && !t.service) out.push('ANSIM_NOTIFY=twilio needs TWILIO_FROM (a number) or TWILIO_MESSAGING_SERVICE_SID');
  if (!(named || []).includes('twilio')) out.push('consent text does not name Twilio as an overseas recipient (id "twilio"); it receives phone numbers');
  return out;
}

// one text message through Twilio; resolves to the message sid. fetchImpl is for tests.
async function sendTwilio(t, to, body, fetchImpl) {
  const f = fetchImpl || fetch;
  const form = new URLSearchParams({ To: to, Body: body });
  if (t.service) form.set('MessagingServiceSid', t.service); else form.set('From', t.from);
  const res = await f(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(t.sid)}/Messages.json`, {
    method: 'POST', body: form.toString(), signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Basic ' + Buffer.from(`${t.sid}:${t.token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }
  });
  let js = null; try { js = await res.json(); } catch (e) { /* no body */ }
  if (!res.ok) throw Object.assign(new Error('twilio'), { code: 'twilio_' + ((js && js.code) || res.status), status: res.status });
  return js && js.sid;
}

module.exports = { TEXT, message, e164, pretty, config, problems, sendTwilio };
