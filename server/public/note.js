/* The member's English note on a page of its own, so the phone's own print (and "save as PDF") works: printing an
   embedded frame is unreliable on iPhones and does nothing in Android in-app browsers. The session comes from the
   member page that opened this one (same origin), or from the link kept on this phone; nothing travels in the URL
   except the report id. */
'use strict';
(async function () {
  const $ = id => document.getElementById(id);
  const say = t => { $('msg').textContent = t; };
  if (/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent)) say('카카오톡 같은 앱 안에서는 인쇄가 안 될 수 있어요. 메뉴의 "다른 브라우저로 열기"를 눌러 Safari나 Chrome에서 열어 주세요.');
  $('p').onclick = () => window.print();
  $('x').onclick = () => { if (window.opener) window.close(); else location.href = '/upload/'; };
  const id = new URLSearchParams(location.hash.slice(1)).get('r');
  let session = null;
  try { session = window.opener && window.opener.ANSIM_SESSION && window.opener.ANSIM_SESSION(); } catch (e) { /* another origin or closed */ }
  if (!session) {
    try {
      const qr = localStorage.getItem('ansim.link');
      if (qr) { const r = await fetch('/api/m/start', { headers: { 'X-Ansim-Token': qr }, cache: 'no-store' }); if (r.ok) session = (await r.json()).session; }
    } catch (e) { /* no storage or offline */ }
  }
  const fail = () => { $('note').innerHTML = ''; say('노트를 열 수 없어요. 처음 화면에서 "영문 노트 보기"를 다시 눌러 주세요.'); };
  if (!session || !/^R-[0-9a-f]+$/.test(id || '')) return fail();
  let n;
  try { const r = await fetch(`/api/m/reports/${id}/note`, { headers: { Authorization: 'Bearer ' + session }, cache: 'no-store' }); if (!r.ok) return fail(); n = await r.json(); } catch (e) { return fail(); }
  // the note page is built and escaped by the server (server/note.js noteHtml); no scripts in it
  const doc = new DOMParser().parseFromString(n.html, 'text/html');
  document.title = doc.title;
  doc.querySelectorAll('style').forEach(s => document.head.appendChild(s));
  $('note').innerHTML = doc.body.innerHTML;
  document.querySelectorAll('#note a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
})();
