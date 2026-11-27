#!/usr/bin/env node
/* Make the consent text members will sign from the draft, with every [placeholder] filled in.
     node tools/consent_fill.js --from ko.v3 --to ko.v4 \
       --contact team@example.org --pilot-end 2027-01-31 --region "us-east-1 (버지니아 북부)" \
       --cloud "Amazon Web Services, Inc." --cloud-contact "https://aws.amazon.com/contact-us/" \
       --anthropic-contact "privacy@anthropic.com" --anthropic-retention "최대 30일 (약관 확인 결과)" \
       --twilio-contact "privacy@twilio.com"            (or --no-twilio when texts are sent by hand)
       [--approve "검토한 변호사 이름, 2026-12-10"]
   Writes server/consent/<to>.json. It stays a draft until --approve records who reviewed it; the server refuses a
   draft in production. Prints anything still in [brackets]. Change the wording itself in the draft first, then fill. */
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'server', 'consent');
const args = process.argv.slice(2), get = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; }, has = k => args.includes('--' + k);
const from = get('from') || 'ko.v3', to = get('to');
if (!to || !/^[a-z]{2}\.v\d+$/.test(to) || to === from) { console.error('usage: node tools/consent_fill.js --from ko.v3 --to ko.v4 --contact ... (see the top of this file)'); process.exit(1); }
const out = path.join(DIR, `${to}.json`);
if (fs.existsSync(out) && !has('force')) { console.error(`${out} exists; members may have signed it. Pick a new version, or --force if nobody has.`); process.exit(1); }
const t = JSON.parse(fs.readFileSync(path.join(DIR, `${from}.json`), 'utf8'));

const end = get('pilot-end');
if (end && !/^\d{4}-\d{2}-\d{2}$/.test(end)) { console.error('--pilot-end is YYYY-MM-DD'); process.exit(1); }
const endKo = end ? `${+end.slice(0, 4)}년 ${+end.slice(5, 7)}월 ${+end.slice(8, 10)}일` : null;
const fill = {
  '[연락처 이메일]': get('contact'), '[파일럿 종료일]': endKo, '[리전]': get('region'),
  '[클라우드 제공자명]': get('cloud'), '[클라우드 연락처]': get('cloud-contact'),
  '[Anthropic 연락처]': get('anthropic-contact'), '[Anthropic 약관 확인 후 기재]': get('anthropic-retention'), '[Twilio 연락처]': get('twilio-contact')
};
const sub = s => Object.entries(fill).reduce((a, [k, v]) => v ? a.split(k).join(v) : a, s);
t.version = to;
t.title = sub(t.title); t.intro = sub(t.intro); t.withdraw = sub(t.withdraw);
t.items.forEach(it => { it.title = sub(it.title); it.rows = it.rows.map(r => r.map(sub)); });
t.recipients = t.recipients.map(r => Object.assign({}, r, { name: sub(r.name) }));
if (has('no-twilio')) {
  t.recipients = t.recipients.filter(r => r.id !== 'twilio');
  t.items.forEach(it => { it.rows = it.rows.map(([k, v]) => [k, v.replace(/, Twilio Inc\. \([^)]*\)/, '').replace(/ 문자 발송 업체에는 휴대전화 번호와 안내 문자 내용만 가요 \(건강정보는 문자에 넣지 않아요\)/, '').replace(/, 안내 문자를 보낼 때/, '').replace(/, 안내 문자 발송/, '')]); });
}
t.about = `Filled from ${from} by tools/consent_fill.js on ${new Date().toISOString().slice(0, 10)}. ${t.about}`;
if (get('approve')) { t.status = 'approved'; t.approvedBy = get('approve'); } else t.status = 'draft';
fs.writeFileSync(out, JSON.stringify(t, null, 1) + '\n');

const shown = [t.title, t.intro, t.withdraw].concat(t.items.flatMap(i => [i.title].concat(i.rows.flat()))).join('\n');
const left = [...new Set(shown.match(/\[[^\]\n]{1,40}\]/g) || [])];
console.log(`wrote ${path.relative(process.cwd(), out)} (${t.status}${t.approvedBy ? ', approved by ' + t.approvedBy : ''})`);
console.log(left.length ? `still to fill: ${left.join(', ')}` : 'no [placeholders] left');
console.log(`recipients named: ${t.recipients.map(r => r.name).join('; ')}`);
console.log(`next: set ANSIM_CONSENT_VERSION=${to}, then node server/main.js check`);
