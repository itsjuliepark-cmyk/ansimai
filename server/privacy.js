/* The privacy policy page (개인정보 처리방침), built from the consent text the server uses, so the two never disagree.
   It covers what PIPA Article 30 asks a processor to publish, including the overseas transfer details of Article 28-8
   (items, country, timing and method, recipients, purpose and retention, how to refuse). Draft until counsel reviews
   the consent text; the page says so while the text's status is not 'approved'. */
'use strict';
const consent = require('./consent.js');

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function page(cfg) {
  const t = consent.text(cfg.consentVersion), by = Object.fromEntries(t.items.map(i => [i.id, i]));
  const row = (item, label) => { const r = (by[item] ? by[item].rows : []).find(x => x[0] === label); return r ? r[1] : ''; };
  const fill = s => esc(s).replace(/\[연락처 이메일\]/g, esc(cfg.contact || '[연락처 이메일]')).replace(/\[파일럿 종료일\]/g, esc(cfg.pilotEnd || '[파일럿 종료일]'));
  const table = rows => `<table>${rows.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${fill(b)}</td></tr>`).join('')}</table>`;
  const draft = t.status !== 'approved';
  const sections = [
    ['1. 처리하는 곳과 연락처', `<p>안심 파일럿 팀이 처리해요. 법인이 아닌 하버드 학생 팀이 운영하는 무료 파일럿이고, 검진센터의 서비스가 아니에요.</p><p>개인정보 보호 담당: 박수연. 문의, 열람, 정정, 삭제, 처리 정지, 동의 철회 요청: ${fill('[연락처 이메일]')}</p>`],
    ['2. 처리 목적과 항목', table([['수집 항목', row('collect', '수집 항목')], ['이용 목적', row('collect', '이용 목적')], ['건강정보(민감정보)', row('sensitive', '처리 항목')], ['건강정보 이용 목적', row('sensitive', '이용 목적')]])],
    ['3. 보유 기간과 파기', `${table([['보유 기간', row('collect', '보유 기간')]])}<p>파기는 서버의 암호화된 기록과 파일을 지우는 방식으로 해요. 매일 만드는 암호화 백업은 7일 동안만 보관해서, 지운 기록은 7일 안에 백업에서도 사라져요. 동의와 철회 사실의 기록, 개인을 알아볼 수 없는 통계 숫자, 접근 기록은 법에서 정한 기간 동안 남겨요.</p>`],
    ['4. 국외 이전', table(by.overseas ? by.overseas.rows : [])],
    ['5. 제3자 제공', '<p>개인정보를 제3자에게 제공하지 않아요. 검진센터와도 개인정보를 주고받지 않아요. 위 4번의 업체는 일을 맡긴 곳이에요.</p>'],
    ['6. 정보주체의 권리와 행사 방법', `<p>언제든 열람, 정정, 삭제, 처리 정지를 요구하실 수 있어요. 받으신 링크 화면의 '동의 철회'를 누르시면 올리신 결과지, 판독 결과, 노트가 바로 지워져요. ${fill('[연락처 이메일]')}로 요청하셔도 돼요.</p>`],
    ['7. 안전성 확보 조치', '<ul><li>모든 건강정보와 신원 정보는 항목별로 암호화해 저장하고, 신원과 건강정보를 따로 보관함</li><li>담당자 2명만 접근하고, 담당자는 2단계 인증으로 로그인함</li><li>누가 언제 어떤 기록을 열람했는지 위조할 수 없는 접근 기록으로 남김</li><li>모든 통신은 암호화(https)함. AI 업체에는 입력을 학습에 쓰지 않는 계약 조건의 계정으로만 보냄</li></ul>'],
    ['8. 유출 시 조치', `<p>개인정보가 유출된 것을 알게 되면 지체 없이(72시간 안에) 해당 정보주체께 알리고, 법에서 정한 경우 개인정보보호위원회나 한국인터넷진흥원에 신고해요.</p>`],
    ['9. 처리방침 변경', `<p>이 처리방침은 동의서 ${esc(t.version)}을 기준으로 해요. 바뀌면 이 페이지에 알려 드려요.</p>`]
  ];
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>안심 파일럿 개인정보 처리방침</title><link rel="stylesheet" href="/upload/app.css"></head><body class="doc"><main class="docmain">
<h1>안심 파일럿 개인정보 처리방침</h1>
${draft ? '<p class="draftnote">법률 검토 전 초안이에요. 검토가 끝나면 이 표시가 사라져요.</p>' : ''}
${sections.map(([h, b]) => `<h2>${esc(h)}</h2>${b}`).join('\n')}
<p class="mut"><a href="/upload/">결과지 올리기 화면으로</a></p>
</main></body></html>`;
}

module.exports = { page };
