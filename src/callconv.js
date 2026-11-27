/* ============================================================ live AI calls: the coordinator asks, the member answers (voice, typing or a tap) */
const CV_WHO = {
  kim: { name: '김순자', alt: ['순자', 'soonja', 'soon ja'], dob: [1958, 4, 12], dobTxt: { ko: '1958년 4월 12일', en: 'Apr 12, 1958' } },
  lee: { name: '이정호', alt: ['정호', 'jungho', 'jung ho'], dob: [1966, 9, 14], dobTxt: { ko: '1966년 9월 14일', en: 'Sep 14, 1966' } }
};
const CV_D0 = Date.UTC(2026, 10, 12);
const CV_ACKS = ['a1', 'a2', 'a3'];
let CVAU = {}, CVQ = [], CVT = null, CVCLK = null;
let DICT, DICTLANG = true, DICTOFF = false, SRFAIL = false;
const SRC = window.SpeechRecognition || window.webkitSpeechRecognition || null;

function cvNew(kind) {
  return { kind, who: kind === 'care' ? S.persona : 'kim', sprite: kind === 'setup' ? 'setup' : 'ask', step: null, log: [], d: {}, tries: 0, qn: 0, talking: false, then: null, tok: 0, over: false, result: null, sel: [], t0: 0, cc: true };
}
const cvOrg = () => S.prod === 'bridge' ? t('안심 브릿지 코디네이터', 'Ansim Bridge coordinator') : t('안심 케어 코디네이터', 'Ansim Care coordinator');
// lines the recorded clips do not cover yet (the pilot wording): spoken by the device voice, captions as usual
const CV_TTS = {
  s2_cons: ['결과가 나오면 이 번호로 알려 드리고, 올려 주시는 결과지를 정리해 드려요. 그러려면 이 번호와 검진 결과를 미국에 있는 안심 파일럿팀이 보관하는 데 동의가 필요해요. 자세한 내용은 문자로 보내 드릴게요. 동의하세요?', 'When results are ready we will text this number and organize the report you upload. For that we need your consent for the Ansim pilot team in the US to keep this number and your results. Details come by text. Do you agree?'],
  r2_none: ['괜찮아요. 결과지를 받으시면 문자로 보내 드린 링크에 올려 주세요. 사흘 뒤에 한 번 더 알려 드릴게요. 감사합니다.', 'That is fine. When the report comes, upload it at the link we texted. We will remind you once more in three days. Thank you.']
};
const cvClip = id => { const cv = S.cv; if (!cv) return null; const c = CALLV[cv.sprite].clips[id]; if (c) return c; const tt = CV_TTS[id]; return tt ? [null, null, tt[0], tt[1]] : null; };
const cvL = () => inPhone(() => LL()) === 'ko' ? 'ko' : 'en';
const cvTxt = id => { const c = cvClip(id); return c ? (cvL() === 'ko' ? c[2] : c[3]) : ''; };
function cvAudio() {
  const k = S.cv.sprite, V = CALLV[k];
  if (!CVAU[k]) { const a = new Audio(V.src); a.preload = 'auto'; a.addEventListener('error', () => { a.failed = true; }); CVAU[k] = a; }
  return CVAU[k];
}
/* ---------- speaking ---------- */
function cvSay(ids, then) {
  const cv = S.cv; CVQ = ids.filter(id => cvClip(id)); cv.then = then || null; cv.talking = true; cv.tok++; cvNext(cv.tok);
}
function cvNext(tok) {
  const cv = S.cv; if (!cv || tok !== cv.tok) return;
  clearInterval(CVT); CVT = null;
  if (!CVQ.length) { cv.talking = false; HF.aiEnd = Date.now(); cvWave(false); const fn = cv.then; cv.then = null; cvRender(); if (fn) fn(); return; }
  const id = CVQ.shift(), c = cvClip(id);
  cvHFClear(); cv.log.push({ w: 'ai', id }); cvRender(); cvWave(true);
  if (c[0] == null) { cvSpeak(c, tok); return; }
  const dur = c[1] - c[0];
  const au = cvAudio(); let fake = !!au.failed, t0 = Date.now();
  if (!fake) { try { au.currentTime = c[0]; const p = au.play(); if (p && p.catch) p.catch(() => { fake = true; t0 = Date.now(); }); } catch (e) { fake = true; } }
  CVT = setInterval(() => {
    if (!S.cv || tok !== S.cv.tok || S.screen !== 'incall') { clearInterval(CVT); return; }
    const el = (Date.now() - t0) / 1000;
    const done = (fake || au.failed) ? el >= dur + 0.2 : (au.currentTime >= c[1] - 0.02 || au.ended || el > dur + 2.5);
    if (done) { if (!fake) { try { au.pause(); } catch (e) { } } clearInterval(CVT); CVT = null; setTimeout(() => cvNext(tok), 240); }
  }, 30);
}
function cvSpeak(c, tok) {
  const txt = cvL() === 'ko' ? c[2] : c[3], est = Math.max(2, txt.length / (cvL() === 'ko' ? 7.5 : 15)), t0 = Date.now();
  let ended = false; const fin = () => { if (ended) return; ended = true; clearInterval(CVT); CVT = null; setTimeout(() => cvNext(tok), 240); };
  try {
    const SS = window.speechSynthesis;
    if (SS && window.SpeechSynthesisUtterance) {
      SS.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = cvL() === 'ko' ? 'ko-KR' : 'en-US'; u.rate = 1.05;
      const v = (SS.getVoices() || []).find(x => x.lang && x.lang.toLowerCase().startsWith(u.lang.slice(0, 2).toLowerCase())); if (v) u.voice = v;
      u.onend = fin; u.onerror = () => {}; SS.speak(u);
    }
  } catch (e) { }
  // never wait on a voice that does not exist: the caption carries the line, then the call moves on
  CVT = setInterval(() => { if (!S.cv || tok !== S.cv.tok || S.screen !== 'incall') { clearInterval(CVT); try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { } return; } if ((Date.now() - t0) / 1000 > est + 1.5) fin(); }, 100);
}
function cvMute() { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { } Object.values(CVAU).forEach(a => { try { a.pause(); } catch (e) { } }); }
/* show what was left to say, without audio (barge-in or skip) */
function cvFlush(runThen) {
  const cv = S.cv; if (!cv) return;
  clearInterval(CVT); CVT = null; cvMute(); cv.tok++;
  CVQ.forEach(id => cv.log.push({ w: 'ai', id })); CVQ = [];
  cv.talking = false; HF.aiEnd = Date.now(); cvWave(false);
  const fn = cv.then; cv.then = null; if (runThen && fn) fn();
}
function callStop() { clearInterval(CVT); CVT = null; clearInterval(CVCLK); CVCLK = null; cvMute(); cvHFStop(); }
function cvWave(on) { const w = $('#cwave'); if (w) w.classList.toggle('talk', on); const s = $('[data-act=cvskip]'); if (s) s.disabled = !on; }

/* ---------- parsing what the member says ---------- */
const cvC = s => String(s || '').toLowerCase().replace(/[\s.,!?~'"`]/g, '');
function cvHanNum(w) { const D = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 }; let tot = 0, cur = 0; for (const ch of w) { if (ch in D) cur = D[ch]; else if (ch === '십') { tot += (cur || 1) * 10; cur = 0; } else if (ch === '백') { tot += (cur || 1) * 100; cur = 0; } else if (ch === '천') { tot += (cur || 1) * 1000; cur = 0; } } return tot + cur; }
function cvNorm(s) {
  return String(s || '').replace(/유월/g, '6월').replace(/시월/g, '10월')
    .replace(/([영공일이삼사오육칠팔구십백천]+)(?=\s*(년|월|일|살|세|명|분|개|센티|센치|킬로|키로|kg|cm|번|갑))/g, m => String(cvHanNum(m)))
    .replace(/[일이삼사오육칠팔구]?[백천][일이삼사오육칠팔구십]*|[이삼사오육칠팔구]?십[일이삼사오육칠팔구]?/g, m => String(cvHanNum(m)));
}
function cvYN(s) {
  const c = cvC(s);
  if (/아니|아뇨|아닌데|싫|안할|안해|안돼|안됩|동의안|동의하지않|거절|^no$|^no[^a-z]|nope|don'?t|dont|notreally|disagree/.test(c)) return 'n';
  if (/^(네|예|응|어|넵|넹)|맞|그래|좋아|좋습|동의|돼요|됩니다|할게|해요|괜찮아요그렇게|^yes|yeah|yep|^ok|okay|sure|correct|right|agree/.test(c)) return 'y';
  return null;
}
function cvDOB(s) {
  const n = cvNorm(s);
  let m = n.match(/(19\d{2}|20[0-2]\d)\s*[년.\-/ ]\s*(\d{1,2})\s*[월.\-/ ]\s*(\d{1,2})/);
  if (m) return [+m[1], +m[2], +m[3]];
  m = n.match(/(?:^|[^\d])(\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})/);
  if (m) return [1900 + +m[1], +m[2], +m[3]];
  m = n.match(/(?:^|[^\d])(19\d{2})(\d{2})(\d{2})(?:[^\d]|$)/); if (m) return [+m[1], +m[2], +m[3]];
  m = n.match(/(?:^|[^\d])(\d{2})(\d{2})(\d{2})(?:[^\d]|$)/); if (m) return [1900 + +m[1], +m[2], +m[3]];
  const MO = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  m = n.toLowerCase().match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2}),?\s*(19\d{2})/); if (m) return [+m[3], MO[m[1]], +m[2]];
  m = n.toLowerCase().match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(19\d{2})/); if (m) return [+m[3], MO[m[2]], +m[1]];
  return null;
}
const SURN = '김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예경봉사부';
function cvName(s, who) {
  const raw = String(s || ''), c = cvC(raw);
  if (c.includes(who.name) || who.alt.some(a => c.includes(cvC(a)))) return 'ok';
  const toks = raw.replace(/[0-9]/g, ' ').split(/[\s,.]+/).map(x => x.replace(/(이에요|예요|입니다|이고요|이고|고요|이요|요|은|는|이|가|님|씨|이라고|라고|입니다만)$/, ''));
  const stop = /^(이름|성함|제가|저는|저|생년|생일|월일|그리고|네|예|아니요|맞아요|생년월일)/;
  if (toks.some(x => /^[가-힣]{2,4}$/.test(x) && SURN.includes(x[0]) && !stop.test(x) && !/[년월일생]$/.test(x))) return 'bad';
  if (/[a-z]{3,}\s+[a-z]{2,}/i.test(raw) && !/born|birth/i.test(raw)) return 'bad';
  return null;
}
function cvMD(s) {
  const n = cvNorm(s), lo = n.toLowerCase();
  let m = n.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일?/), mo, d;
  if (m) { mo = +m[1]; d = +m[2]; }
  if (!m) { const MO = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }; m = lo.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})/); if (m) { mo = MO[m[1]]; d = +m[2]; } else { m = lo.match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/); if (m) { mo = MO[m[2]]; d = +m[1]; } } }
  if (!m) { m = n.match(/(?:^|[^\d])(\d{1,2})\s*\/\s*(\d{1,2})(?:[^\d]|$)/); if (m) { mo = +m[1]; d = +m[2]; } }
  if (!m) { m = n.match(/(?:^|[^\d])(\d{1,2})\s*일/); if (m) { d = +m[1]; mo = /다음\s*달/.test(n) ? 12 : (d > 12 ? 11 : 12); } }
  if (!mo || !d || mo > 12 || d > 31) return null;
  const y = mo <= 6 ? 2027 : 2026, t = Date.UTC(y, mo - 1, d), days = Math.round((t - CV_D0) / 864e5);
  return days >= 1 && days <= 200 ? { mo, d, days } : { bad: true };
}
function cvYear(s, lo, hi) {
  const n = cvNorm(s); let m = n.match(/(19\d{2}|20[0-2]\d)/);
  let y = m ? +m[1] : null;
  if (!y) { m = n.match(/(?:^|[^\d])(\d{2})\s*년/); if (m) y = +m[1] <= 26 ? 2000 + +m[1] : 1900 + +m[1]; }
  return y && y >= lo && y <= hi ? y : null;
}
const CVK = {
  country: [['KR', /한국|korea/], ['CN', /중국|china/], ['TW', /대만|taiwan/], ['JP', /일본|japan/], ['VN', /베트남|vietnam/], ['PH', /필리핀|philippin/], ['IN', /인도|india/], ['MX', /멕시코|mexico/], ['OTHER', /기타|다른나라|other/]],
  sex: [['F', /여자|여성|female|woman/], ['M', /남자|남성|male|man/]],
  fh: [['gastric', /위암|stomach|gastric/], ['liver', /간암|livercancer/], ['hbv', /간염|보균|hepatitis/], ['crc', /대장암|직장암|colon|colorectal/], ['breast', /유방|난소|breast|ovar/], ['lung', /폐암|lung/], ['panc', /췌장|pancrea/], ['dm', /당뇨|diabet/], ['cvd', /심장|뇌졸중|중풍|stroke|heart/]],
  fhCrcDetail: [['2plus', /두분|둘|2명|두명|여러|two/], ['lt50', /50(세|살)?(전|이전|미만)|[34]0대|before50|under50/], ['50to59', /50대|5\d(세|살)|50s/], ['ge60', /[6-9]0|넘|이후|after|older/]],
  fhHbvWho: [['mother', /어머니|엄마|모친|mother|mom/], ['sibling', /형님|형이|형제|누나|언니|오빠|동생|자매|sibling|brother|sister/], ['other', /아버지|아빠|부친|자녀|아들|딸|father|dad|child|son|daughter/]],
  hbv: [['negative', /항체(는|가)?없|음성|negative/], ['carrier', /보균|양성|carrier|positive|가지고있/], ['immune', /항체|접종|예방|immune|vaccin|antibod/], ['unknown', /모르|기억|몰라|notsure|don'?tknow|unknown/]],
  hbvCare: [['gt3', /안받|받은적없|없어|오래|3년넘|never/], ['lt6', /6개월안|최근|몇달|석달|두달|한달|지난달|이번|올해|recent|month/], ['6to12', /1년안|반년|작년|1년|6개월전|lastyear/], ['1to3', /[23]년|couple|years/]],
  hbvInterval: [['6m', /6개월|반년|6month|twice/], ['12m', /1년|매년|해마다|year/], ['irregular', /일정|가끔|그때그때|불규칙|irregular|sometimes/]],
  hp_rec: [['unknown', /모르|기억|몰라|notsure|don'?tknow/], ['pos_treated_confirmed', /없어진|확인했|완치|음성나|cured|confirmed/], ['pos_treated_unconfirmed', /먹었|치료했|치료받았|약을|treated/], ['pos_untreated', /안받|안했|없|아니|never|^no|not/]],
  hp: [['unknown', /모르|기억|몰라|notsure/], ['neg', /음성|negative/], ['pos_treated_confirmed', /없어진|확인했|완치|cured/], ['pos_treated_unconfirmed', /먹었|치료했|치료받았|약을|treated/], ['pos_untreated', /양성|positive/], ['never', /안받|없|아니|never|^no/]],
  egd: [['never', /안받|받은적없|never/], ['gt5', /5년넘|오래|10년|십년/], ['2to5', /[2-5]년|몇년/], ['lt2', /오늘|이번|작년|올해|1년|최근|몇달|recent|lastyear|thisyear|today/]],
  egdFinding: [['gim', /장상피|metaplas/], ['atrophic', /위축|atroph/], ['unknown', /모르|기억|몰라/], ['normal', /정상|괜찮|없었|아니|normal|^no/]],
  colo: [['gt10', /10년넘|안받|받은적없|없어|never/], ['5to10', /[5-9]년|10년/], ['lt5', /[1-4]년|작년|올해|최근|recent/]],
  coloPolyp: [['unknown', /모르|기억/], ['many', /여러|많이|3개|큰|many|large/], ['small', /1개|2개|한개|두개|한두|작은|small|one|two/], ['none', /없|안뗐|아니|^no|none/]],
  smoke: [['former', /끊|quit|usedto/], ['never', /안피|안펴|피운적없|핀적없|never|^no|아니/], ['current', /피워|펴요|피우|피고|yes|네/]],
  symptoms: [['dysphagia', /삼키|swallow/], ['weightloss', /살이?빠|체중|weight/], ['gibleed', /검은변|혈변|피를?토|토혈|blood|black/], ['vomiting', /구토|계속토|vomit/], ['jaundice', /노래|황달|yellow|jaundice/], ['cough', /기침|가래|cough/]],
  rawFish: [['never', /안먹|먹은적없|없어|아니|never|^no/], ['often', /자주|많이|often/], ['sometimes', /가끔|몇번|한두번|먹었|네|sometimes|yes/]],
  tb: [['neg', /음성|negative/], ['pos_treated', /약을?먹|치료했|치료받았|treated/], ['pos_untreated', /양성|positive/], ['unknown', /모르|안받|받은적없|없어|기억|never|notsure/]],
  dm: [['pre', /전단계|경계|pre/], ['unknown', /모르|몰라/], ['no', /아니|없|안들|^no|never/], ['dm', /당뇨|diabet|yes|네/]],
  mammo: [['never', /안받|받은적없|never/], ['gt2', /2년넘|[3-9]년|오래|몇년/], ['lt2', /1년|작년|올해|최근|몇달|recent|lastyear/]],
  cervix_old: [['hyst', /수술|적출|hyster/], ['inadequate', /띄엄|가끔|안받|불규칙|아니|^no/], ['adequate', /네|예|정상|받았|규칙|yes/]],
  cervix: [['hyst', /수술|적출|hyster/], ['gt5', /5년넘|오래|안받|never/], ['3to5', /[3-5]년/], ['lt3', /[12]년|작년|올해|최근/]]
};
function cvPick(key, s, multi) {
  const c = cvC(cvNorm(s)).replace(/b형/g, ''), T = CVK[key] || [];
  if (multi) { const out = T.filter(([, r]) => r.test(c)).map(([v]) => v); if (out.length) return out; return /없|아니|괜찮|none|^no|해당/.test(c) ? ['none'] : null; }
  const hit = T.find(([, r]) => r.test(c)); return hit ? hit[0] : null;
}
function cvSim(a, b) { const g = s => { const x = cvC(s), o = new Set(); for (let i = 0; i < x.length - 1; i++) o.add(x.slice(i, i + 2)); return o; }; const A1 = g(a), B1 = g(b); if (!A1.size || !B1.size) return 0; let n = 0; A1.forEach(z => { if (B1.has(z)) n++; }); return 2 * n / (A1.size + B1.size); }
function cvQKey(q) { if (q.id === 'hp') return S.p.record && S.p.record.hp && S.p.record.hp.result === 'pos' ? 'hp_rec' : 'hp'; if (q.id === 'tb') return S.p.arrivalYear >= 2019 ? 'tb_new' : 'tb'; if (q.id === 'cervix') return (2026 - S.p.birthYear) > 65 ? 'cervix_old' : 'cervix'; return q.id; }
const cvQOpts = q => { const o = q.options; return (typeof o === 'function' ? o(S.p) : o) || []; };
function cvQParse(q, s) {
  const key = cvQKey(q);
  if (q.type === 'year') return cvYear(s, q.min, q.max) || undefined;
  if (q.type === 'hw') { const n = cvNorm(s).match(/\d{2,3}(\.\d)?/g); if (!n || n.length < 2) return undefined; let [a, b] = n.map(Number); if (a < b) [a, b] = [b, a]; return a >= 120 && a <= 210 && b >= 30 && b <= 150 ? { height: a, weight: b } : undefined; }
  if (q.id === 'packYears') { const m = cvNorm(s).match(/\d{1,2}/); if (!m) return undefined; const y = +m[0]; return y < 10 ? 5 : y < 20 ? 15 : y < 30 ? 25 : 35; }
  if (q.id === 'fhGastricDetail') { const c = cvC(cvNorm(s)); if (/두분|둘|2명|두명|세분|셋|3명|여러|two|three|several/.test(c)) return '2plus'; if (/50(세|살)?(전|이전|미만)|[34]0대|젊|before50|under50|young/.test(c)) return '1young'; if (/한분|1명|한명|하나|아버지|어머니|엄마|아빠|one|father|mother|이후|넘|[6-9]0|old|네/.test(c)) return '1old'; return undefined; }
  const WHEN = { egd: [2, 5, 'lt2', '2to5', 'gt5'], colo: [4, 10, 'lt5', '5to10', 'gt10'], mammo: [2, 99, 'lt2', 'gt2', 'gt2'], cervix: [3, 5, 'lt3', '3to5', 'gt5'], hbvCare: [1, 3, '6to12', '1to3', 'gt3'] };
  if (WHEN[key]) {
    const n = cvNorm(s); let yrs = null, m = n.match(/(19\d{2}|20[0-2]\d)/);
    if (m) yrs = 2026 - +m[1]; else { m = n.match(/(\d{1,2})\s*년\s*(전|쯤|정도|됐|되었|넘)/); if (m) yrs = +m[1] + (m[2] === '넘' ? 0.5 : 0); }
    if (yrs != null) { const [a, b2, x, y, z] = WHEN[key]; if (key === 'hbvCare' && yrs < 0.5) return 'lt6'; return yrs <= a ? x : yrs <= b2 ? y : z; }
  }
  const multi = q.type === 'multi', v = cvPick(key, s, multi);
  if (v) return v;
  const opts = cvQOpts(q); let best = null, bs = 0;
  opts.forEach(o => { const sc = Math.max(cvSim(s, o.ko), cvSim(s, o.en)); if (sc > bs) { bs = sc; best = o.v; } });
  if (bs >= 0.45) return multi ? [best] : best;
  return undefined;
}

/* ---------- what the member can tap ---------- */
const YES = (ko, en) => ({ ko: ko || '네, 맞아요', en: en || 'Yes', v: 'y' }), NO = (ko, en) => ({ ko: ko || '아니요', en: en || 'No', v: 'n' });
function cvChips() {
  const cv = S.cv, d = cv.d, who = CV_WHO[cv.who] || CV_WHO.kim;
  if (cv.over) return [];
  const C = {
    cons: [YES('동의해요', 'I agree'), NO('동의하지 않아요', 'I do not agree')],
    cons1: [YES('동의해요', 'I agree'), NO('동의하지 않아요', 'I do not agree')], consH: [YES('동의해요', 'I agree'), NO('동의하지 않아요', 'I do not agree')], cons2: [YES('동의해요', 'I agree'), NO('동의하지 않아요', 'I do not agree')],
    id: [{ ko: `${who.name}, ${who.dobTxt.ko}`, en: `${who.name}, ${who.dobTxt.en}`, v: 'demo' }],
    ins: [{ ko: '퍼시픽 한빛이요', en: 'Pacific Hanbit', v: 'ok' }, { ko: '잘 모르겠어요', en: 'Not sure', v: 'dk' }, { ko: '다른 보험이에요', en: 'Another plan', v: 'other' }, { ko: '미국 보험이 없어요', en: 'No US insurance', v: 'none' }],
    trip: [{ ko: '11월 29일이요', en: 'Nov 29', v: 'd17' }, { ko: '아직 몰라요', en: 'Not sure yet', v: 'dk' }, { ko: '이미 미국에 있어요', en: 'I am in the US', v: 'us' }],
    res: [{ ko: '제가 직접 보낼게요', en: 'I will send it', v: 'self' }, { ko: '센터에서 보내 주세요', en: 'Center sends it', v: 'center' }],
    noti: [{ ko: '카카오톡', en: 'KakaoTalk', v: 'k' }, { ko: '문자', en: 'Text', v: 's' }, { ko: '둘 다', en: 'Both', v: 'b' }],
    call: [YES('네, 그래 주세요', 'Yes, please'), NO('아니요, 문자만 주세요', 'No, texts only')],
    sum: [YES(), NO('고칠 게 있어요', 'Something to change')],
    fix: [{ ko: '보험', en: 'Insurance', v: 'ins' }, { ko: '날짜', en: 'Date', v: 'trip' }, { ko: '결과 받는 방법', en: 'Results', v: 'res' }, { ko: '알림', en: 'Reminders', v: 'noti' }],
    who: [YES(), NO()], cwho: [YES(), NO()], go: [YES('네, 괜찮아요', 'Yes, go ahead'), NO('지금은 어려워요', 'Not now')],
    rid: [{ ko: who.dobTxt.ko, en: who.dobTxt.en, v: 'demo' }],
    has: [YES('네, 받았어요', 'Yes, I have it'), NO('아직 못 받았어요', 'Not yet')],
    rec: [YES('네, 있어요', 'Yes, I have one'), NO('없어요', 'No')],
    upl: [{ ko: '아직 찍는 중이에요', en: 'Still taking photos', v: 'wait' }]
  };
  if (cv.step === 'q') {
    const q = A.QUESTIONS.find(z => z.id === cv.q); if (!q) return [];
    if (q.type === 'year' || q.type === 'hw') { const P = persona(), ex = exampleAnswer(q); if (ex == null) return []; return [q.type === 'hw' ? { ko: `${ex.height}cm, ${ex.weight}kg`, en: `${ex.height} cm, ${ex.weight} kg`, v: JSON.stringify(ex) } : { ko: `${ex}년`, en: String(ex), v: String(ex) }]; }
    return cvQOpts(q).map(o => ({ ko: o.ko, en: o.en, v: JSON.stringify(o.v), multi: q.type === 'multi' }));
  }
  return C[cv.step] || [];
}

/* ---------- the conversations ---------- */
function cvAsk(step, ids) { S.cv.step = step; cvSay(ids); }
function cvEnd(result, ids) { const cv = S.cv; cv.over = true; cv.result = result; cv.step = null; cvSay(ids, () => setTimeout(() => { if (S.cv === cv && S.screen === 'incall') cvFinish(result); }, 1100)); }
function cvAgain(yn) { const cv = S.cv; cvSay([cv.sprite === 'setup' ? (yn ? 'g_yn' : 'g_again') : (yn ? 'g_yn_r' : 'g_again_r')]); }
const CVSTEP = {};
CVSTEP.setup = {
  cons: (x, v) => { const a = v || cvYN(x) || (/동의/.test(cvC(x)) ? 'y' : null); if (a === 'y') { S.cv.d.cons = true; cvEnd('done', ['s_res_other', 's_done']); } else if (a === 'n') cvEnd('nocons', ['s_nocons']); else cvAgain(true); }
};
/* questions asked live, one at a time, in the order the engine wants them */
function cvUpload() {
  const cv = S.cv; if (cv.d.uploaded) return;
  cv.d.uploaded = true; S.p.answers.recordChoice = 'upload'; S.p.record = A.parseRecord(clone(recordFor()));
  if (S.jr) { const P = persona(); S.jr.uploaded = true; if (P) { S.p.birthYear = S.p.birthYear || P.birthYear; S.p.sex = S.p.sex || P.sex; } }
  cv.log.push({ w: 'sys', ko: '결과지 사진 2장을 보냈어요', en: 'Sent 2 photos of the report' });
  brTrim();
}
function cvQNext(pre) {
  const cv = S.cv; let q = currentQ(), g = 0;
  while (q && q.id === 'record' && g++ < 3) { q.apply(S.p, 'upload'); q = currentQ(); }
  const end = () => cvEnd('done', [...pre.filter(x => x !== 'a1' && x !== 'a2' && x !== 'a3'), cv.kind === 'care' ? 'c_end' : (cv.d.uploaded ? 'r_end' : 'r_end_nores')]);
  if (!q || cv.qn >= qBudget()) return end();
  const id = 'q_' + cvQKey(q); if (!cvClip(id)) return end();
  cv.q = q.id; cv.sel = []; cvAsk('q', [...pre, id]);
}
function cvQAns(x, v) {
  const cv = S.cv, q = A.QUESTIONS.find(z => z.id === cv.q); if (!q) return;
  let val = v != null ? JSON.parse(v) : cvQParse(q, x);
  if (val === undefined || (Array.isArray(val) && !val.length)) return cvSay([q.type === 'year' ? 'g_year' : q.type === 'hw' ? 'g_hw' : 'g_again_r']);
  if (q.type === 'multi' && val.length > 1) val = val.filter(z => z !== 'none');
  q.apply(S.p, val); if (!Q_BASIC.has(q.id)) cv.qn++; (cv.d.qs = cv.d.qs || []).push(q.id);
  const flag = q.id === 'symptoms' && val.some(z => z !== 'none');
  cvQNext([flag ? 'r_flag' : CV_ACKS[cv.qn % CV_ACKS.length]]);
}
CVSTEP.remind = {
  who: (x, v) => { const a = v || cvYN(x); if (a === 'y') { S.cv.d.idOk = true; cvAsk('has', ['r_why']); } else if (a === 'n') cvEnd('wrong', ['r_wrong']); else cvAgain(true); },
  rid: (x, v) => {
    const cv = S.cv, who = CV_WHO[cv.who]; const dob = v === 'demo' ? who.dob : cvDOB(x);
    if (!dob) return cvAgain();
    if (dob.join() === who.dob.join()) { cv.d.idOk = true; return cv.kind === 'care' ? cvAsk('rec', ['c_use', 'c_record']) : cvAsk('has', ['r_id_ok', 'r_why']); }
    cv.tries++; if (cv.tries < 2) cvAsk('rid', ['r_id_retry']); else cvEnd('idfail', [cv.kind === 'care' ? 'c_id_fail' : 'r_id_fail']);
  },
  has: (x, v) => { const c = cvC(x); const a = v || (/아직|못받|안왔|없어|아니|notyet|^no/.test(c) ? 'n' : /받았|있어|왔어|네|예|yes|got/.test(c) ? 'y' : null); if (a === 'y') cvAsk('upl', ['r_has']); else if (a === 'n') cvEnd('done', ['r2_none']); else cvAgain(true); },
  rec: (x, v) => { const a = v || cvYN(x) || (/있어|있습/.test(cvC(x)) ? 'y' : /없어|없습/.test(cvC(x)) ? 'n' : null); if (a === 'y') { if (persona() && persona().rawRecord) cvAsk('upl', ['r_has']); else { S.p.answers.recordChoice = 'none'; cvQNext(['c_rec_later']); } } else if (a === 'n') { S.p.answers.recordChoice = 'none'; cvQNext(['c_rec_no']); } else cvAgain(true); },
  upl: (x, v) => { if (v === 'sent' || (!v && /올렸|보냈|다했|됐어|done|sent|uploaded/.test(cvC(x)))) { cvUpload(); cvQNext(['r_got']); } else cvAsk('upl', ['r_wait']); },
  cwho: (x, v) => { const a = v || cvYN(x); if (a === 'y') cvAsk('go', ['c_why']); else if (a === 'n') cvEnd('wrong', ['r_wrong']); else cvAgain(true); },
  go: (x, v) => { const a = v || cvYN(x); if (a === 'y') cvAsk('rid', ['c_id']); else if (a === 'n') cvEnd('later', ['c_later']); else cvAgain(true); },
  q: cvQAns
};
CVSTEP.care = CVSTEP.remind;

/* ---------- start, answer, finish ---------- */
function cvBegin() {
  const cv = S.cv; cv.t0 = Date.now(); cvDictInit();
  clearInterval(CVCLK); CVCLK = setInterval(() => { const tm = $('#ctime'); if (!tm || !S.cv) return; const s = Math.floor((Date.now() - S.cv.t0) / 1000); tm.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 500);
  cv.before = evalMe();
  if (cv.kind === 'setup') cvAsk('cons', ['s_open', 's2_cons']);
  else if (cv.kind === 'remind') cvAsk('who', ['r_open']);
  else { basicsAccept(); cvAsk('cwho', [`c_open_${cv.who}`]); }
}
function cvAnswer(text, v, label) {
  const cv = S.cv; if (!cv || cv.over || !cv.step) return;
  text = String(text || '').trim(); if (!text && v == null) return;
  if (cv.talking) cvFlush(false);
  cv.log.push({ w: 'me', text: label || text });
  const H = CVSTEP[cv.kind][cv.step]; if (H) H(text, v);
  cvRender(); renderInspector();
}
function cvHang() {
  const cv = S.cv; if (!cv) return;
  cvFlush(false); cvHFStop();
  cvFinish(cv.over && cv.result ? cv.result : 'hang');
}
/* only what was actually said counts; nothing is saved without consent */
function cvFinish(result) {
  const cv = S.cv; if (!cv) return; callStop();
  const d = cv.d, J = S.jr, toast = m => inPhone(() => ptoast(m));
  S.cvLast = { kind: cv.kind, result, d: Object.assign({}, d), log: cv.log.slice(), at: Date.now() }; S.cv = null;
  if (cv.kind === 'setup') {
    if (result === 'done' && d.cons) {
      Object.assign(J, { setup: true, byPhone: true, partial: null, phone: J.phone || `${J.pcc} ${J.pnum}` });
      Object.assign(J.cons, { pi: 1, sens: 1, xfer: 1, call: 1 }); brTrim();
      S.screen = 'jhome'; renderPhone(); renderInspector(); toast(t('전화로 등록했어요.', 'Registered by phone.'));
      return;
    }
    J.partial = result === 'hang' ? { call: true } : null; S.screen = 'jqr'; renderPhone(); renderInspector();
    toast(result === 'nocons' ? t('동의하지 않으셔서 등록하지 않았어요. 받은 정보는 저장하지 않았어요.', 'Not registered because you did not agree. Nothing was saved.') : t('통화가 끝났어요. 등록되지 않았고, 받은 정보는 저장하지 않았어요.', 'Call ended. Not registered, and nothing was saved.'));
    return;
  }
  /* reminder call (Bridge) or outreach call (Care): answers given live are already applied */
  const n = (d.qs || []).length, nRec = S.p.record ? S.p.record.lines.filter(x => x.found.length).length : 0;
  if (n || d.uploaded) noteChange('record', cv.kind === 'care' ? t('한국어 AI 코디네이터 문진 전화', 'AI coordinator call in Korean') : t('한국어 AI 코디네이터 전화', 'AI coordinator call in Korean'), t(`통화로 ${n}개 답함${d.uploaded ? `, 결과지 ${nRec}개 항목` : ''}`, `${n} answers by phone${d.uploaded ? `, ${nRec} report findings` : ''}`), cv.before);
  if (J) { J.fromCall = n > 0 || !!d.uploaded; }
  if (!d.idOk || result === 'wrong' || result === 'later' || result === 'idfail') {
    S.screen = J ? 'jhome' : 'welcome'; renderPhone(); renderInspector();
    toast(result === 'later' ? t('알겠어요. 편하실 때 다시 할 수 있어요.', 'Okay. You can do this any time.') : t('통화가 끝났어요. 저장한 건 없어요.', 'Call ended. Nothing was saved.'));
    return;
  }
  const hasRec = !!S.p.record, left = currentQ();
  if (J && !hasRec) { S.screen = 'jhome'; renderPhone(); renderInspector(); toast(result === 'hang' ? t('통화가 중간에 끝났어요. 답하신 내용은 저장했어요.', 'The call ended early. Your answers are saved.') : t('답하신 내용을 저장했어요. 결과지가 오면 바로 안내를 만들어 드려요.', 'Answers saved. We will build your plan once the report arrives.')); return; }
  S.screen = left ? 'q' : 'plan'; renderPhone(); renderInspector();
  toast(result === 'hang' ? t('통화가 중간에 끝났어요. 남은 질문은 화면에서 이어서 답하실 수 있어요.', 'The call ended early. Answer the rest on screen.') : left ? t('통화로 답하신 내용을 반영했어요. 남은 질문만 화면에서 답해 주세요.', 'Your call answers are in. Just a few left on screen.') : t('통화로 답하신 내용으로 안내를 만들었어요.', 'Your plan is built from the call.'));
}

/* ---------- hands-free listening: like a phone call, the member just talks ----------
   Claude dictation inside the artifact, the browser speech API elsewhere. Started once from the tap on "accept",
   kept open for the whole call. Speech heard while the coordinator talks (or right after) is ignored, so the
   coordinator's own voice from the speaker is never taken as an answer. A short pause ends an answer. */
const HF = { want: false, on: false, mode: null, buf: '', t: null, aiEnd: 0, rec: null, kb: false, err: null };
const IS_SAFARI = /^((?!chrome|chromium|crios|edg|android).)*safari/i.test(navigator.userAgent || '');
const cvMicOK = () => (DICT && !DICTOFF) || (SRC && !SRFAIL);
function cvDeaf() { const cv = S.cv; return !cv || cv.over || !cv.step || cv.talking || Date.now() - HF.aiEnd < 700 || S.screen !== 'incall'; }
function cvLive(txt) { const el = $('#cvlive'); if (el) { el.textContent = txt.trim(); el.classList.toggle('on', !!txt.trim()); } }
function cvHFArm() { clearTimeout(HF.t); HF.t = setTimeout(cvHFSubmit, 1300); }
function cvHFClear() { clearTimeout(HF.t); HF.buf = ''; cvLive(''); }
function cvHFSubmit() {
  const txt = HF.buf.trim(); HF.buf = ''; cvLive('');
  if (!txt || cvDeaf()) return;
  const cv = S.cv, lastAi = [...cv.log].reverse().find(e => e.w === 'ai');
  if (lastAi && cvSim(txt, cvTxt(lastAi.id)) > 0.6) return;
  RLx(() => cvAnswer(txt));
}
async function cvDictInit() {
  if (DICT !== undefined) return; DICT = null;
  try {
    if (window.claude && typeof window.claude.use === 'function') {
      const d = await window.claude.use('dictation');
      if (d) {
        DICT = d;
        d.onPartial(({ text }) => { if (HF.mode !== 'dict' || cvDeaf()) return; cvLive(HF.buf + (text ? ' ' + text : '')); if (text) cvHFArm(); });
        d.onFinal(({ text }) => { if (HF.mode !== 'dict') return; if (cvDeaf()) { HF.buf = ''; return; } HF.buf = (HF.buf + text).replace(/^\s+/, ''); cvLive(HF.buf); cvHFArm(); });
        d.onState(({ state, reason }) => {
          if (HF.mode !== 'dict') return;
          if (state === 'listening') { HF.on = true; cvRender(); }
          if (state === 'idle') { HF.on = false; if (reason && reason !== 'stopped') HF.err = reason; if (reason === 'not_granted') DICTOFF = true; cvRender(); }
        });
      }
    }
  } catch (e) { DICT = null; }
  if (S.screen === 'incall' || S.screen === 'call') cvRender();
}
/* why the microphone is not listening, in words the member can act on */
function cvMicWhy() {
  if (HF.on) return '';
  if (DICT === undefined) return t('마이크를 준비하고 있어요. 잠시 뒤 마이크 버튼을 눌러 주세요.', 'Getting the microphone ready. Tap the microphone in a moment.');
  if (!DICT) {
    if (IS_SAFARI) return t('Safari에서는 말로 답하기가 안 돼요. 이 링크를 Chrome이나 Edge에서 열어 주세요.', 'Voice answers do not work in Safari. Open this link in Chrome or Edge.');
    if (!window.claude) return SRC && !SRFAIL ? '' : t('이 브라우저에서는 마이크를 쓸 수 없어요.', 'This browser cannot use the microphone here.');
    return t('여기서는 Claude 받아쓰기가 열리지 않아요. claude.ai를 Chrome이나 Edge 탭에서 열고, 이 데모를 만든 계정으로 로그인해서 보세요. Claude 데스크톱 앱이면 최신 버전의 메인 창에서만 돼요.', 'Claude dictation is not offered here. Open claude.ai in a Chrome or Edge tab, signed in to the account that owns this demo. In the desktop app it works only in the main window of the latest version.');
  }
  const e = HF.err;
  if (DICTOFF || e === 'not_granted') return t('마이크 허용이 꺼져 있어요. 아티팩트 오른쪽 위 메뉴의 권한에서 받아쓰기를 허용하고, 브라우저 주소창의 마이크 권한도 확인해 주세요.', 'Microphone access is off. Allow dictation in the artifact menu under Permissions, and check the browser microphone permission.');
  if (e === 'dismissed') return t('마이크 허용 창이 닫혔어요. 마이크 버튼을 누르면 다시 물어봐요.', 'The permission prompt was closed. Tap the microphone to be asked again.');
  if (e === 'unavailable') return t('이 계정에서는 한국어 받아쓰기를 열지 못했어요. 마이크 버튼을 누르면 기본 언어로 다시 시도해요.', 'Korean dictation is not available for this account. Tap the microphone to try your default language.');
  if (e === 'rate_limited') return t('다른 곳에서 받아쓰기를 쓰고 있어요. 잠시 뒤 마이크 버튼을 눌러 주세요.', 'Dictation is busy elsewhere. Tap the microphone in a moment.');
  if (e === 'hidden' || e === 'viewer_stopped' || e === 'time_limit') return t('듣기가 멈췄어요. 마이크 버튼을 누르면 다시 들어요.', 'Listening stopped. Tap the microphone to listen again.');
  if (e) return t('마이크가 소리를 받지 못했어요. 마이크가 연결돼 있는지 확인하고 마이크 버튼을 눌러 주세요.', 'The microphone did not pick anything up. Check it is connected and tap the microphone.');
  return t('마이크 버튼을 한 번 누르면 통화가 끝날 때까지 계속 들어요.', 'Tap the microphone once and it keeps listening until the call ends.');
}
/* get dictation ready on the first tap anywhere, so it is there before the call is answered */
document.addEventListener('pointerdown', () => { if (DICT === undefined) cvDictInit(); }, { once: true, capture: true });
/* must run inside the tap itself: nothing awaited before start() */
function cvHFStart() {
  HF.want = true; HF.kb = false;
  const ko = cvL() === 'ko';
  if (DICT && !DICTOFF) {
    HF.mode = 'dict';
    DICT.start(DICTLANG ? { language: ko ? 'ko' : 'en' } : undefined).then(() => { HF.on = true; cvRender(); }).catch(e => {
      HF.on = false; const c = e && e.code; HF.err = c || 'upstream_error';
      if (c === 'unavailable' && DICTLANG) DICTLANG = false;
      else if (c === 'not_granted') DICTOFF = true;
      cvRender();
      if (c !== 'stopped') inPhone(() => ptoast(c === 'not_granted' ? t('마이크를 쓸 수 없어요. 보기를 누르거나 입력해서 답해 주세요.', 'The microphone is off. Tap or type your answers.') : t('바로 듣기를 켜지 못했어요. 마이크 버튼을 한 번 눌러 주세요.', 'Could not start listening. Tap the microphone once.')));
    });
    return true;
  }
  if (SRC && !SRFAIL) {
    HF.mode = 'sr';
    const go = () => {
      let r; try { r = new SRC(); } catch (e) { SRFAIL = true; HF.on = false; cvRender(); return; }
      r.lang = ko ? 'ko-KR' : 'en-US'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
      r.onresult = ev => {
        if (cvDeaf()) { HF.buf = ''; return; }
        let fin = '', mid = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) { const res = ev.results[i]; if (res.isFinal) fin += res[0].transcript; else mid += res[0].transcript; }
        if (fin) HF.buf = (HF.buf + ' ' + fin).trim();
        cvLive(HF.buf + (mid ? ' ' + mid : '')); if (fin || mid) cvHFArm();
      };
      r.onerror = ev => { HF.err = 'sr_' + ev.error; if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed' || ev.error === 'audio-capture') { SRFAIL = true; HF.want = false; inPhone(() => ptoast(t('마이크를 쓸 수 없어요. 보기를 누르거나 입력해서 답해 주세요.', 'The microphone is off. Tap or type your answers.'))); } };
      r.onstart = () => { HF.on = true; cvRender(); };
      r.onend = () => { HF.rec = null; if (HF.want && !SRFAIL && S.cv && S.screen === 'incall') setTimeout(() => { if (HF.want && S.cv) go(); }, 150); else { HF.on = false; cvRender(); } };
      try { r.start(); HF.rec = r; } catch (e) { SRFAIL = true; HF.on = false; cvRender(); }
    };
    go(); return true;
  }
  return false;
}
function cvHFStop() {
  HF.want = false; HF.on = false; cvHFClear();
  try { if (DICT && DICT.active()) DICT.stop().catch(() => { }); } catch (e) { }
  try { if (HF.rec) HF.rec.stop(); } catch (e) { } HF.rec = null; HF.mode = null;
}
const cvMicStop = () => cvHFStop();
function cvMic() { if (HF.on || HF.want && HF.mode === 'sr') { cvHFStop(); cvRender(); } else cvHFStart(); }
/* ---------- screens ---------- */
function rCall(b) {
  cvDictInit();
  const cv = S.cv, why = { setup: t(`방금 ${S.jr && S.jr.phone ? S.jr.phone : ''} 번호로 전화를 요청하셨어요`, `You just asked for a call${S.jr && S.jr.phone ? ' at ' + S.jr.phone : ''}`), remind: t(`${jdTxt(0)} 등록할 때 전화 받기에 동의하셨어요`, `You agreed to calls when you registered on ${jdTxt(0)}`), care: t('퍼시픽 한빛 메디컬그룹과 함께하는 안심 케어', 'Ansim Care, with Pacific Hanbit Medical Group') }[cv.kind];
  b.innerHTML = `<div class="call in"><div class="call-top"><div class="call-av ring">${SYM(84)}</div><div class="call-nm">${cvOrg()}</div><div class="call-st">${t('AI 음성 전화, 한국어', 'AI voice call, in Korean')}</div><div class="call-why">${esc(why)}</div></div>
  <div class="call-ans"><button class="cbtn red" data-act="cvdecline" aria-label="${t('거절', 'Decline')}">${ic('phone')}</button><button class="cbtn green" data-act="cvaccept" aria-label="${t('받기', 'Accept')}">${ic('phone')}</button></div>
  <div class="call-lbl"><span>${t('거절', 'Decline')}</span><span>${t('받기', 'Accept')}</span></div></div>`;
}
function cvLogHTML() {
  const cv = S.cv, L = cvL(); let prev = null;
  return cv.log.map((e, i) => {
    if (e.w === 'sys') { prev = 'sys'; return `<div class="cv-sys">${ic('camera', 'sm')}${esc(L === 'ko' ? e.ko : e.en)}</div>`; }
    const head = prev !== e.w; prev = e.w;
    const last = i === cv.log.length - 1 && e.w === 'ai' && cv.talking;
    const txt = e.w === 'ai' ? cvTxt(e.id) : e.text;
    return `<div class="cv-b ${e.w} ${last ? 'now' : ''}">${head ? `<span class="who">${e.w === 'ai' ? t('하나 (AI 코디네이터)', 'Hana (AI coordinator)') : t('나 (고객)', 'Me (member)')}</span>` : ''}<p>${esc(txt)}</p></div>`;
  }).join('');
}
function cvAnsHTML() {
  const cv = S.cv; if (cv.over || !cv.step) return `<div class="cv-ans end"><p>${cv.over ? t('통화를 마무리하는 중이에요', 'Wrapping up the call') : ''}</p></div>`;
  const L = cvL(), ch = cvChips(), multi = ch.length && ch[0].multi;
  const chips = ch.map((c, i) => multi ? `<button class="cv-chip tog" data-act="cvtog" data-v="${esc(c.v)}" aria-pressed="${cv.sel.includes(c.v)}">${esc(L === 'ko' ? c.ko : c.en)}</button>` : `<button class="cv-chip" data-act="cvans" data-v="${i}">${esc(L === 'ko' ? c.ko : c.en)}</button>`).join('');
  const upl = cv.step === 'upl' ? `<button class="cv-up" data-act="cvupl">${ic('camera')}<span><b>${t('결과지 사진 보내기', 'Send report photos')}</b><small>${t('문자로 받은 링크를 연 셈이에요', 'As if you opened the texted link')}</small></span></button>` : '';
  const manual = `${chips ? `<div class="cv-chips">${chips}${multi ? `<button class="cv-chip ok" data-act="cvmulti" ${cv.sel.length ? '' : 'disabled'}>${t('이렇게 답할게요', 'That is my answer')}</button>` : ''}</div>` : ''}
  <form class="cv-in" data-cvform="1" autocomplete="off"><input id="cvtxt" type="text" placeholder="${t('입력해서 답하기', 'Type your answer')}" aria-label="${t('답변', 'Your answer')}">${cvMicOK() && !HF.on ? `<button type="button" class="cv-mic" data-act="cvmic" aria-label="${t('말로 답하기 켜기', 'Turn on voice answers')}">${ic('mic')}</button>` : ''}<button type="submit" class="cv-send" aria-label="${t('보내기', 'Send')}">${ic('send')}</button></form>`;
  if (HF.on) {
    return `<div class="cv-ans hf">${upl}<div class="cv-listen ${cv.talking ? 'wait' : ''}"><span class="cv-pulse" aria-hidden="true"></span><b>${cv.talking ? t('하나가 말하고 있어요', 'Hana is speaking') : t('듣고 있어요. 그냥 말씀하세요', 'Listening. Just answer out loud')}</b><button class="cv-kb" data-act="cvkb">${HF.kb ? t('닫기', 'Close') : t('키보드', 'Keyboard')}</button></div><p class="cv-live" id="cvlive" aria-live="polite"></p>${HF.kb ? manual : ''}</div>`;
  }
  const why = cvMicWhy(), canMic = cvMicOK() || DICT === undefined;
  return `<div class="cv-ans">${upl}${canMic && DICT !== undefined ? `<button class="cv-micbig" data-act="cvmic">${ic('mic')}<span><b>${t('마이크 켜기', 'Turn on microphone')}</b><small>${t('한 번만 누르면 통화 끝까지 계속 들어요', 'One tap, and it listens until the call ends')}</small></span></button>` : ''}${why ? `<p class="cv-why">${ic('info', 'sm')}${esc(why)}</p>` : ''}<div class="cv-hint">${t('보기를 누르거나 입력해서 답할 수도 있어요', 'You can also tap or type an answer')}</div>${manual}</div>`;
}
function rIncall(b) {
  const cv = S.cv; if (!cv) { b.innerHTML = ''; return; }
  const s = Math.floor((Date.now() - (cv.t0 || Date.now())) / 1000);
  b.innerHTML = `<div class="call live cv"><div class="cv-top"><div class="call-av">${SYM(40)}</div><div class="cv-id"><b>${cvOrg()}</b><span><span id="ctime">${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}</span><span class="cv-rec"><i></i>${t('녹음 중', 'Recording')}</span></span></div><div class="wv ${cv.talking ? 'talk' : ''}" id="cwave" aria-hidden="true">${'<i></i>'.repeat(7)}</div></div>
  <div class="cv-log" id="cvlog" aria-live="polite">${cvLogHTML()}</div>${cvAnsHTML()}
  <div class="cv-ctl"><button class="cv-skip" data-act="cvskip" ${cv.talking ? '' : 'disabled'}>${ic('skip', 'sm')}${t('안내 건너뛰기', 'Skip line')}</button><button class="cbtn red sm" data-act="cvhang" aria-label="${t('통화 종료', 'End call')}">${ic('phone')}</button><span class="cv-sp"></span></div></div>`;
  const lg = $('#cvlog'); if (lg) lg.scrollTop = lg.scrollHeight;
}
function cvRender() {
  if (S.screen !== 'incall' || !S.cv) return;
  const b = $('#pbody'); RL = phoneLang(); try { rIncall(b); } finally { RL = null; }
}
/* ---------- events ---------- */
function cvAct(act, v) {
  const M = {
    cvaccept: () => { cvHFStart(); S.screen = 'incall'; renderPhone(); renderInspector(); cvBegin(); },
    cvkb: () => { HF.kb = !HF.kb; cvRender(); if (HF.kb) { const i = $('#cvtxt'); if (i) i.focus(); } },
    cvdecline: () => { const k = S.cv.kind; S.cv = null; if (k === 'setup') { S.screen = 'jqr'; renderPhone(); inPhone(() => ptoast(t('전화를 거절하셨어요. 화면으로 하셔도 돼요.', 'Call declined. You can use the screens instead.'))); } else if (k === 'remind') { S.jr.declined++; S.screen = 'jlock'; renderPhone(); inPhone(() => ptoast(t('괜찮아요. 내일 같은 시간에 다시 전화드릴게요.', "No problem. We'll call again tomorrow at the same time."))); } else { S.screen = 'welcome'; renderPhone(); } renderInspector(); },
    cvans: () => { const c = cvChips()[+v]; if (c) RLx(() => cvAnswer(cvL() === 'ko' ? c.ko : c.en, c.v, cvL() === 'ko' ? c.ko : c.en)); },
    cvtog: () => { const cv = S.cv; if (v === '"none"') cv.sel = ['"none"']; else { cv.sel = cv.sel.filter(x => x !== '"none"'); cv.sel = cv.sel.includes(v) ? cv.sel.filter(x => x !== v) : cv.sel.concat(v); } cvRender(); },
    cvmulti: () => { const cv = S.cv, ch = cvChips(), vals = cv.sel.map(x => JSON.parse(x)); const lab = ch.filter(c => cv.sel.includes(c.v)).map(c => cvL() === 'ko' ? c.ko : c.en).join(', '); cvAnswer(lab, JSON.stringify(vals), lab); },
    cvupl: () => { const cv = S.cv; if (cv.step !== 'upl') return; if (cv.talking) cvFlush(false); cvUpload(); cvQNext(['r_got']); cvRender(); renderInspector(); },
    cvskip: () => { cvFlush(true); cvRender(); },
    cvmic: () => cvMic(),
    cvhang: () => cvHang()
  };
  if (!M[act]) return false;
  if (!S.cv && act !== 'cvaccept') return true;
  M[act](); return true;
}
const RLx = fn => { RL = phoneLang(); try { fn(); } finally { RL = null; } };
document.addEventListener('submit', e => { if (e.target.dataset && e.target.dataset.cvform) { e.preventDefault(); const i = $('#cvtxt'); const v = i ? i.value : ''; if (v.trim()) { cvHFClear(); RLx(() => cvAnswer(v)); } } });

/* ---------- inspector: what the coordinator has written down ---------- */
function iCall() {
  const cv = S.cv, last = S.cvLast; const src = cv || last; if (!src) return '';
  const d = src.d, who = CV_WHO[(cv && cv.who) || 'kim'];
  const yn = x => x == null ? '<span class="muted">-</span>' : x ? t('예', 'Yes') : t('아니요', 'No');
  const rows = src.kind === 'setup' ? [
    [t('전화한 번호', 'Number called'), (S.jr && S.jr.phone) || '-'],
    [t('동의 (개인정보, 건강정보, 국외 이전)', 'Consent (personal, health, transfer)'), yn(d.cons)]
  ] : [
    [t('본인 확인', 'Identity'), d.idOk ? t('일치', 'Matched') : '-'],
    [t('결과지', 'Report'), d.uploaded ? t('통화 중 받음', 'Received during call') : '-'],
    [t('통화로 답한 질문', 'Answered by phone'), String((d.qs || []).length)]
  ];
  const status = cv ? (cv.over ? t('마무리 중', 'Ending') : t('통화 중', 'On the call')) : ({ done: t('완료', 'Completed'), hang: t('중간에 끊김', 'Hung up early'), nocons: t('동의 안 함', 'No consent'), idfail: t('본인 확인 실패', 'Identity failed'), wrong: t('다른 사람', 'Wrong person'), later: t('나중에', 'Later') })[last.result];
  const hint = cv ? `<div class="know">${ic('info')}<span>${src.kind === 'setup' ? t('번호를 남긴 분께 바로 걸어요. 동의는 한 번에 받고, 자세한 내용은 문자로 보내요. 인사부터 마무리까지 세 번이면 끝나요.', 'We call the number left on screen. Consent is asked once, with details by text. Three turns from hello to done.') : t(`등록 기록은 ${who.name}, ${who.dobTxt.ko}예요. 질문은 엔진이 지금 가장 필요하다고 보는 순서로 하나씩 나와요.`, `On file: ${who.name}, ${who.dobTxt.en}. Questions come one at a time in the order the engine needs them.`)}</span></div>` : '';
  return `<div class="icall"><div class="icall-h"><b>${t('통화에서 받아 적은 것', 'What the call captured')}</b><span class="badge ${cv ? 'b-brand' : 'b-gray'}">${esc(status || '')}</span></div><dl>${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${typeof v === 'string' && v.startsWith('<') ? v : esc(v)}</dd></div>`).join('')}</dl>${hint}</div>`;
}
