/* ------------------------------------------------------------ report reading engine
   Photo or PDF of a Korean checkup report -> Claude reads it into a fixed vocabulary -> privacy scrub ->
   range checks -> US codes -> the same raw record shape the rules engine already parses.
   Layers: intake (images, PDF pages and text layer), extraction (Claude, JSON only), normalization (this file). */
const RD_CANON = [
  // k, Korean canonical label (what A.parseRecord understands), US term, LOINC, plausible range
  ['height', '키', 'Height', '8302-2', [120, 210]],
  ['weight', '몸무게', 'Body weight', '29463-7', [25, 200]],
  ['waist', '허리둘레', 'Waist circumference', '8280-0', [50, 160]],
  ['bp', '혈압', 'Blood pressure', '85354-9', null],
  ['fpg', '공복혈당', 'Fasting glucose', '1558-6', [40, 500]],
  ['a1c', '당화혈색소', 'Hemoglobin A1c', '4548-4', [3.5, 18]],
  ['tc', '총콜레스테롤', 'Total cholesterol', '2093-3', [80, 450]],
  ['hdl', 'HDL 콜레스테롤', 'HDL cholesterol', '2085-9', [15, 150]],
  ['ldl', 'LDL 콜레스테롤', 'LDL cholesterol', '2089-1', [20, 350]],
  ['tg', '중성지방', 'Triglycerides', '2571-8', [20, 2000]],
  ['ast', 'AST (SGOT)', 'AST', '1920-8', [5, 2000]],
  ['alt', 'ALT (SGPT)', 'ALT', '1742-6', [3, 2000]],
  ['ggt', '감마지티피', 'GGT', '2324-2', [3, 2000]],
  ['plt', '혈소판', 'Platelet count', '777-3', [10, 1000]],
  ['hb', '혈색소', 'Hemoglobin', '718-7', [5, 22]],
  ['cr', '크레아티닌', 'Creatinine', '2160-0', [0.2, 15]],
  ['egfr', '신사구체여과율', 'eGFR', '69405-9', [3, 150]],
  ['uprot', '요단백', 'Urine protein (dipstick)', '20454-5', null],
  ['hbsag', 'B형간염 표면항원', 'Hepatitis B surface antigen', '5196-1', null],
  ['antihbs', 'B형간염 표면항체', 'Hepatitis B surface antibody', '16935-9', null],
  ['antihbc', 'B형간염 코어항체 (anti-HBc)', 'Hepatitis B core antibody', '13952-7', null],
  ['hcv', 'C형간염 항체', 'Hepatitis C antibody', '16128-1', null],
  ['hp_igg', '헬리코박터 IgG 항체', 'H. pylori IgG antibody', '', null],
  ['hp_direct', '헬리코박터 CLO 검사', 'H. pylori rapid urease (CLO) or breath test', '', null],
  ['egd', '위내시경', 'Upper endoscopy (EGD)', '', null],
  ['ugi', '위장조영촬영', 'Upper GI barium series', '', null],
  ['colo', '대장내시경', 'Colonoscopy', '', null],
  ['fit', '분변잠혈', 'Fecal immunochemical test', '29771-3', null],
  ['abd_us', '복부초음파', 'Abdominal ultrasound', '', null],
  ['thy_us', '갑상선 초음파', 'Thyroid ultrasound', '', null],
  ['mammo', '유방촬영술', 'Mammogram', '', null],
  ['breast_us', '유방초음파', 'Breast ultrasound', '', null],
  ['dxa', '골밀도', 'Bone density (DXA)', '', null],
  ['pap', '자궁경부 세포검사', 'Cervical cytology', '', null],
  ['cxr', '흉부 X선', 'Chest X-ray', '', null],
  ['ldct', '저선량 흉부CT', 'Low-dose chest CT', '', null],
  ['hbeag', 'B형간염 e항원', 'Hepatitis B e antigen', '13954-3', null],
  ['hpv', 'HPV 검사', 'HPV test (high-risk types)', '', null],
  ['ecg', '심전도', 'Electrocardiogram', '11524-6', null],
  ['cac', '관상동맥 석회화 점수', 'Coronary artery calcium score', '', null],
  // results that come back from US visits (care loop)
  ['uacr', '소변 알부민/크레아티닌 비', 'Urine albumin-to-creatinine ratio', '9318-7', [0, 5000]],
  ['hbvdna', 'HBV DNA', 'Hepatitis B virus DNA, quantitative', '', null],
  ['igra', 'IGRA 결핵 혈액검사', 'TB blood test (IGRA, QuantiFERON or T-SPOT)', '', null],
  ['liver_mri', '간 MRI', 'Liver or abdominal MRI or CT report', '', null],
  ['breast_bx', '유방 조직검사', 'Breast biopsy pathology', '', null]
].map(([k, ko, en, loinc, range]) => ({ k, ko, en, loinc, range }));
// read and coded, but not used by the risk rules
const RD_REF = [
  ['afp', 'AFP', 'Alpha-fetoprotein', '1834-1'], ['cea', 'CEA', 'Carcinoembryonic antigen', '2039-6'], ['psa', 'PSA', 'Prostate-specific antigen', '2857-1'],
  ['ca199', 'CA19-9', 'CA 19-9', '24108-3'], ['tsh', 'TSH', 'Thyroid-stimulating hormone', '3016-3'], ['uric', '요산', 'Uric acid', '3084-1'], ['wbc', '백혈구', 'White blood cell count', '6690-2'],
  ['ferritin', '페리틴', 'Ferritin', '2276-4'], ['mcv', '평균적혈구용적 (MCV)', 'Mean corpuscular volume', '787-2']
].map(([k, ko, en, loinc]) => ({ k, ko, en, loinc, ref: true }));
const RD_BY = Object.fromEntries(RD_CANON.concat(RD_REF).map(c => [c.k, c]));
const RD_PII = /성명|이름|주민|등록번호|환자\s*번호|차트|연락처|전화|휴대|주소|이메일|e-?mail/i;

function rdPrompt(map, pdfText, part, textOnly) {
  const keys = RD_CANON.concat(RD_REF).map(c => `${c.k} = ${c.ko} (${c.en})`).join('\n');
  return `You read health checkup reports and medical test records for a US care team: Korean checkup reports (건강검진 결과통보서), US lab results, patient-portal screens (MyChart and similar), endoscopy, colonoscopy, imaging and pathology reports, and checkup reports from China, Taiwan, Japan, Vietnam, the Philippines, India or Mexico. ${textOnly ? 'There are no images: read the text layer of ONE PDF document below.' : 'The attached images come from ONE document or one set of records.'}${part ? ` This is part ${part[0]} of ${part[1]}: the other pages are read separately, so some tests will not be on these pages. That is expected.` : ''}
${textOnly ? 'Pages (use these page numbers, not numbers printed on the page):' : 'Image to page map (use these page numbers, not numbers printed on the page):'}
${map}
${pdfText ? (textOnly ? `\nThe text layer of these pages. It holds the exact characters; table columns may run together on one line, so keep this exam's column apart from past columns and reference ranges.\n<pdf_text>\n${pdfText.slice(0, 24000)}\n</pdf_text>\n` : `\nThe PDF also has this text layer for the same pages. It holds the exact characters but may be out of order; prefer its numbers when it clearly matches the image.\n<pdf_text>\n${pdfText.slice(0, 14000)}\n</pdf_text>\n`) : ''}
Return ONLY one JSON object, no prose, no code fences:
{"center": string, "exam_type": string, "patient_sex": "F" or "M" or "", "patient_birth_year": number or null, "exam_date": "YYYY-MM-DD" or "", "result_date": "YYYY-MM-DD" or "", "origin": "kr" or "us" or "other", "marks_abnormal": boolean, "summary": string, "items": [{"key": string, "label": string, "value": string, "value_ko": string, "unit": string, "ref": string, "flag": string, "date": string, "past": [{"date": "YYYY-MM-DD", "value": string}], "page": number, "img": number, "y": number, "source": "detail" or "summary", "confidence": number}], "unreadable": [string]}

Rules
1. One item per test result. key must be one of the keys below, or "other" for any other test.
${keys}
2. label = the test name exactly as printed. value = the result exactly as printed, in the document's language, with numbers as printed (for example "음성 (2.1)", "Non-reactive", "134 / 82", "6.1"). value_ko = the same result restated in Korean checkup wording with every number and unit unchanged (Negative or Non-reactive = 음성, Positive or Reactive = 양성, "2 tubular adenomas removed" = "관상선종 2개 절제"); for a Korean document copy value. unit and ref (reference range) as printed, or "". origin = kr for a Korean document, us for a US one, other for any other country.
3. flag = H, L or 양성 when the document itself marks the result high, low, abnormal or positive (in any language), otherwise "". Do not judge results yourself.
4. Endoscopy, ultrasound, X-ray, mammogram and cytology: value = the full finding sentences as printed. Put biopsy or pathology results and the words saying whether a biopsy was done into the same value (for example "... 조직검사 미시행."). Keep grading codes exactly as printed inside value: BI-RADS or C categories ("C3", "BI-RADS 4A"), K-TIRADS, Lung-RADS, Agatston calcium scores, HPV types (16, 18, other high-risk), sizes with their units.
5. page = the page number from the map where the result is printed. source = "detail" for a result table or reading section, "summary" for the overall summary or doctor's comments (종합 소견, 종합 판정).
6. On these pages, if a test appears in both the summary and the detailed results, output only the detail. If it appears only in the summary, output it with source "summary" and copy only what is printed.
7. Past results. Many tables print past results in extra columns next to this exam's result (이전 결과, 전회, previous). value is ALWAYS this exam's column. Put the past columns in past, one entry per column with that column's date, newest first; leave past [] when there are none. If a test has no result in this exam's column but appears only in a past column or in a separate history section (for example 과거 검사 이력), output it as its own item with date = its own date (YYYY-MM-DD). Otherwise date = "".
8. Skip pages with no results (cover, table of contents, explanations, advertisements).
9. Never output the patient's name, resident registration number (주민등록번호), Social Security number, medical record or chart number, insurance member ID, phone, address or email, not even inside other fields.
10. Never guess. If a value is visible but cut off, blurry or covered, lower confidence (0 to 1) and say which test and page in unreadable. Do not list tests that are simply not on these pages. Do not calculate values that are not printed.
11. Rows: photos can be tilted. Follow each row straight across from its label: the value, unit, reference range and mark on that row belong together, and the row above or below does not. Read every digit and decimal point. If the high/low mark you see disagrees with the number you read, look at that row again before writing it.
12. patient_sex and patient_birth_year = the sex (F or M) and year of birth of the person examined: from 성별 and 생년월일 or 나이 when printed, otherwise from a masked resident registration number (주민등록번호 YYMMDD-G******: 19YY when G is 1 or 2, 20YY when G is 3 or 4; G 1 or 3 is M, 2 or 4 is F). Output only the year and the sex, never the number itself. "" and null when neither is printed.
12b. summary = the overall summary or doctor's comments (종합 소견, 종합 판정) copied as printed, without any names; "" if there is none on these pages. result_date = the date printed above this exam's result column, if any. marks_abnormal = true when the result tables mark abnormal results at all (a 판정 column, H or L, arrows, ▲▼●, red or bold numbers), even if no result here is marked.
13. img = the Image number (from the map) where the result is printed; y = how far down that image its row is, from 0 (top) to 1 (bottom), two decimals. With no images, img = 0 and y = 0.
15. Keep it short: no spaces or line breaks between JSON fields, and "" or [] for empty fields. If the list is long, still finish every item you start.
14. Go through every image from top to bottom and every table on it. A page often holds several tables (measurements, blood tests, infection and urine tests, tumour markers, imaging and endoscopy); do not skip a table because it starts right under a page header. Strips of one page overlap a little: a row at the bottom of one strip and the top of the next is one result, listed once.`;
}

/* ---------- intake ---------- */
let RD_PDF = null, RD_CMAPS = null;
// Korean CMaps for PDFs whose CJK fonts are not embedded, packed as one JSON file (base64)
class RdBin {
  constructor(o) { this.cMapUrl = o && o.cMapUrl; }
  async fetch({ kind, filename }) {
    if (kind !== 'cMapUrl') throw new Error('not bundled: ' + kind);
    RD_CMAPS = RD_CMAPS || fetch('pdfjs/cmaps-ko.json').then(r => r.json());
    const b = (await RD_CMAPS)[String(filename).replace(/\.bcmap$/, '')];
    if (!b) throw new Error('no CMap ' + filename);
    return Uint8Array.from(atob(b), ch => ch.charCodeAt(0));
  }
}
// pdf.js 6.5 calls recent JavaScript (Map.getOrInsertComputed, Math.sumPrecise, Promise.try, Uint8Array base64) without
// checking. A browser that has them gets the fast modern build; an older phone gets the legacy build with polyfills
// (pdfjs/legacy/, about ten times slower, so never the default)
const rdPdfModern = () => typeof Map.prototype.getOrInsertComputed === 'function' && typeof Math.sumPrecise === 'function' && typeof Promise.try === 'function'
  && typeof Promise.withResolvers === 'function' && typeof Uint8Array.fromBase64 === 'function' && typeof Uint8Array.prototype.toHex === 'function';
async function rdPdfLib() {
  if (RD_PDF) return RD_PDF;
  const dir = rdPdfModern() ? 'pdfjs/' : 'pdfjs/legacy/';
  const lib = await import(new URL(dir + 'pdf.min.js', location.href).href);
  lib.GlobalWorkerOptions.workerSrc = new URL(dir + 'pdf.worker.min.js', location.href).href;
  return (RD_PDF = lib);
}
// decode any picked image to a canvas: createImageBitmap first, <img> as the fallback (Safari reads HEIC this way)
async function rdDecode(f) {
  try { const bmp = await createImageBitmap(f); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); return c; } catch (e) { }
  const url = URL.createObjectURL(f);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); return c;
  } catch (e) { throw Object.assign(new Error('format'), { code: 'format' }); } finally { URL.revokeObjectURL(url); }
}
// The platform downsizes each image to about 1.2 megapixels. So a page is cut into horizontal strips (with a little overlap)
// until the page reads at about 1400 px wide, small sources are enlarged up to 2x, and a phone photo is first cropped to
// the paper and its light evened out. Strips with nothing on them are not sent.
const RD_MP = 1.15e6, RD_READ_W = 1400, RD_UP = 2;
const rdCanvas = (w, h) => { const k = document.createElement('canvas'); k.width = Math.max(1, Math.round(w)); k.height = Math.max(1, Math.round(h)); return k; };
// the bright paper on a darker desk, or null when the page already fills the frame
function rdPaper(c) {
  const W = 200, H = Math.max(1, Math.round(200 * c.height / c.width)), k = rdCanvas(W, H), g = k.getContext('2d'); g.drawImage(c, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, N = W * H, L = new Uint8Array(N), hist = new Float64Array(256);
  for (let i = 0; i < N; i++) { const v = Math.round(d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11); L[i] = v; hist[v]++; }
  let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sb = 0, wb = 0, best = 0, th = 0;
  for (let t = 0; t < 256; t++) { wb += hist[t]; if (!wb || wb === N) continue; sb += t * hist[t]; const mb = sb / wb, mf = (sum - sb) / (N - wb), v = wb * (N - wb) * (mb - mf) ** 2; if (v > best) { best = v; th = t; } }
  if (th < 60) return null;
  const rowOk = [], colOk = [];
  for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) n += L[y * W + x] > th; rowOk.push(n / W > 0.35); }
  for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) n += L[y * W + x] > th; colOk.push(n / H > 0.35); }
  const y0 = rowOk.indexOf(true), y1 = rowOk.lastIndexOf(true) + 1, x0 = colOk.indexOf(true), x1 = colOk.lastIndexOf(true) + 1;
  if (y0 < 0 || x0 < 0 || (y1 - y0) * (x1 - x0) / N < 0.25 || (y1 - y0) * (x1 - x0) / N > 0.92) return null;
  const sc = c.width / W, pad = 0.015 * Math.max(c.width, c.height);
  const X0 = Math.max(0, x0 * sc - pad), Y0 = Math.max(0, y0 * sc - pad), X1 = Math.min(c.width, x1 * sc + pad), Y1 = Math.min(c.height, y1 * sc + pad);
  return { x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0 };
}
// crop a photo to its paper and stretch each colour channel between its 1st and 99th percentile
function rdPhoto(c) {
  const b = rdPaper(c); if (!b) return { c, cropped: false };
  const k = rdCanvas(b.w, b.h), g = k.getContext('2d'); g.drawImage(c, b.x, b.y, b.w, b.h, 0, 0, k.width, k.height);
  try {
    const im = g.getImageData(0, 0, k.width, k.height), d = im.data, n = d.length / 4, step = Math.max(1, Math.floor(n / 200000)), lut = [];
    for (let ch = 0; ch < 3; ch++) {
      const h = new Uint32Array(256); let m = 0; for (let i = 0; i < n; i += step) { h[d[i * 4 + ch]]++; m++; }
      let lo = 0, hi = 255, acc = 0; for (let v = 0; v < 256; v++) { acc += h[v]; if (acc >= m * 0.01) { lo = v; break; } }
      acc = 0; for (let v = 255; v >= 0; v--) { acc += h[v]; if (acc >= m * 0.01) { hi = v; break; } }
      const t = new Uint8Array(256); for (let v = 0; v < 256; v++) t[v] = hi > lo + 40 ? Math.max(0, Math.min(255, Math.round((v - lo) * 255 / (hi - lo)))) : v; lut.push(t);
    }
    for (let i = 0; i < d.length; i += 4) { d[i] = lut[0][d[i]]; d[i + 1] = lut[1][d[i + 1]]; d[i + 2] = lut[2][d[i + 2]]; }
    g.putImageData(im, 0, 0);
  } catch (e) { }
  return { c: k, cropped: true };
}
function rdCutCanvas(c, y0, y1) {
  const w = c.width, h = Math.round(y1 - y0), sc = Math.min(RD_UP, Math.sqrt(RD_MP / (w * h)));
  const k = rdCanvas(w * sc, h * sc), g = k.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, k.width, k.height); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, y0, w, h, 0, 0, k.width, k.height);
  return k;
}
const rdBlob = k => new Promise(res => k.toBlob(bl => res(bl), 'image/jpeg', 0.88));
// a near-empty page or strip (overflow from a print layout) costs tokens and adds nothing
function rdBlank(c) {
  const w = 60, h = Math.max(1, Math.round(60 * c.height / c.width)), k = rdCanvas(w, h);
  const g = k.getContext('2d'); g.drawImage(c, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; let ink = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11 < 200) ink++;
  return ink / (w * h) < 0.002;
}
// how many strips a page needs to read at about RD_READ_W px wide, within the image budget
const rdStripCount = (w, h, kmax) => Math.max(1, Math.min(kmax, Math.ceil(RD_READ_W ** 2 * h / (RD_MP * w)), h > w * 0.9 ? 4 : 2));
const RD_MAX_PAGES = 30;
async function rdPageBlobs(c, kmax) {
  const k = rdStripCount(c.width, c.height, kmax), step = c.height / k, ov = 0.06 * step, out = [];
  for (let i = 0; i < k; i++) {
    const s = rdCutCanvas(c, Math.max(0, i * step - ov), Math.min(c.height, (i + 1) * step + ov));
    if (k > 1 && rdBlank(s)) { s.width = s.height = 0; continue; }
    out.push(await rdBlob(s)); s.width = s.height = 0;
  }
  return out.length ? out : [await rdBlob(rdCutCanvas(c, 0, c.height))];
}
// every page becomes 1 to 3 images; pages are later grouped into calls of at most `per` images
// a PDF text layer good enough to read without images: enough characters, and real Korean, Latin and digits rather than
// the broken glyph codes some hospital PDFs carry
function rdTextOK(tx) {
  const s = String(tx || '').replace(/\s+/g, ''); if (s.length < 80) return false;
  const good = (s.match(/[\uAC00-\uD7A3A-Za-z0-9.,:;()\[\]%/<>=+\-~·*]/g) || []).length;
  return good / s.length >= 0.85;
}
// pages that hold results: a cover, table of contents or explanation page has almost no result words
const RD_RESULT_WORDS = /혈압|혈색소|헤모글로빈|공복|혈당|당화|콜레스테롤|중성지방|AST|ALT|GTP|크레아티닌|사구체|요단백|요잠혈|간염|HBs|HCV|헬리코|내시경|초음파|흉부|유방|자궁|골밀도|갑상선|PSA|CEA|AFP|판정|소견|양성|음성|체질량|BMI|LDL|HDL|HbA1c|eGFR|mg\/dL|g\/dL|mmHg|IU\/L|U\/L|ng\/mL|Result|Reference|Negative|Positive/g;
function rdResultPage(tx) { return (String(tx || '').match(RD_RESULT_WORDS) || []).length >= 3; }
const RD_PAGES_PER_CALL = 2;   // fewer pages per call keeps each answer short enough to finish
async function rdIntake(files, onStep, per) {
  per = per || 6;
  const src = []; let total = 0;
  for (const f of files) {
    if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name || '')) {
      onStep && onStep('pdf');
      const lib = await rdPdfLib();
      const doc = await lib.getDocument({ data: await f.arrayBuffer(), cMapUrl: 'cmaps/', cMapPacked: true, useWorkerFetch: false, BinaryDataFactory: RdBin }).promise;
      src.push({ doc }); total += doc.numPages;
    } else { src.push({ f }); total += 1; }
  }
  total = Math.min(total, RD_MAX_PAGES);
  const kmax = Math.max(1, Math.min(3, Math.floor(per * 3 / total)));   // strips only while everything fits in three calls
  // page numbers follow the file as the member sees it (blank pages still count), so "3쪽" is findable
  const pages = [], skipped = []; let n = 0, nPdf = 0, off = 0, photos = 0;
  for (const d of src) {
    if (d.doc) {
      nPdf++;
      for (let i = 1; i <= d.doc.numPages && n < RD_MAX_PAGES; i++) {
        onStep && onStep('pdf', n + 1, total);
        const pg = await d.doc.getPage(i), vp0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(3, 2200 / Math.max(vp0.width, vp0.height)) });
        const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await pg.render({ canvasContext: c.getContext('2d'), viewport: vp, background: '#ffffff' }).promise;
        if (rdBlank(c)) { c.width = c.height = 0; continue; }
        n++;
        const tc = await pg.getTextContent(); let lastY = null, line = ''; const tx = [];
        tc.items.forEach(it => { const y = Math.round(it.transform[5]); if (lastY !== null && Math.abs(y - lastY) > 3) { tx.push(line.trim()); line = ''; } line += it.str + ' '; lastY = y; });
        tx.push(line.trim());
        const text = tx.filter(Boolean).join('\n'), textOK = rdTextOK(text);
        if (textOK && !rdResultPage(text)) { skipped.push(off + i); c.width = c.height = 0; continue; }
        pages.push({ n: off + i, blobs: await rdPageBlobs(c, kmax), text, textOK });
        c.width = c.height = 0;
      }
      off += d.doc.numPages;
    } else if (n < RD_MAX_PAGES) {
      onStep && onStep('img', n + 1, total);
      const c0 = await rdDecode(d.f); n++; off++;
      const { c, cropped } = rdPhoto(c0); if (cropped) photos++;
      if (rdBlank(c)) { c0.width = c0.height = 0; continue; }
      pages.push({ n: off, blobs: await rdPageBlobs(c, kmax), text: '', textOK: false });
      c.width = c.height = 0; c0.width = c0.height = 0;
    }
  }
  if (!pages.length) throw Object.assign(new Error('empty'), { code: 'empty' });
  // group whole pages into calls
  const batches = []; let cur = [];
  pages.forEach(pg => { const k = cur.reduce((x, q) => x + q.blobs.length, 0); if (cur.length && (k + pg.blobs.length > per || cur.length >= RD_PAGES_PER_CALL || cur[0].textOK !== pg.textOK)) { batches.push(cur); cur = []; } cur.push(pg); });
  if (cur.length) batches.push(cur);
  return { pages, batches, split: pages.some(q => q.blobs.length > 1), nPages: pages.length, tiles: pages.reduce((x, q) => x + q.blobs.length, 0), pdfText: pages.some(q => q.text), textOnly: pages.every(q => q.textOK), skipped, nPdf, photos };
}

/* ---------- extraction ---------- */
// resolves the capability each time until it answers; a null is not remembered
let RD_SAMPLE = null;
async function rdClaude() {
  if (RD_SAMPLE) return RD_SAMPLE;
  const s = window.claude && window.claude.use ? await window.claude.use('sample').catch(() => null) : null;
  if (!s) return null;
  const lim = s.limits ? await s.limits().catch(() => null) : null;
  return (RD_SAMPLE = { s, lim, images: !!(lim && lim.images), maxCount: lim && lim.images && lim.images.maxCount ? lim.images.maxCount : 6 });
}
function rdJSON(txt) {
  const a = txt.indexOf('{'), b = txt.lastIndexOf('}');
  if (a < 0 || b <= a) throw Object.assign(new Error('nojson'), { code: 'parse' });
  try { return JSON.parse(txt.slice(a, b + 1)); } catch (e) { throw Object.assign(new Error('badjson'), { code: 'parse' }); }
}
// an answer that was cut off or has one broken spot: keep every complete result object and the header fields
function rdSalvage(txt) {
  txt = String(txt || ''); const out = { items: [], salvaged: true };
  ['center', 'exam_type', 'exam_date', 'result_date', 'origin', 'patient_sex', 'summary'].forEach(k => { const m = txt.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`)); if (m) { try { out[k] = JSON.parse(`"${m[1]}"`); } catch (e) { } } });
  const by = txt.match(/"patient_birth_year"\s*:\s*(\d{4})/); if (by) out.patient_birth_year = +by[1];
  const at = txt.indexOf('"items"'); if (at < 0) return out;
  let i = txt.indexOf('[', at); if (i < 0) return out;
  let depth = 0, start = -1, str = false, esc = false;
  for (i++; i < txt.length; i++) {
    const ch = txt[i];
    if (str) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') str = false; continue; }
    if (ch === '"') { str = true; continue; }
    if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}') { depth--; if (depth === 0 && start >= 0) { try { out.items.push(JSON.parse(txt.slice(start, i + 1))); } catch (e) { } start = -1; } }
    else if (ch === ']' && depth === 0) break;
  }
  return out;
}
function rdParse(txt) { try { return rdJSON(txt); } catch (e) { const j = rdSalvage(txt); if (j.items.length) return j; throw e; } }
const RD_STOP = ['unavailable', 'images_unavailable', 'not_granted', 'sampling_disabled', 'capability_disabled', 'session_expired', 'not_declared', 'refused'];
const rdWait = ms => new Promise(r => setTimeout(r, ms));
// one request, once more after a short pause when the platform is busy
async function rdAsk(C, prompt, opts) {
  try { return await C.s(prompt, opts); }
  catch (e) { if (e && e.code === 'rate_limited' && !(opts.signal && opts.signal.aborted)) { await rdWait(5000); return C.s(prompt, opts); } throw e; }
}
async function rdCall(C, batch, part, signal, onText) {
  const textOnly = batch.every(pg => pg.textOK), imgs = [], map = [];
  if (textOnly) batch.forEach(pg => map.push(`page ${pg.n}`));
  else batch.forEach(pg => pg.blobs.forEach((bl, j) => { imgs.push(bl); map.push(`Image ${imgs.length}: page ${pg.n}${pg.blobs.length > 1 ? ` (strip ${j + 1} of ${pg.blobs.length}, top to bottom, strips overlap a little)` : ''}`); }));
  const text = batch.filter(pg => pg.text).map(pg => `[page ${pg.n}]\n${pg.text}`).join('\n\n');
  const base = rdPrompt(map.join('\n'), text, part, textOnly);
  const opts = { modelTier: 'default', signal, onText: ({ text }) => onText && onText(text) };
  if (!textOnly) opts.images = imgs;
  let r = await rdAsk(C, base, opts), j = rdParse(r.text);
  // cut off: ask only for what is still missing, at most twice
  for (let k = 0; k < 2 && (r.truncated || j.salvaged); k++) {
    const have = (j.items || []).map(x => x && x.label).filter(Boolean);
    const more = `${base}\n\nCONTINUATION: an earlier answer for these same pages was cut off. It already has these results, so do not list them again: ${have.join('; ').slice(0, 6000)}.\nReturn the same JSON object with ONLY the results that are still missing in items ([] if none).`;
    r = await rdAsk(C, more, Object.assign({}, opts, { onText: undefined }));
    const j2 = rdParse(r.text), seen = new Set(have);
    (j2.items || []).forEach(x => { if (x && x.label && !seen.has(x.label)) { seen.add(x.label); j.items.push(x); } });
    if (!r.truncated && !j2.salvaged) { j.salvaged = false; break; }
  }
  j.textOnly = textOnly;
  return j;
}
// every call, two at a time (the platform runs a couple at once per viewer). A part that fails is tried once more page by
// page; pages that still fail are reported instead of failing the whole reading.
async function rdExtract(C, intake, signal, onLive, onBatch) {
  if (!C) throw Object.assign(new Error('unavailable'), { code: 'unavailable' });
  if (!C.images && !intake.textOnly) throw Object.assign(new Error('images'), { code: 'images_unavailable' });
  const t0 = Date.now(), B = intake.batches, out = new Array(B.length), live = new Array(B.length).fill(''), failed = [];
  let next = 0, done = 0, lastErr = null;
  const one = async (b, i, part) => {
    try { return await rdCall(C, b, part, signal, txt => { live[i] = txt; onLive && onLive(live.join('\n')); }); }
    catch (e) { if ((signal && signal.aborted) || RD_STOP.includes(e && e.code)) throw e; lastErr = e; return null; }
  };
  const worker = async () => {
    while (next < B.length) {
      const i = next++, part = B.length > 1 ? [i + 1, B.length] : null;
      let j = await one(B[i], i, part);
      if (!j) {
        const subs = B[i].length > 1 ? B[i].map(pg => [pg]) : [B[i]], got = [];
        for (const sb of subs) { const x = await one(sb, i, part); if (x) got.push(x); else failed.push(...sb.map(pg => pg.n)); }
        j = got.length ? rdMerge(got) : null;
      }
      out[i] = j;
      ((j && j.items) || []).forEach(x => { if (x && typeof x === 'object') x.part = i; });
      done++; onBatch && onBatch(done, B.length);
    }
  };
  await Promise.all([worker(), B.length > 1 ? worker() : null]);
  if (!out.some(Boolean)) throw lastErr || Object.assign(new Error('fail'), { code: 'fail' });
  const json = rdMerge(out.filter(Boolean));
  return { json, parts: out.length, ms: Date.now() - t0, failed: [...new Set(failed)].sort((a, b) => a - b), textOnly: intake.textOnly };
}
function rdMerge(list) {
  const first = k => (list.find(j => j && j[k]) || {})[k] || '';
  return { center: first('center'), exam_type: first('exam_type'), patient_sex: first('patient_sex'), patient_birth_year: (list.find(j => j && j.patient_birth_year) || {}).patient_birth_year || null, exam_date: first('exam_date'), result_date: first('result_date'), origin: first('origin'), marks_abnormal: list.some(j => j && j.marks_abnormal === true), summary: list.map(j => (j && j.summary) || '').filter(Boolean).join(' '), items: list.flatMap(j => (j && j.items) || []), unreadable: list.flatMap(j => (j && j.unreadable) || []) };
}

/* ---------- second look: the results that decide the plan, read again against the same pages ----------
   A second, narrower call gets the pages and a short list (every result the rules use, plus anything a cross-check
   questioned) and copies what is printed in this exam's column. Agreement confirms; a disagreement replaces the value
   and is shown to the member as "read again and changed". */
const RD_CRIT = new Set(['bp', 'fpg', 'a1c', 'ldl', 'tc', 'hdl', 'tg', 'alt', 'ast', 'plt', 'hb', 'cr', 'egfr', 'uprot', 'hbsag', 'antihbs', 'antihbc', 'hbeag', 'hcv', 'hp_igg', 'hp_direct',
  'egd', 'ugi', 'colo', 'fit', 'abd_us', 'thy_us', 'mammo', 'breast_us', 'pap', 'hpv', 'ldct', 'cxr', 'ecg', 'cac', 'dxa', 'psa', 'afp', 'cea', 'tsh', 'ferritin', 'height', 'weight']);
function rdVerifyPrompt(map, rows, seen) {
  const keys = RD_CANON.concat(RD_REF).map(c => `${c.k} = ${c.ko} (${c.en})`).join('; ');
  return `You double-check a reading of a health checkup report. The attached images are the pages it was read from.
Image to page map:
${map}
Each line below is one result another reader wrote down: i | test name as printed | value as read | page | why it is being checked (if any).
${rows.length ? rows.map(r => `${r.i} | ${r.label} | ${r.value} | page ${r.page || '?'}${r.why ? ' | ' + r.why : ''}`).join('\n') : '(none)'}
Everything the reader wrote down from these pages: ${seen && seen.length ? seen.join('; ') : '(nothing)'}.
Second task: look through every image from top to bottom for results printed in this exam's column that the reader did not write down at all. Whole tables are sometimes skipped (infection tests such as HBs Ag, Anti-HBs and Anti-HCV, urine tests, tumour markers, readings). Put each one you find in missing, with key from this list (or "other"): ${keys}.
For each line, find that test on the pages and look at THIS exam's result: not a past or previous column, not the reference range, not the row above or below. Photos can be tilted, so follow the row straight across from its label.
Return ONLY one JSON object, no prose: {"checks": [{"i": number, "found": boolean, "printed": string, "same": boolean, "value": string}], "missing": [{"key": string, "label": string, "value": string, "unit": string, "ref": string, "flag": string, "page": number, "img": number, "y": number}]}
printed = the result exactly as printed in this exam's column, character by character with its unit (for long readings such as endoscopy or ultrasound, the shortest phrase that holds the grade, size, 음성/양성 or biopsy words).
same = true when printed means the same as the value given: same digits and decimal point, same 음성/양성, same grade codes (BI-RADS 4A, C3, K-TIRADS 4, Lung-RADS 2), same sizes.
When same is false, value = the correct result as printed (a number with its unit, or for a reading the full corrected sentence). Otherwise value = "".
found = false only when the test is not on these pages. Never guess: if you cannot read it clearly, set same = true and say so in printed. missing = [] when nothing was skipped; never repeat a test the reader already has. Never write names or ID numbers.`;
}
async function rdVerify(C, intake, meta, signal) {
  const list = meta.items.concat(meta.other);
  const want = list.map((r, i) => ({ r, i })).filter(({ r }) => !r.date && (RD_CRIT.has(r.key) || r.check.length));
  if (!C || !C.images) return { checks: [], missing: [] };
  const inBatch = (r, b, bi) => r.part != null ? r.part === bi : (!r.page || new Set(b.map(pg => pg.n)).has(r.page)) && (bi === 0 || r.page);
  const jobs = intake.batches.map((b, bi) => ({ b, bi, rows: want.filter(({ r }) => inBatch(r, b, bi)).slice(0, 45), seen: [...new Set(list.filter(r => inBatch(r, b, bi)).map(r => r.label))].slice(0, 80) }));
  const out = [], missing = []; let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const j = jobs[next++], imgs = [], map = [];
      j.b.forEach(pg => pg.blobs.forEach((bl, k) => { imgs.push(bl); map.push(`Image ${imgs.length}: page ${pg.n}${pg.blobs.length > 1 ? ` (strip ${k + 1} of ${pg.blobs.length})` : ''}`); }));
      const rows = j.rows.map(({ r, i }) => ({ i, label: r.label, value: `${r.v0}${r.u0 && !String(r.v0).includes(r.u0) ? ' ' + r.u0 : ''}`, page: r.page, why: (r.xwhy || []).map(c => RD_XWHY[c] ? RD_XWHY[c][1] : c).join('; ') }));
      try {
        const js = rdJSON((await C.s(rdVerifyPrompt(map.join('\n'), rows, j.seen), { images: imgs, modelTier: 'default', signal })).text);
        (js.checks || []).forEach(c => out.push(c)); (js.missing || []).forEach(x => { if (x && typeof x === 'object' && x.value) missing.push(Object.assign({}, x, { part: j.bi })); });
      }
      catch (e) { if (signal && signal.aborted) throw e; out.push({ err: String((e && (e.code || e.message)) || e).slice(0, 80) }); }
    }
  };
  await Promise.all([worker(), jobs.length > 1 ? worker() : null]);
  return { checks: out, missing };
}
// a "different" answer that only adds a unit or a comment is the same reading: same first number, same 음성/양성,
// and for readings the same grade codes and sizes
function rdSameMeaning(key, a, b) {
  a = String(a || ''); b = String(b || '');
  if (rdWord(a) !== rdWord(b)) return false;
  if (RD_TEXT_KEYS.has(key)) {
    const sig = s => [...RD_GRADE.flatMap(([re]) => (s.match(new RegExp(re.source, 'gi')) || []).map(x => x.replace(/\s+/g, '').toUpperCase())),
      ...(s.match(/\d+(?:\.\d+)?\s*(?:mm|cm)/gi) || []).map(x => x.replace(/\s+/g, '').toLowerCase()), /미시행|시행하지|안\s*함|not\s+done/i.test(s) ? 'nobx' : ''].sort().join('|');
    return sig(a) === sig(b);
  }
  const na = rdNum(a), nb = rdNum(b);
  return na != null && nb != null && Math.abs(na - nb) < 1e-9;
}
// apply a second look to a normalized reading (also used by the eval page on stored answers)
function rdVerifyApply(meta, v) {
  const V = Array.isArray(v) ? { checks: v, missing: [] } : (v || {}), checks = (V.checks || []).filter(c => c && !c.err);
  const list = meta.items.concat(meta.other); let fixed = 0, confirmed = 0, added = 0;
  checks.forEach(c => {
    const r = list[+c.i]; if (!r || c.found === false) return;
    if (c.same !== false) { r.verified = true; r.check = r.check.filter(k => k !== 'conf'); confirmed++; return; }
    const v = rdScrub(String(c.value || c.printed || '')).replace(/\s+/g, ' ').trim(); if (!v || /\[삭제\]/.test(v)) return;
    const was = `${r.v0}${r.u0 && !String(r.v0).includes(r.u0) ? ' ' + r.u0 : ''}`;
    if (v === was || v === r.v0 || rdSameMeaning(r.key, r.v0, v)) { r.verified = true; r.check = r.check.filter(k => k !== 'conf'); confirmed++; return; }
    const c0 = RD_BY[r.key], n = rdNum(v), um = v.match(/^\s*[<>≤≥]?\s*-?[\d.,]+\s*([^\d\s(][^()]*)$/);
    r.fixedFrom = r.orig || r.value; delete r.orig; r.conv = false; r.vko = '';
    if (c0 && c0.range && n != null && !/[가-힣]/.test(v)) { r.value = String(n); r.unit = um ? um[1].trim() : r.u0; } else r.value = v;
    r.v0 = r.value; r.u0 = r.unit;
    if (c0) rdConvert(c0.k, r);
    r.check = r.check.filter(k => !['num', 'range', 'conf'].includes(k));
    if (c0 && c0.range) { const m = rdNum(r.value), lead = /^\s*[<>≤≥]?\s*-?\d/.test(r.value); if (m == null || (!lead && /[가-힣]/.test(r.value))) r.check.push('num'); else if (m < c0.range[0] || m > c0.range[1]) r.check.push('range'); }
    r.check.push('fixed'); fixed++;
  });
  // results the first reading skipped and the second look found: added, and shown to the member
  if ((V.missing || []).length) {
    const ex = rdNormalize({ exam_date: meta.date, items: V.missing.map(x => Object.assign({}, x, { source: 'detail', confidence: 0.85 })) }, null);
    ex.items.concat(ex.other).forEach(r => {
      const all = meta.items.concat(meta.other);
      // only results the rules use, never a second copy of a test already read (dated history included)
      if (r.date || r.key === 'other' || !RD_BY[r.key] || all.some(x => x.key === r.key)) return;
      r.added = true; r.check = r.check.filter(k => k !== 'x'); delete r.xwhy; r.check.push('added');
      ((RD_BY[r.key] && !RD_BY[r.key].ref) ? meta.items : meta.other).push(r); added++;
    });
    meta.items.sort((a, b) => RD_CANON.findIndex(c => c.k === a.key) - RD_CANON.findIndex(c => c.k === b.key));
  }
  // the cross-checks again, on the corrected values (an inferred unit stays noted)
  meta.items.concat(meta.other).forEach(r => { const keep = (r.xwhy || []).filter(c => c === 'unit'); if (keep.length) r.xwhy = keep; else { delete r.xwhy; r.check = r.check.filter(k => k !== 'x'); } });
  delete meta.dateCheck; rdCross(meta, meta.ctx || {});
  meta.verify = { asked: checks.length, fixed, confirmed, added };
  return meta;
}

/* ---------- normalization: the deterministic part a reviewer can audit ---------- */
const rdNum = v => { const m = String(v || '').replace(/[−–]/g, '-').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
function rdScrub(s) {
  return String(s == null ? '' : s)
    .replace(/\d{6}\s*-\s*[1-8][\d*]{6}/g, '[삭제]')
    .replace(/01[016789]-?[\d*]{3,4}-?\d{4}/g, '[삭제]');
}
const RD_MISSING = /제공되지|제공된\s*페이지|포함되지|보이지\s*않는\s*페이지|페이지가\s*없|not\s+(provided|included|shown)|missing\s+page|other\s+pages/i;
const RD_TEXT_KEYS = new Set(['egd', 'ugi', 'colo', 'abd_us', 'thy_us', 'mammo', 'breast_us', 'dxa', 'pap', 'cxr', 'ldct', 'hpv', 'ecg', 'cac', 'liver_mri', 'breast_bx', 'igra', 'hbvdna']);
// SI units seen on Chinese, Taiwanese and some Korean university reports, converted to the US units the rules use
const RD_CONV = { fpg: [/mmol/i, v => v * 18.016, 0, 'mg/dL'], tc: [/mmol/i, v => v * 38.67, 0, 'mg/dL'], hdl: [/mmol/i, v => v * 38.67, 0, 'mg/dL'], ldl: [/mmol/i, v => v * 38.67, 0, 'mg/dL'], tg: [/mmol/i, v => v * 88.57, 0, 'mg/dL'],
  cr: [/[µμu]mol/i, v => v / 88.4, 2, 'mg/dL'], hb: [/^\s*g\s*\/\s*L\s*$/i, v => v / 10, 1, 'g/dL'], a1c: [/mmol\s*\/\s*mol/i, v => v * 0.0915 + 2.15, 1, '%'] };
function rdConvert(k, row) {
  const cv = RD_CONV[k]; if (!cv) return;
  const unitTxt = row.unit || (row.value.match(/[a-zµμ%/]+(\s*\/\s*[a-z.0-9²]+)?\s*$/i) || [''])[0];
  if (!cv[0].test(unitTxt)) return;
  const n = rdNum(row.value); if (n == null) return;
  const v = cv[1](n), r = Math.round(v * 10 ** cv[2]) / 10 ** cv[2];
  row.orig = `${row.value}${row.unit && !row.value.includes(row.unit) ? ' ' + row.unit : ''}`; row.value = String(r); row.unit = cv[3]; row.conv = true; row.vko = '';
}
const rdIsCur = (row, examDate) => !row.date || !examDate || row.date >= examDate;
// which of two readings of the same test to keep
function rdBetter(a, b) {
  const sc = r => (r.src === 'detail' ? 4 : 0) + (r.check.some(x => x === 'num' || x === 'range') ? 0 : 2) + r.conf;
  return sc(b) > sc(a) || (sc(b) === sc(a) && b.value.length > a.value.length);
}
function rdNormalize(json, ctx) {
  const meta = { origin: ['kr', 'us', 'other'].includes(json.origin) ? json.origin : 'kr', sex: ['F', 'M'].includes(json.patient_sex) ? json.patient_sex : '', birthYear: Number.isInteger(+json.patient_birth_year) && +json.patient_birth_year >= 1920 && +json.patient_birth_year <= 2008 ? +json.patient_birth_year : null, center: rdScrub(json.center || ''), type: rdScrub(json.exam_type || ''), date: /^\d{4}-\d{2}-\d{2}$/.test(json.exam_date || '') ? json.exam_date : '', items: [], other: [], dropped: 0,
    unread: [...new Set((json.unreadable || []).map(rdScrub).filter(u => u && !RD_MISSING.test(u)))].slice(0, 6) };
  const seen = {}, seenOther = new Set();
  (json.items || []).forEach(it => {
    const label = rdScrub(it.label), value = rdScrub(it.value);
    if (RD_PII.test(it.label || '') || /\[삭제\]/.test(value)) { meta.dropped++; return; }
    if (!value.trim()) return;
    const c = RD_BY[it.key] || null;
    const vko = rdScrub(it.value_ko || '');
    const row = { key: c ? c.k : 'other', label, value, vko: vko && vko !== value ? vko : '', unit: rdScrub(it.unit || ''), ref: rdScrub(it.ref || ''), flag: rdScrub(it.flag || ''), date: /^\d{4}-\d{2}-\d{2}$/.test(it.date || '') ? it.date : '',
      page: Number.isFinite(+it.page) && +it.page > 0 ? +it.page : null, src: it.source === 'summary' ? 'summary' : 'detail',
      conf: typeof it.confidence === 'number' ? Math.max(0, Math.min(1, it.confidence)) : 0.7, check: [],
      part: Number.isInteger(it.part) ? it.part : null, img: Number.isFinite(+it.img) && +it.img > 0 ? +it.img : null, y: Number.isFinite(+it.y) ? Math.max(0, Math.min(1, +it.y)) : null };
    row.v0 = row.value; row.u0 = row.unit; if (Number.isFinite(+it.page_y) && it.page_y !== '' && it.page_y != null) row.py = Math.max(0, Math.min(1, +it.page_y));
    row.past = (Array.isArray(it.past) ? it.past : []).filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') && String(x.value || '').trim()).slice(0, 6).map(x => ({ date: x.date, value: rdScrub(x.value) })).filter(x => !/\[삭제\]/.test(x.value));
    if (c) rdConvert(c.k, row);
    if (c && c.range) {
      const n = rdNum(row.value), lead = /^\s*[<>≤≥]?\s*-?\d/.test(row.value);
      if (n == null || (!lead && /[가-힣]/.test(row.value))) row.check.push('num');
      else if (n < c.range[0] || n > c.range[1]) row.check.push('range');
    }
    if (c && c.k === 'bp') { const m = value.match(/(\d{2,3})\s*\/\s*(\d{2,3})/); if (!m || +m[1] < 70 || +m[1] > 250 || +m[2] < 40 || +m[2] > 150) row.check.push('range'); }
    if (row.conf < 0.8) row.check.push('conf');
    if (!c || c.ref) {
      const k = row.key + '|' + label + '|' + value; if (seenOther.has(k)) return; seenOther.add(k);
      meta.other.push(c ? Object.assign(row, { us: c.en, loinc: c.loinc }) : row); return;
    }
    const prev = seen[c.k];
    // this exam beats a past column or history entry of the same test; the other goes into past for trends
    if (prev && rdIsCur(prev, meta.date) !== rdIsCur(row, meta.date)) {
      const [keep, old] = rdIsCur(prev, meta.date) ? [prev, row] : [row, prev];
      if (old.date && !keep.past.some(x => x.date === old.date)) keep.past.push({ date: old.date, value: old.value });
      keep.past.sort((a, b) => b.date.localeCompare(a.date));
      if (keep === row) { meta.items.splice(meta.items.indexOf(prev), 1, row); seen[c.k] = row; }
      return;
    }
    if (prev && !rdIsCur(prev, meta.date) && !rdIsCur(row, meta.date) && prev.date !== row.date) {
      const [keep, old] = prev.date > row.date ? [prev, row] : [row, prev];
      keep.past.push({ date: old.date, value: old.value }); keep.past.sort((a, b) => b.date.localeCompare(a.date));
      if (keep === row) { meta.items.splice(meta.items.indexOf(prev), 1, row); seen[c.k] = row; }
      return;
    }
    if (prev) {
      // two detail readings of one exam on different pages (finding and its pathology): keep both sentences
      if (RD_TEXT_KEYS.has(c.k) && prev.src === 'detail' && row.src === 'detail' && prev.page !== row.page && !prev.value.includes(row.value)) { prev.value = `${prev.value} ${row.value}`; prev.conf = Math.min(prev.conf, row.conf); return; }
      if (!rdBetter(prev, row)) return;
      meta.items.splice(meta.items.indexOf(prev), 1);
    }
    seen[c.k] = row; meta.items.push(row);
  });
  meta.items.sort((a, b) => RD_CANON.findIndex(c => c.k === a.key) - RD_CANON.findIndex(c => c.k === b.key));
  meta.summary = rdScrub(String(json.summary || '')).slice(0, 1200);
  meta.resultDate = /^\d{4}-\d{2}-\d{2}$/.test(json.result_date || '') ? json.result_date : '';
  meta.marks = json.marks_abnormal === true; meta.ctx = ctx || {};
  rdCross(meta, ctx || {});
  return meta;
}

/* ---------- cross-checks: a checkup report says most things twice ----------
   A reading that disagrees with the rest of the same report is marked for the member's check, with the reason.
   Nothing here guesses a new value except a missing SI unit, which is converted and shown. */
const RD_XWHY = {
  unit: ['단위가 안 보여서 크기로 단위를 짐작해 바꿨어요', 'No unit was visible, so the unit was inferred from the size and converted'],
  flag: ['결과지의 높음/낮음 표시와 숫자가 맞지 않아요', "The report's high/low mark does not match the number"],
  qual: ['음성/양성과 옆의 수치가 맞지 않아요', 'Negative/positive does not match the index number next to it'],
  lipid: ['총콜레스테롤, HDL, LDL, 중성지방 사이 계산이 맞지 않아요', 'Total, HDL, LDL cholesterol and triglycerides do not add up'],
  egfr: ['크레아티닌과 신사구체여과율이 서로 맞지 않아요', 'Creatinine and eGFR do not match each other'],
  bmi: ['키, 몸무게와 결과지의 체질량지수가 맞지 않아요', 'Height and weight do not match the printed BMI'],
  summary: ['종합 소견에 적힌 내용과 다르게 읽혔어요', 'Reads differently from the summary on the report'],
  grade: ['등급과 판독 문장이 서로 맞지 않아요', 'The grade and the reading text disagree'],
  date: ['검진 날짜가 표의 날짜와 맞지 않아요', 'The exam date does not match the dates in the tables']
};
function rdX(row, code) { if (!row.check.includes('x')) row.check.push('x'); (row.xwhy = row.xwhy || []).includes(code) || row.xwhy.push(code); }
// a printed reference range: "70~99", "≤40", "<1.0 음성", "≥10 양성", "0.5-0.9"; sex-split ranges are skipped
function rdRef(ref) {
  const s = String(ref || '').replace(/,/g, '').replace(/[−–]/g, '-'); let m;
  if (!s || /남|여|male|female|M:|F:/i.test(s)) return null;
  if ((m = s.match(/(\d+(?:\.\d+)?)\s*(?:~|-|to)\s*(\d+(?:\.\d+)?)/))) return { lo: +m[1], hi: +m[2] };
  if ((m = s.match(/(≤|<=|<|＜)\s*(\d+(?:\.\d+)?)/))) return { hi: +m[2], strict: !/≤|<=/.test(m[1]) };
  if ((m = s.match(/(\d+(?:\.\d+)?)\s*(이하|미만)/))) return { hi: +m[1], strict: m[2] === '미만' };
  if ((m = s.match(/(≥|>=|>|＞)\s*(\d+(?:\.\d+)?)/))) return { lo: +m[2], strict: !/≥|>=/.test(m[1]) };
  if ((m = s.match(/(\d+(?:\.\d+)?)\s*(이상|초과)/))) return { lo: +m[1], strict: m[2] === '초과' };
  return null;
}
const rdOut = (n, r) => r.lo != null && (r.strict ? n <= r.lo : n < r.lo) ? 'L' : r.hi != null && (r.strict ? n >= r.hi : n > r.hi) ? 'H' : '';
const rdFlag = f => /^(H|high|높|▲|↑|\+)/i.test(String(f || '').trim()) ? 'H' : /^(L|low|낮|▼|↓|-)/i.test(String(f || '').trim()) ? 'L' : /양성|pos|abn|이상|●/i.test(String(f || '')) ? 'P' : '';
const rdWord = v => { const s = String(v || ''); return /음성|negative|non-?reactive|not\s+detected|없음/i.test(s) ? 'neg' : /양성|positive|reactive|detected|보균/i.test(s) ? 'pos' : ''; };
const RD_QCUT = { hbsag: 1, hcv: 1, antihbc: 1, hbeag: 1, antihbs: 10, hp_igg: null };
// eGFR by the three formulas Korean labs print (CKD-EPI 2021, CKD-EPI 2009, MDRD)
function rdEgfr(cr, age, female) {
  const k = female ? 0.7 : 0.9, r = cr / k;
  return [142 * Math.min(r, 1) ** (female ? -0.241 : -0.302) * Math.max(r, 1) ** -1.2 * 0.9938 ** age * (female ? 1.012 : 1),
    141 * Math.min(r, 1) ** (female ? -0.329 : -0.411) * Math.max(r, 1) ** -1.209 * 0.993 ** age * (female ? 1.018 : 1),
    175 * cr ** -1.154 * age ** -0.203 * (female ? 0.742 : 1)];
}
// how the summary names a test, and the words that end its clause
const RD_SUMK = { a1c: /당화혈색소|HbA1c|A1c/i, fpg: /공복\s*혈당|FBS|fasting\s+glucose/i, ldl: /LDL/, hdl: /HDL/, tc: /총\s*콜레스테롤/, tg: /중성지방|triglyceride/i, egfr: /eGFR|사구체\s*여과율/i, cr: /크레아티닌/, alt: /ALT|SGPT/, ast: /AST|SGOT/, ggt: /감마|GTP|GGT/i, hb: /(?<!당화)혈색소|헤모글로빈|\bHb\b(?!A)/, plt: /혈소판/, bp: /혈압|BP\b/, psa: /PSA/, afp: /AFP/, tsh: /TSH/, ferritin: /페리틴|ferritin/i };
const RD_SUMQ = { hbsag: /B형\s*간염\s*(표면)?\s*항원|HBs\s*Ag/i, antihbs: /B형\s*간염\s*(표면)?\s*항체|Anti-?HBs/i, hcv: /C형\s*간염|HCV/i, hbeag: /e\s*항원|HBeAg/i };
const RD_GRADE = [[/BI-?RADS\s*(\d)\s*([ABC])?/i, ['mammo', 'breast_us']], [/(?:^|[^A-Z])C([1-6])(?![0-9])/, ['breast_us', 'mammo']], [/K-?TIRADS\s*(\d)/i, ['thy_us']], [/Lung-?RADS\s*(\d)\s*([ABX])?/i, ['ldct']]];
function rdCross(meta, ctx) {
  const rows = meta.items.concat(meta.other), by = {};
  rows.forEach(r => { if (!r.date && !by[r.key]) by[r.key] = r; });
  const num = r => r && !rdHeld(r) ? rdNum(r.value) : null;
  // 1. a missing SI unit, recognised by size (a glucose of 5.6 can only be mmol/L)
  const SIZE = { fpg: [v => v < 30, v => v * 18.016, 0, 'mmol/L'], tc: [v => v < 20, v => v * 38.67, 0, 'mmol/L'], ldl: [v => v < 15, v => v * 38.67, 0, 'mmol/L'], hdl: [v => v < 5, v => v * 38.67, 0, 'mmol/L'], tg: [v => v < 15, v => v * 88.57, 0, 'mmol/L'],
    cr: [v => v > 20, v => v / 88.4, 2, 'µmol/L'], hb: [v => v > 40, v => v / 10, 1, 'g/L'], a1c: [v => v > 20, v => v * 0.0915 + 2.15, 1, 'mmol/mol'] };
  rows.forEach(r => {
    const z = SIZE[r.key]; if (!z || r.conv || r.date) return;
    const n = rdNum(r.value); if (n == null || /[가-힣]/.test(r.value) || !z[0](n)) return;
    if (r.unit && !/^\s*$/.test(r.unit) && !/mmol|µmol|μmol|umol|g\/L/i.test(r.unit)) return;
    const v = Math.round(z[1](n) * 10 ** z[2]) / 10 ** z[2];
    r.orig = `${r.value} ${z[3]}?`; r.value = String(v); r.conv = true; r.vko = ''; r.unit = RD_CONV[r.key] ? RD_CONV[r.key][3] : r.unit;
    r.check = r.check.filter(k => k !== 'range' && k !== 'num'); rdX(r, 'unit');
  });
  // 2. the report's own high/low marks; a mark that sits one row off (a tilted photo) is moved, not reported
  const numRows = rows.filter(r => !r.date && RD_BY[r.key] && (RD_BY[r.key].range || RD_BY[r.key].ref) && rdRef(r.ref) && rdNum(r.orig || r.value) != null && !/[가-힣]/.test(r.value));
  const docMarks = meta.marks || rows.some(r => rdFlag(r.flag) === 'H' || rdFlag(r.flag) === 'L');
  const want = r => rdOut(rdNum(r.orig ? r.orig : r.value), rdRef(r.ref)), got = r => { const f = rdFlag(r.flag); return f === 'P' ? '' : f; };
  for (let i = 0; i + 1 < numRows.length; i++) {
    const a = numRows[i], b = numRows[i + 1];
    if (got(a) && !want(a) && !got(b) && want(b) === got(a)) { b.flag = a.flag; a.flag = ''; i++; }
    else if (!got(a) && want(a) && got(b) && !want(b) && want(a) === got(b)) { a.flag = b.flag; b.flag = ''; i++; }
  }
  if (docMarks) numRows.forEach(r => { if (want(r) !== got(r)) rdX(r, 'flag'); });
  // 3. 음성/양성 against its own index number and cutoff
  rows.forEach(r => {
    if (!(r.key in RD_QCUT) || r.date) return;
    const w = rdWord(r.value), m = String(r.value).replace(/,/g, '').match(/\(\s*([<>]?\s*\d+(?:\.\d+)?)\s*\)|([<>]?\s*\d+(?:\.\d+)?)/); if (!w || !m) return;
    const n = parseFloat(String(m[1] || m[2]).replace(/[<>\s]/g, '')); if (!isFinite(n)) return;
    const ref = rdRef(r.ref), cut = ref ? (ref.lo != null ? ref.lo : ref.hi) : (r.key === 'antihbs' || !r.unit || /COI|S\/?CO|index/i.test(r.unit) ? RD_QCUT[r.key] : null);
    if (cut == null || cut === undefined) return;
    const posByNum = ref && ref.hi != null && ref.lo == null ? n >= ref.hi : n >= cut;
    if ((w === 'pos') !== posByNum) rdX(r, 'qual');
    if (rdFlag(r.flag) === 'P' && w === 'neg') rdX(r, 'qual');
  });
  // 3b. a word result whose reference is a word ("음성") is abnormal when it differs, and a report that marks abnormal results marks it
  const docAny = meta.marks || rows.some(r => rdFlag(r.flag));
  rows.forEach(r => {
    if (r.date || !RD_BY[r.key] || RD_TEXT_KEYS.has(r.key)) return;
    const w = rdWord(r.value); if (!w) return;
    if (w === 'neg' && /(^|[^\d.])[1-4]\s*\+/.test(r.value)) { rdX(r, 'qual'); return; }
    if (/\d/.test(r.ref || '')) return;
    const nw = rdWord(r.ref); if (!nw) return;
    const abn = w !== nw, f = rdFlag(r.flag);
    if (docAny && abn !== !!f) rdX(r, 'flag');
  });
  // 4. the lipid panel: LDL can never exceed total minus HDL, and Friedewald should land near a printed LDL
  const tc = num(by.tc), hdl = num(by.hdl), ldl = num(by.ldl), tg = num(by.tg);
  if (tc != null && hdl != null && ldl != null) {
    const bad = ldl > tc - hdl + 5 || hdl >= tc || (tg != null && tg < 400 && Math.abs(ldl - (tc - hdl - tg / 5)) > Math.max(25, 0.25 * (tc - hdl - tg / 5)));
    if (bad) ['tc', 'hdl', 'ldl', 'tg'].forEach(k => by[k] && rdX(by[k], 'lipid'));
  }
  // 5. creatinine and eGFR come from one formula
  const cr = num(by.cr), eg = num(by.egfr), yr = +(meta.date || ctx.asOf || '').slice(0, 4);
  if (cr != null && eg != null && ctx.birthYear && yr && cr > 0.2 && cr < 15) {
    const age = yr - ctx.birthYear, cands = rdEgfr(cr, age, ctx.sex === 'F'), capped = /[>≥]/.test(by.egfr.value);
    const ok = cands.some(c => Math.abs(c - eg) <= Math.max(10, 0.2 * c) || (capped && c >= eg - 5));
    if (!ok) { rdX(by.cr, 'egfr'); rdX(by.egfr, 'egfr'); }
  }
  // 6. printed BMI against height and weight
  const bmiRow = rows.find(r => !r.date && /BMI|체질량/i.test(r.label)), h = num(by.height), wt = num(by.weight), bmi = bmiRow ? rdNum(bmiRow.value) : null;
  if (h && wt && bmi && Math.abs(wt / (h / 100) ** 2 - bmi) > 0.6) { rdX(by.height, 'bmi'); rdX(by.weight, 'bmi'); }
  // 7. the summary (종합 소견) restates the abnormal results: numbers, 음성/양성 and grades must agree with the tables
  const S = meta.summary || '';
  if (S) {
    for (const [k, re] of Object.entries(RD_SUMK)) {
      const r = by[k]; if (!r || rdHeld(r)) continue;
      const m = S.match(new RegExp('(?:' + re.source + ')[^,;:)\\n]{0,24}', re.flags.replace('g', ''))); if (!m) continue;
      let tail = m[0].slice(m[0].search(re) + (m[0].match(re) || [''])[0].length);
      for (const [k2, re2] of Object.entries(RD_SUMK)) { if (k2 === k) continue; const j = tail.search(re2); if (j >= 0) tail = tail.slice(0, j); }
      if (k === 'bp') { const b = tail.match(/(\d{2,3})\s*\/\s*(\d{2,3})/), v = String(r.value).match(/(\d{2,3})\s*\/\s*(\d{2,3})/); if (b && v && (b[1] !== v[1] || b[2] !== v[2])) rdX(r, 'summary'); continue; }
      const ns = (tail.match(/\d+(?:\.\d+)?(?!\s*(?:년|개월|주|일|세|회|번|차|cm|mm|배))/g) || []).map(Number); if (!ns.length) continue;
      const v = rdNum(r.orig ? r.orig : r.value), cur = /→|->|>/.test(tail) ? ns[ns.length - 1] : null;
      if (v == null) continue;
      if (cur != null ? Math.abs(cur - v) > 1e-9 : !ns.some(x => Math.abs(x - v) < 1e-9)) rdX(r, 'summary');
    }
    for (const [k, re] of Object.entries(RD_SUMQ)) {
      const r = by[k]; if (!r) continue;
      const m = S.match(new RegExp('(?:' + re.source + ').{0,14}', 'i')); if (!m) continue;
      const w = rdWord(m[0].slice(m[0].search(re))), v = rdWord(r.value);
      if (w && v && w !== v) rdX(r, 'summary');
    }
    for (const [re, keys] of RD_GRADE) {
      const m = S.match(re); if (!m) continue;
      const code = (m[1] + (m[2] || '')).toUpperCase(), cand = keys.map(k => by[k]).filter(Boolean);
      if (cand.length && !cand.some(r => { const g = String(r.value).match(re); return g && (g[1] + (g[2] || '')).toUpperCase() === code; })) cand.forEach(r => { if (String(r.value).match(re)) rdX(r, 'summary'); });
    }
  }
  // 8. a grade against its own words: a 4 or 5 called normal, or a 1 or 2 sent to biopsy
  rows.forEach(r => {
    if (!RD_TEXT_KEYS.has(r.key) || r.date) return;
    for (const [re] of RD_GRADE) {
      const g = String(r.value).match(re); if (!g) continue; const n = +g[1];
      const calm = /특이\s*소견\s*없|이상\s*소견\s*없|정상\s*(소견)?\.|no\s+(significant|suspicious)\s+finding|negative\./i.test(r.value), bx = /조직\s*검사\s*(를\s*)?(권|필요|시행\s*필요)|biopsy\s+(is\s+)?recommended/i.test(r.value);
      if ((n >= 4 && calm && !bx) || (n <= 2 && bx)) rdX(r, 'grade');
    }
  });
  // 9. dates: the exam cannot be in the future or older than its own past columns, and should match the result column header
  const pastDates = rows.flatMap(r => (r.past || []).map(p => p.date));
  if (meta.date && ((ctx.asOf && meta.date > ctx.asOf) || pastDates.some(d => d >= meta.date) || (meta.resultDate && meta.resultDate !== meta.date))) meta.dateCheck = 'date';
  return meta;
}
// a number that still needs the member's check does not feed the rules engine until fixed
const rdHeld = r => r.check.includes('num') || r.check.includes('range');
// the record shape A.parseRecord reads; map[j] = index in meta.items of raw line j
function rdRaw(meta, fallbackDate) {
  const map = [], lines = [];
  meta.items.forEach((r, i) => {
    if (rdHeld(r)) return;
    map.push(i);
    const v0 = r.vko && !/[가-힣]/.test(r.value) ? r.vko : r.value;
    lines.push(Object.assign({ label: RD_BY[r.key].ko, value: r.unit && !String(v0).includes(r.unit) && rdNum(v0) != null && !/[가-힣]/.test(v0) ? `${v0} ${r.unit}` : v0 }, r.date ? { date: r.date } : {}));
  });
  // tumor markers and TSH: read and coded, and the rules engine also uses them (de-escalation or follow-up)
  meta.other.forEach(o => { const c = RD_BY[o.key]; if (c && c.ref && !rdHeld(o) && ['afp', 'cea', 'psa', 'ca199', 'tsh', 'ferritin', 'mcv'].includes(o.key)) lines.push(Object.assign({ label: c.ko, value: o.value }, o.date ? { date: o.date } : {})); });
  // past columns: kept for trends (growth of a nodule, A1c rising), never read as this exam's value
  const hist = [];
  meta.items.forEach(r => (r.past || []).forEach(p => { if (rdNum(p.value) != null || RD_TEXT_KEYS.has(r.key) || /[가-힣a-z]/i.test(p.value)) hist.push({ label: RD_BY[r.key].ko, value: r.conv && rdNum(p.value) != null ? (() => { const x = { value: p.value, unit: r.orig ? r.orig.replace(/^[\d.,\s-]+/, '') : '' }; rdConvert(r.key, x); return x.value; })() : p.value, date: p.date }); }));
  return { source: meta.center || (meta.origin === 'us' ? '미국 병원 기록' : meta.origin === 'other' ? '검진기관' : '한국 검진기관'), type: meta.type || (meta.origin === 'us' ? '검사 기록' : '건강검진'), date: meta.date || fallbackDate, lines, map, hist };
}
const rdNeedsCheck = r => r.check.length > 0;

/* ---------- screens: upload, live reading, review edits, inspector ---------- */
// two examples: a Korean checkup report, and a US patient-portal printout for members born elsewhere
const RD_SAMPLES = { kr: { origin: 'kr', pages: ['sample/page1.jpg', 'sample/page2.jpg'], pre: 'sample/precomputed.json' }, us: { origin: 'us', pages: ['sample/us1.jpg'], pre: 'sample/us_precomputed.json' } };
// a showcase member brings their own report (one of the frozen eval reports); others get the Korean or US example
function rdSample() { const P = !S.jr && persona(); if (P && P.sample) return P.sample; return RD_SAMPLES[S.p.country && S.p.country !== 'KR' && !S.jr ? 'us' : 'kr']; }
function rdState() { return S.rd || (S.rd = { files: null, urls: [], busy: false, n: 0, live: [], err: null, meta: null, id: 0 }); }
const rdFreeImgs = R => { (R && R.imgs || []).flat().forEach(u => u && URL.revokeObjectURL(u)); if (R) R.imgs = null; };
function rdReset() { if (S.rd) { (S.rd.urls || []).forEach(u => u && URL.revokeObjectURL(u)); rdFreeImgs(S.rd); } S.rd = null; }
function rdPick(list) {
  const R = rdState(); if (R.busy) return;
  (R.urls || []).forEach(u => u && URL.revokeObjectURL(u));
  R.files = Array.from(list || []).slice(0, 8); R.urls = R.files.map(f => /^image\//.test(f.type) ? URL.createObjectURL(f) : null); R.err = null;
  if (!R.files.length) { R.files = null; renderPhone(); return; }
  rdRun('file');   // picking a file is the go signal
}
const RD_ERR = {
  unavailable: ['이 화면에서는 AI 판독을 쓸 수 없어요. claude.ai에 로그인해서 대화 화면이나 아티팩트 화면 안에서 열어 주세요. 예시 결과지는 미리 읽어 둔 결과로 볼 수 있어요.', 'AI reading is not available in this view. Open it inside claude.ai while signed in. The example still works with a saved reading.'],
  images_unavailable: ['이 화면에서는 이미지를 Claude에 보낼 수 없어요. claude.ai 앱이나 웹 안에서 열어 주세요.', 'This view cannot send images to Claude. Open it inside the claude.ai app or website.'],
  not_granted: ['AI 판독 사용을 허용하지 않으셨어요. 페이지를 새로 고친 뒤 다시 누르면 허용 창이 다시 떠요.', 'AI reading was not allowed. Reload the page and try again to see the prompt.'],
  sampling_disabled: ['이 계정이나 조직에서는 Claude를 쓸 수 없게 되어 있어요.', 'Claude is not available for this account or organization.'],
  capability_disabled: ['이 화면에서는 AI 판독이 꺼져 있어요.', 'AI reading is turned off in this view.'],
  session_expired: ['로그인이 만료됐어요. claude.ai에 다시 로그인해 주세요.', 'Your sign-in expired. Sign in to claude.ai again.'],
  rate_limited: ['잠깐 요청이 많았거나 사용 한도에 닿았어요. 조금 뒤에 다시 해 주세요.', 'Too many requests or a usage limit. Try again a little later.'],
  image_rejected: ['이 파일은 보낼 수 없어요. 20MB 이하의 JPG, PNG 사진이나 PDF로 올려 주세요.', 'This file cannot be sent. Use a JPG or PNG under 20 MB, or a PDF.'],
  format: ['이 사진 형식은 읽을 수 없어요. JPG나 PNG, PDF로 올려 주세요. 아이폰 사진은 화면 캡처로 올리면 돼요.', 'This photo format cannot be read. Use JPG, PNG or PDF; on iPhone, a screenshot works.'],
  parse: ['결과지를 읽었지만 정리하지 못했어요. 한 번 더 해 주세요.', 'The report was read but could not be organized. Please try again.'],
  refused: ['Claude가 이 내용을 처리하지 않았어요. 결과지 페이지만 올렸는지 확인해 주세요.', 'Claude declined this input. Check that only report pages were uploaded.'],
  empty: ['검진 결과 항목을 찾지 못했어요. 결과 표가 보이게 다시 찍어 주세요.', 'No checkup results were found. Retake the photo so the results table is visible.'],
  empty_completion: ['검진 결과 항목을 찾지 못했어요. 결과 표가 보이게 다시 찍어 주세요.', 'No checkup results were found. Retake the photo so the results table is visible.'],
  cancelled: ['읽기를 멈췄어요.', 'Reading stopped.'],
  fail: ['읽는 중에 문제가 생겼어요. 다시 해 주세요.', 'Something went wrong while reading. Please try again.']
};
function rUpload(b, f) {
  const R = rdState(), mine = !!R.files, fail = mine && R.err && !R.busy;
  const thumbs = mine ? R.files.map((fl, i) => R.urls[i] ? `<figure class="rdpg"><img src="${R.urls[i]}" alt=""><figcaption>${esc(fl.name)}</figcaption></figure>` : `<figure class="rdpg pdf">${ic('file')}<figcaption>${esc(fl.name)}</figcaption></figure>`).join('') : '';
  const pickers = `<div class="uplbig">
    <label class="upl${R.busy ? ' dis' : ''}">${ic('file')}<b>${t('PDF 파일', 'PDF file')}</b><small>${t('이메일이나 카카오톡으로 받은 파일', 'From email or KakaoTalk')}</small><input id="rdfile" type="file" accept="application/pdf,image/*" multiple hidden ${R.busy ? 'disabled' : ''}></label>
    <label class="upl${R.busy ? ' dis' : ''}">${ic('camera')}<b>${t('사진 찍기', 'Take photos')}</b><small>${t('종이 결과지, 여러 장도 돼요', 'Paper report, several pages are fine')}</small><input id="rdcam" type="file" accept="image/*" capture="environment" multiple hidden ${R.busy ? 'disabled' : ''}></label></div>`;
  const failBox = fail ? `<div class="rdfail" role="alert"><b>${t('이번에는 AI가 결과지를 다 읽지 못했어요', 'The AI could not finish reading this time')}</b><p>${esc(t(...(RD_ERR[R.err] || RD_ERR.fail)))}</p>
    ${R.team ? `<p class="rdteamok">${ic('check', 'sm')}${t('안심팀에 보냈어요. 하루 안에 카카오톡으로 정리해 드릴게요.', 'Sent to the Ansim team. You will get the summary on KakaoTalk within a day.')}</p>` : `<div class="rdfb"><button class="btn sec" data-act="rdgo">${t('다시 읽기', 'Try again')}</button><button class="btn" data-act="rdteam">${t('안심팀에 맡기기', 'Send to the Ansim team')}</button></div><p class="fine">${t('안심팀이 직접 보고 하루 안에 카카오톡으로 정리해 드려요.', 'A person on the Ansim team reads it and sends the summary within a day.')}</p>`}
    <small class="rdcode" title="${esc(R.errMsg || '')}">${t('오류 코드', 'Error code')} ${esc(R.err)}</small></div>` : '';
  b.innerHTML = `${backBtn()}<h2 class="qt">${t('결과지 올리기', 'Upload your report')}</h2>
  <p class="jsub">${t('PDF나 사진을 올리면 AI가 읽고 쉬운 말로 정리해 드려요.', 'Upload the PDF or photos. The AI reads them and explains in plain words.')}</p>
  ${failBox}<div id="rdstat">${rdStatHTML()}</div>
  ${mine ? `<div class="rdpgs ${R.busy ? 'scanning' : ''}${fail ? ' sm' : ''}">${thumbs}<div class="scan"></div></div>` : pickers}`;
  f.innerHTML = R.busy ? `<button class="btn sec" data-act="rdstop">${t('멈추기', 'Stop')}</button><button class="btn" disabled>${t('AI가 읽는 중', 'AI is reading')}</button>`
    : mine ? `<label class="btn sec">${ic('file')}${t('다른 파일', 'Other file')}<input id="rdfile" type="file" accept="image/*,application/pdf" multiple hidden></label><button class="btn" data-act="rdsample">${t('예시 결과지로 보기', 'Use the example')}</button>`
    : `<button class="btn sec" data-act="rdsample">${ic('spark')}${t('데모: 예시 결과지로 보기', 'Demo: use the example report')}</button>`;
}
function rdStatHTML() {
  const R = S.rd; if (!R || !R.busy) return '';
  const sec = R.t0 ? Math.floor((Date.now() - R.t0) / 1000) : 0;
  const pg = R.pg ? ` (${R.pg[0]}/${R.pg[1]}${t('쪽', '')})` : '';
  const pt = R.parts && R.parts[1] > 1 ? t(`, 나눠 읽기 ${R.parts[0]}/${R.parts[1]} 완료`, `, part ${R.parts[0]}/${R.parts[1]} done`) : '';
  const st = { prep: t('결과지를 준비하는 중', 'Preparing pages'), pdf: t('PDF 쪽을 이미지로 바꾸는 중', 'Rendering PDF pages') + pg, img: t('사진을 정리하는 중', 'Preparing photos') + pg, read: (R.n ? t('AI가 항목을 적는 중', 'AI is writing out results') : t('AI가 결과지를 살펴보는 중', 'AI is studying the report')) + pt, verify: t('안내에 쓰이는 항목을 AI가 결과지와 한 번 더 맞춰 보는 중', 'AI is checking the results that drive the plan against the pages once more') }[R.stage] || '';
  const hint = R.stage === 'read' && !R.n ? (R.parts && R.parts[1] > 1 ? t(`쪽이 많아서 ${R.parts[1]}번에 나눠 두 개씩 동시에 읽어요. `, `Many pages, so they are read in ${R.parts[1]} parts, two at a time. `) : '') + t('처음이면 Claude 사용 허용 창이 먼저 떠요. 보통 1분 안에 끝나요.', 'The first time, a prompt asks you to allow Claude. Usually done within a minute.') : '';
  const live = R.live.slice(-5).map(x => `<li><span>${esc(x.label)}</span><b>${esc(x.value)}</b></li>`).join('');
  return `<div class="rdlive"><div class="rdlh"><span class="spin"></span>${esc(st)}<em>${R.n ? t(`항목 ${R.n}개`, `${R.n} items`) + ', ' : ''}${sec}${t('초', 's')}</em></div>${hint ? `<p class="rdhint">${esc(hint)}</p>` : ''}${live ? `<ul>${live}</ul>` : ''}</div>`;
}
function rdStat() { const el = $('#rdstat'); if (el) el.innerHTML = rdStatHTML(); }
function rdLive(text) {
  const out = []; const re = /\{[^{}]*"key"\s*:[^{}]*\}/g; let m;
  while ((m = re.exec(text))) { try { const o = JSON.parse(m[0]); if (o.label && o.value && !RD_PII.test(o.label)) out.push({ label: rdScrub(o.label), value: rdScrub(String(o.value)).slice(0, 60) }); } catch (e) { } }
  return out;
}
let RD_TICK = null, RD_CTL = null;
async function rdRun(kind) {
  const R = rdState(); if (R.busy) return;
  Object.assign(R, { busy: true, err: null, errMsg: '', n: 0, live: [], stage: 'prep', t0: Date.now(), parts: null }); renderPhone();
  clearInterval(RD_TICK); RD_TICK = setInterval(rdStat, 1000);
  RD_CTL = new AbortController();
  try {
    // the example report is a saved reading shown at once: the demo never waits on a live call
    if (kind === 'sample') {
      const files = await Promise.all(rdSample().pages.map(async (u, i) => new File([await (await fetch(u)).blob()], `page${i + 1}.jpg`, { type: 'image/jpeg' })));
      const intake = await rdIntake(files, (st, k, tot) => { R.stage = st; R.pg = k ? [k, tot] : null; rdStat(); }, 6);
      const json = await (await fetch(rdSample().pre)).json();
      R.stage = 'read'; R.t0 = Date.now(); R.live = rdLive(JSON.stringify(json)); R.n = R.live.length; rdStat();
      await rdWait(700);
      const meta = rdNormalize(json, { birthYear: S.p.birthYear, sex: S.p.sex, asOf: AS_OF });
      rdFreeImgs(R); R.imgs = intake.batches.map(b => b.flatMap(pg => pg.blobs.map(bl => URL.createObjectURL(bl)))); R.intake = { batches: intake.batches.map(b => b.map(pg => ({ n: pg.n, k: pg.blobs.length }))) }; rdLocate(meta, R.intake);
      Object.assign(meta, { live: false, ms: 0, pages: intake.nPages, tiles: intake.tiles, photos: 0, parts: 1, kind, raw: json, id: ++R.id, failed: [] });
      clearInterval(RD_TICK); rdApply(meta); return;
    }
    const C = await rdClaude();
    const intake = await rdIntake(R.files, (st, k, tot) => { R.stage = st; R.pg = k ? [k, tot] : null; rdStat(); }, C && C.maxCount);
    R.stage = 'read'; R.t0 = Date.now(); R.parts = [0, intake.batches.length]; rdStat();
    const out = await rdExtract(C, intake, RD_CTL.signal, txt => { R.live = rdLive(txt); R.n = R.live.length; rdStat(); }, (d, tot) => { R.parts = [d, tot]; rdStat(); });
    const meta = rdNormalize(out.json, { birthYear: S.p.birthYear, sex: S.p.sex, asOf: AS_OF });
    if (!meta.items.length) throw Object.assign(new Error('empty'), { code: 'empty' });
    rdFreeImgs(R); R.imgs = intake.batches.map(b => b.flatMap(pg => pg.blobs.map(bl => URL.createObjectURL(bl)))); R.intake = { batches: intake.batches.map(b => b.map(pg => ({ n: pg.n, k: pg.blobs.length }))) }; rdLocate(meta, R.intake);
    // the second look only helps photos and scans, and never blocks the result: it gets a minute at most
    if (!out.textOnly && C.images) {
      R.stage = 'verify'; R.t0v = Date.now(); rdStat();
      const vc = new AbortController(), stop = () => vc.abort(); RD_CTL.signal.addEventListener('abort', stop);
      const timer = setTimeout(stop, 60000);
      try { rdVerifyApply(meta, await rdVerify(C, intake, meta, vc.signal)); } catch (e) { if (RD_CTL.signal.aborted) throw e; meta.verifySkipped = true; }
      clearTimeout(timer); meta.msVerify = Date.now() - R.t0v;
    }
    Object.assign(meta, { live: true, ms: out.ms, pages: intake.nPages, tiles: intake.tiles, photos: intake.photos, parts: out.parts || 1, pdfText: intake.pdfText, textOnly: !!out.textOnly, skipped: intake.skipped || [], failed: out.failed || [], kind, raw: out.json, id: ++R.id });
    clearInterval(RD_TICK);
    rdApply(meta);
  } catch (e) {
    clearInterval(RD_TICK);
    R.busy = false; R.err = (e && e.code) || 'fail'; R.errMsg = e && e.code ? '' : String((e && e.message) || e).slice(0, 120);
    if (window.console) console.warn('[ansim reader]', e);
    renderPhone();
  }
}
function rdStop() { if (RD_CTL) RD_CTL.abort(); }
function rdRecord(meta) { const raw = rdRaw(meta, S.jr ? JR_REC_DATE : AS_OF), rec = A.parseRecord(raw); rec.rdId = meta.id; rec.rdMap = raw.map; if (meta.origin === 'us') rec.origin = 'us_doc'; else if (meta.origin === 'other') rec.origin = 'home'; return rec; }
// a saved reading knows where each row sits on its page (0 top, 1 bottom); turn that into the strip image and the
// position inside it, using the same strip cut as rdPageBlobs, so the review screen can show the evidence crop
function rdLocate(meta, intake) {
  if (!intake) return;
  meta.items.concat(meta.other).forEach(r => {
    if (r.img || r.py == null || !r.page) return;
    intake.batches.forEach((b, bi) => {
      let off = 0;
      for (const pg of b) {
        if (pg.n === r.page) {
          const k = pg.k, step = 1 / k, ov = 0.06 * step; let best = null;
          for (let j = 0; j < k; j++) { const y0 = Math.max(0, j * step - ov), y1 = Math.min(1, (j + 1) * step + ov); if (r.py >= y0 && r.py <= y1) { const d = Math.abs(r.py - (y0 + y1) / 2); if (!best || d < best.d) best = { j, y0, y1, d }; } }
          if (best) { r.part = bi; r.img = off + best.j + 1; r.y = (r.py - best.y0) / (best.y1 - best.y0); }
        }
        off += pg.k;
      }
    });
  });
}
/* ---------- demo: put one reading mistake in on purpose and watch the checks catch it ----------
   The mistake is applied to the reading as returned, then everything after it runs unchanged (normalizing,
   cross-checks, the plan). The review screen says plainly that the mistake was put in for the demo. */
const RD_DEMO = [
  { k: 'past', ko: '이전 연도 값으로 읽기', en: 'Read the past column', keys: ['egfr', 'a1c', 'ldl', 'fpg', 'cr', 'hb'], ok: i => (i.past || []).some(p => p.value !== i.value), apply: i => { i.value = i.value_ko = i.past.find(p => p.value !== i.value).value; } },
  { k: 'decimal', ko: '소수점 빠뜨리기', en: 'Drop a decimal point', keys: ['a1c', 'cr', 'hb'], ok: i => /\d\.\d/.test(i.value), apply: i => { i.value = i.value_ko = i.value.replace('.', ''); } },
  { k: 'digit', ko: '숫자 하나 잘못 읽기', en: 'Misread one digit', keys: ['fpg', 'ldl', 'egfr', 'alt'], ok: i => /^\d{2,3}$/.test(i.value), apply: i => { const m = { 0: '8', 1: '7', 2: '7', 3: '8', 4: '9', 5: '6', 6: '5', 7: '1', 8: '3', 9: '4' }; i.value = i.value_ko = m[i.value[0]] + i.value.slice(1); } },
  { k: 'flip', ko: '음성과 양성 바꿔 읽기', en: 'Flip negative and positive', keys: ['hbsag', 'hcv', 'antihbs'], ok: i => /음성|양성/.test(i.value), apply: i => { i.value = i.value_ko = /음성/.test(i.value) ? i.value.replace('음성', '양성') : i.value.replace('양성', '음성'); } },
  { k: 'unit', ko: '단위 없이 mmol/L로 읽기', en: 'Read mmol/L without a unit', keys: ['fpg'], ok: i => /^\d+$/.test(i.value), apply: i => { i.value = i.value_ko = (+i.value / 18.016).toFixed(1); i.unit = ''; } }
].map(d => Object.assign(d, { pick: j => d.keys.map(k => j.items.find(i => !i.date && i.key === k && d.ok(i))).find(Boolean) }));
function rdDemoList() { const M = S.rd && S.rd.meta, raw = M && (M.base || M.raw); return raw && raw.items ? RD_DEMO.filter(d => d.pick(raw)) : []; }
function rdDemo(k) {
  const R = S.rd, M = R && R.meta; if (!M) return;
  const base = M.base || M.raw;
  if (k === 'undo') { const m = R.metaBase; if (m) { R.metaBase = null; rdApply(m); } return; }
  const d = RD_DEMO.find(x => x.k === k); if (!d) return;
  const j = JSON.parse(JSON.stringify(base)), it = d.pick(j); if (!it) return;
  const from = it.value + (it.unit ? ' ' + it.unit : ''); d.apply(it);
  const meta = rdNormalize(j, { birthYear: S.p.birthYear, sex: S.p.sex, asOf: AS_OF }); rdLocate(meta, R.intake);
  ['live', 'ms', 'pages', 'tiles', 'photos', 'parts', 'pdfText', 'kind'].forEach(x => { meta[x] = M[x]; });
  const row = meta.items.concat(meta.other).find(r => r.label === it.label && !r.date);
  Object.assign(meta, { raw: j, base, id: ++R.id, demo: { k, label: it.label, from, to: it.value + (it.unit ? ' ' + it.unit : t(' (단위 없음)', ' (no unit)')), caught: !!(row && row.check.length) } });
  if (!R.metaBase) R.metaBase = M.demo ? R.metaBase : M;
  rdApply(meta);
}
function rdApply(meta) {
  const R = S.rd; R.busy = false; R.meta = meta;
  const before = evalMe(); snapshot();
  S.p.answers.recordChoice = 'upload'; S.p.record = rdRecord(meta);
  if (meta.sex && !S.p.sex) S.p.sex = meta.sex;
  if (meta.birthYear && !S.p.birthYear) S.p.birthYear = meta.birthYear;
  if (S.jr) { S.jr.uploaded = true; brTrim(); }
  const n = S.p.record.lines.filter(x => x.found.length).length;
  noteChange('record', meta.origin === 'us' ? t('검사 기록', 'Test records') : t('결과지', 'Report'), t(`AI 판독 ${meta.items.length + meta.other.length}개 항목, 그중 ${n}개가 안내에 쓰여요`, `AI read ${meta.items.length + meta.other.length} results; ${n} feed the plan`), before); S.log[0].upload = true;
  S.screen = 'review'; S.itab = S.jr ? S.itab : 'read'; renderPhone(); renderInspector();
}
function rdEdit(i, v) {
  const M = S.rd && S.rd.meta; if (!M || !M.items[i]) return;
  const it = M.items[i]; v = rdScrub(String(v).trim()); if (!v || v === it.value) return;
  const c = RD_BY[it.key], chk = [];
  if (c && c.range) { const n = rdNum(v); if (n == null) chk.push('num'); else if (n < c.range[0] || n > c.range[1]) chk.push('range'); }
  Object.assign(it, { value: v, conf: 1, check: chk, edited: true, src: 'detail' });
  S.p.record = rdRecord(M); if (S.jr) brTrim();
  renderPhone(); renderInspector();
}
/* ---------- how the report changed the questionnaire ---------- */
const RD_QKEYS = { bmi: ['height', 'weight'], hbv: ['hbsag', 'antihbs', 'antihbc'], hbvCare: ['hbsag'], hbvInterval: ['hbsag'], egd: ['egd'], egdFinding: ['egd'], colo: ['colo'], coloPolyp: ['colo'], dm: ['a1c', 'fpg'], mammo: ['mammo'], cervix: ['pap'], bmi: ['height', 'weight'], hp: ['hp_igg', 'hp_direct'], tb: ['cxr'] };
const RD_QSKIP = new Set(['record', 'country', 'birthYear', 'sex', 'arrivalYear', 'symptoms', 'hx']);
function rdQText(q, p) { try { const r = typeof q.text === 'function' ? q.text(p) : q.text; return r ? r.ko : ''; } catch (e) { return ''; } }
function rdQDiff() {
  if (!rdMine()) return null;
  const pend = p => A.QUESTIONS.filter(q => { try { return !RD_QSKIP.has(q.id) && q.when(p) && !q.done(p); } catch (e) { return false; } });
  const p2 = clone(S.p), p1 = clone(S.p); delete p1.record; p1.answers.recordChoice = 'none';
  const a = pend(p1), b = pend(p2), inA = q => a.some(x => x.id === q.id);
  return { skipped: a.filter(q => !b.some(x => x.id === q.id)), added: b.filter(q => !inA(q)), changed: b.filter(q => inA(q) && rdQText(q, p1) !== rdQText(q, p2)), before: a.length, after: b.length };
}
// the report line behind a question, for the member to see ("2쪽 B형간염 표면항원 음성")
function rdWhy(qid) {
  const M = S.rd && S.rd.meta; if (!M) return '';
  const ks = RD_QKEYS[qid] || [], its = M.items.filter(i => ks.includes(i.key) && !rdHeld(i)).slice(0, 2);
  return its.map(it => `${it.page ? it.page + t('쪽 ', 'p ') : ''}${it.label}: ${String(it.value).replace(/\s+/g, ' ').slice(0, 26)}`).join(', ');
}
function rdQBanner(q) {
  const D = rdQDiff(); if (!D || !q) return '';
  if (!D.added.concat(D.changed).some(x => x.id === q.id)) return '';
  const w = rdWhy(q.id);
  return `<div class="know rdfrom">${ic('file')}<span>${t('결과지를 보고 바꾼 질문이에요', 'Asked because of your report')}${w ? `<small>${esc(w)}</small>` : ''}</span></div>`;
}
function rdQHTML() {
  const D = rdQDiff(); if (!D || !(D.skipped.length || D.added.length || D.changed.length)) return '';
  const li = q => `<li><b>${esc(ql(q.id))}</b>${rdWhy(q.id) ? `<span>${esc(rdWhy(q.id))}</span>` : ''}</li>`;
  const nw = D.added.concat(D.changed);
  return `<div class="rdq"><h6>${t('결과지를 읽어서 질문이 바뀌었어요', 'Your report changed the questions')}</h6>
  <p>${D.after < D.before ? t(`물어볼 질문이 ${D.before}개에서 ${D.after}개로 줄었어요.`, `Questions to ask went from ${D.before} to ${D.after}.`) : D.after > D.before ? t(`결과지에서 확인할 게 생겨서 질문이 ${D.after - D.before}개 늘었어요.`, `The report raised ${D.after - D.before} more question${D.after - D.before > 1 ? 's' : ''}.`) : t('결과지 내용에 맞춰 질문을 바꿨어요.', 'Questions were reworded to match your report.')}</p>
  ${D.skipped.length ? `<div class="rdqs"><span class="rdqh">${t(`결과지로 답이 돼서 안 물어봐요 ${D.skipped.length}`, `Answered by the report ${D.skipped.length}`)}</span><ul>${D.skipped.map(li).join('')}</ul></div>` : ''}
  ${nw.length ? `<div class="rdqs"><span class="rdqh">${t(`결과지를 보고 새로 묻거나 바꿔서 물어요 ${nw.length}`, `New or reworded because of the report ${nw.length}`)}</span><ul>${nw.map(li).join('')}</ul></div>` : ''}</div>`;
}
const rdMine = () => !!(S.rd && S.rd.meta && S.p.record && S.p.record.rdId === S.rd.meta.id);
// the strip of the page the value was read from, centred on its row, so the member can compare without hunting
function rdCropHTML(it) {
  const R = S.rd, u = R && R.imgs && it.part != null && it.img ? (R.imgs[it.part] || [])[it.img - 1] : null;
  if (!u || it.y == null) return '';
  return `<div class="rdcrop" role="img" aria-label="${esc(t('결과지에서 이 항목이 있는 부분', 'Where this result is on the report'))}" style="background-image:url('${u}');background-position:15% ${Math.round(it.y * 100)}%"></div>`;
}
function rdReviewHTML() {
  const M = S.rd.meta, rec = S.p.record, map = rec.rdMap || [], groups = {};
  const lineOf = i => { const j = map.indexOf(i); return j >= 0 ? rec.lines[j] : null; };
  M.items.forEach((it, i) => {
    const ln = lineOf(i), c = RD_BY[it.key];
    const g = rdNeedsCheck(it) ? 'chk' : ln && ln.found.length ? (GROUP_OF[ln.found[0].k] || 'other') : 'more';
    (groups[g] = groups[g] || []).push({ ln, it, c, i });
  });
  const nChk = M.items.filter(rdNeedsCheck).length, nUsed = rec.lines.filter(l => l.found.length).length;
  const where = it => [it.page ? t(`${it.page}쪽`, `p. ${it.page}`) : '', it.src === 'summary' ? t('종합소견', 'summary') : ''].filter(Boolean).join(', ');
  const row = ({ ln, it, c, i }) => {
    const chk = rdNeedsCheck(it), held = rdHeld(it), w = where(it);
    const us = ln && ln.found.length ? ln.found.map(fd => esc(fd.en) + (fd.icd ? ` <code>${esc(fd.icd)}</code>` : '')).join('<br>') : esc(c.en);
    const why = [...(it.xwhy || []).map(c => RD_XWHY[c] ? t(...RD_XWHY[c]) : ''), it.fixedFrom ? t(`AI가 한 번 더 읽고 고쳤어요 (처음 읽은 값 ${it.fixedFrom})`, `AI read it again and changed it (first read ${it.fixedFrom})`) : '', it.added ? t('처음 읽을 때 빠졌다가 두 번째 확인에서 찾은 항목이에요', 'Missed on the first read and found on the second look') : ''].filter(Boolean).join('. ');
    const fixMsg = (why ? why + '. ' : '') + (held ? t(`${it.page ? it.page + '쪽에 있는 ' : ''}숫자를 적어 주시면 안내에 반영할게요.`, `Type the number${it.page ? ' from page ' + it.page : ''} and we'll use it.`)
      : t(`${it.page ? it.page + '쪽과 ' : '결과지와 '}같은지만 봐 주세요. 다르면 고치면 돼요.`, `Check it matches${it.page ? ' page ' + it.page : ' the report'}. Edit if not.`));
    const crop = chk ? rdCropHTML(it) : '';
    return `<div class="frow ${chk ? 'chk' : ''}"><span class="ko">${w ? `<span class="rdpgtag">${esc(w)}</span>` : ''}${esc(it.label)}: ${esc(it.value)}${it.unit && !String(it.value).includes(it.unit) && !/[가-힣]/.test(it.value) ? ' ' + esc(it.unit) : ''}${it.date ? ` <span class="muted">(${esc(it.date)})</span>` : ''}${it.orig ? ` <span class="muted">(${esc(t('원래 표기', 'as printed'))} ${esc(it.orig)})</span>` : ''}${it.past && it.past.length ? ` <span class="muted">${esc(t('이전', 'before'))} ${esc(it.past.slice(0, 2).map(p => p.value.length > 14 ? p.date.slice(0, 7) : `${p.value} (${p.date.slice(0, 7)})`).join(', '))}</span>` : ''}</span>
    <span class="en">${held ? esc(c.en) : us}${c.loinc ? ` <code>LOINC ${esc(c.loinc)}</code>` : ''}</span>
    ${crop}${chk ? `<label class="rdfix"><span>${esc(fixMsg)}</span><input data-rdi="${i}" value="${held ? '' : esc(it.value)}" placeholder="${esc(held ? t('예: 5.4', 'e.g. 5.4') : '')}" aria-label="${esc(it.label)}"></label>` : it.edited ? `<span class="rdok">${ic('check', 'sm')}${t('직접 고침', 'Fixed by you')}</span>` : ''}</div>`;
  };
  const other = M.other.map(o => { const w = where(o); return `<div class="frow"><span class="ko">${w ? `<span class="rdpgtag">${esc(w)}</span>` : ''}${esc(o.label)}: ${esc(o.value)}${o.unit && !/[가-힣]/.test(o.value) ? ' ' + esc(o.unit) : ''}</span><span class="en">${esc(o.us || t('미국 코드 대응 없음, 원문 그대로 전달', 'No US code; passed on as written'))}${o.loinc ? ` <code>LOINC ${esc(o.loinc)}</code>` : ''}</span></div>`; }).join('');
  const more = (groups.more || []).map(row).join('') + other;
  const secs = Math.round(M.ms / 100) / 10;
  const chips = [t(`${M.pages}쪽`, `${M.pages} page${M.pages > 1 ? 's' : ''}`), M.live ? (M.parts > 1 ? t(`Claude ${M.parts}번에 나눠 판독, ${secs}초`, `Read by Claude in ${M.parts} parts, ${secs}s`) : t(`Claude 판독 ${secs}초`, `Read by Claude in ${secs}s`)) : t('미리 읽어 둔 결과', 'Saved reading'), t('이름, 주민번호는 저장 안 함', 'Name and ID not kept')];
  return `${backBtn()}<h2 class="qt">${t('AI가 읽은 결과', 'What AI read')}</h2>
  <p class="jsub">${t(`${M.items.length + M.other.length}개 항목을 읽었어요. 결과지에 있는 건 다시 묻지 않아요.`, `${M.items.length + M.other.length} results read. Nothing on the report will be asked again.`)}</p>
  <div class="rdchips">${chips.map(c => `<span>${esc(c)}</span>`).join('')}</div>
  ${(M.failed || []).length ? `<div class="know warn">${ic('info')}<span>${t(`${M.failed.join(', ')}쪽은 읽지 못했어요. 안심팀이 직접 확인해서 카카오톡으로 알려 드릴게요.`, `Page ${M.failed.join(', ')} could not be read. The Ansim team will check it and message you.`)}</span></div>` : ''}
  ${nChk ? `<p class="rdsoft">${t(`${nChk}개만 결과지와 한 번 맞춰 봐 주세요. 맨 위에 쪽 번호와 같이 있어요.`, `Just ${nChk} to compare with your report. They are at the top with page numbers.`)}</p>` : ''}
  ${M.demo ? `<div class="know warn rddemo">${ic('info')}<span>${t(`시연용으로 실수를 일부러 넣었어요. ${esc(M.demo.label)}의 원래 값은 ${esc(M.demo.from)}이고, AI가 ${esc(M.demo.to)}(으)로 잘못 읽었다고 가정했어요. ${M.demo.caught ? '교차 검증이 잡아서 맨 위에 확인 요청으로 올렸어요.' : '이 실수는 결과지 안의 다른 정보로는 잡히지 않아요. 실제 판독에서는 두 번째 확인이 이 항목을 다시 읽어요.'}`, `A mistake was put in on purpose for this demo. ${esc(M.demo.label)} is ${esc(M.demo.from)}; we assume the AI misread it as ${esc(M.demo.to)}. ${M.demo.caught ? 'The cross-checks caught it and moved it to the top for checking.' : 'Nothing else on the report contradicts this one; in a live reading the second look reads this item again.'}`)}</span></div>` : ''}
  ${M.verify && M.verify.asked ? `<p class="rdsoft">${t(`안내에 쓰이는 ${M.verify.asked}개 항목은 AI가 결과지와 한 번 더 맞춰 봤어요${M.verify.fixed ? `. 그중 ${M.verify.fixed}개를 고쳤고, 맨 위에 처음 읽은 값과 함께 있어요` : ''}.`, `AI checked the ${M.verify.asked} results that drive your plan against the pages once more${M.verify.fixed ? `; ${M.verify.fixed} were changed and are at the top with the first reading` : ''}.`)}</p>` : ''}
  ${M.dateCheck ? `<p class="rdsoft">${t(`검진 날짜를 ${esc(M.date)}로 읽었는데 표 안의 날짜${M.resultDate ? `(${esc(M.resultDate)})` : ''}와 맞지 않아요. 결과지 맨 위 검진일을 한 번 봐 주세요.`, `The exam date was read as ${esc(M.date)} but the dates in the tables${M.resultDate ? ` (${esc(M.resultDate)})` : ''} disagree. Please check the exam date at the top of the report.`)}</p>` : ''}
  ${M.unread.length ? `<p class="rdsoft">${t('잘 안 보인 부분', 'Hard to see')}: ${esc(M.unread.join(', '))}</p>` : ''}
  ${groups.chk ? `<div class="fgrp"><h6>${t('한 번 봐 주세요', 'Take a quick look')}<span class="muted" style="font-weight:500">${groups.chk.length}</span></h6>${groups.chk.map(row).join('')}</div>` : ''}
  ${Object.keys(GROUPS).filter(g => groups[g]).map(g => `<div class="fgrp"><h6>${esc(tx(GROUPS[g]))}<span class="muted" style="font-weight:500">${groups[g].length}</span></h6>${groups[g].map(row).join('')}</div>`).join('')}
  ${rdQHTML()}
  ${more ? `<details class="rdmore"><summary>${ic('chevR', 'sm')}${t(`그 밖에 읽은 항목 ${(groups.more || []).length + M.other.length}개`, `${(groups.more || []).length + M.other.length} other results`)}</summary>${more}</details>` : ''}`;
}
function iRead() {
  const R = S.rd, M = R && R.meta;
  if (!M) return `<p class="empty">${t('결과지를 올리면 판독 과정이 여기에 나와요.', 'Upload a report to see the reading steps here.')}</p>`;
  const nChk = M.items.filter(rdNeedsCheck).length, nFound = S.p.record && rdMine() ? S.p.record.lines.filter(l => l.found.length).length : 0;
  const steps = [
    [t('받기', 'Intake'), t(`${M.pages}쪽을 이미지 ${M.tiles}장으로${M.tiles > M.pages ? ' (작은 글자가 또렷하게 가로로 나눔)' : ''}${M.photos ? `, 사진 ${M.photos}장은 종이만 잘라 밝기 보정` : ''}${M.pdfText ? ', PDF 글자층 함께' : ''}`, `${M.pages} page${M.pages > 1 ? 's' : ''} as ${M.tiles} image${M.tiles > 1 ? 's' : ''}${M.tiles > M.pages ? ' (cut into strips to keep small print sharp)' : ''}${M.photos ? `, ${M.photos} photo${M.photos > 1 ? 's' : ''} cropped to the paper and evened out` : ''}${M.pdfText ? ' plus PDF text layer' : ''}`)],
    [t('AI 판독', 'AI reading'), M.live ? t(`Claude가 고정 항목표로 추출${M.parts > 1 ? `, ${M.parts}번에 나눠 두 개씩 동시에` : ''}, ${Math.round(M.ms / 100) / 10}초`, `Claude extracts into a fixed schema${M.parts > 1 ? `, ${M.parts} parts two at a time` : ''}, ${Math.round(M.ms / 100) / 10}s`) : t('미리 읽어 둔 결과 (이 화면에선 AI 사용 불가)', 'Saved reading (AI not available in this view)')],
    [t('개인정보 거르기', 'Privacy scrub'), t(`이름, 주민번호, 연락처는 읽지 않게 지시하고, 남은 것도 한 번 더 걸러냄 (${M.dropped}개 삭제)`, `Told not to read name, ID or phone, then filtered again (${M.dropped} removed)`)],
    [t('교차 검증', 'Cross-checks'), t(`결과지 안에서 서로 맞는지 봄: 높음/낮음 표시, 음성/양성과 수치, 콜레스테롤 계산, 크레아티닌과 신사구체여과율, 키와 몸무게와 체질량지수, 종합 소견, 날짜. 확인 필요 ${nChk}개`, `Checks the report against itself: high/low marks, negative/positive vs index, the lipid panel, creatinine vs eGFR, height and weight vs BMI, the summary, dates. ${nChk} flagged`)],
    [t('두 번째 확인', 'Second look'), M.verify && M.verify.asked ? t(`안내에 쓰이는 ${M.verify.asked}개를 AI가 결과지와 다시 맞춰 봄: 같음 ${M.verify.confirmed}개, 고침 ${M.verify.fixed}개${M.msVerify ? `, ${Math.round(M.msVerify / 100) / 10}초` : ''}`, `AI re-read the ${M.verify.asked} results that drive the plan: ${M.verify.confirmed} confirmed, ${M.verify.fixed} changed${M.msVerify ? `, ${Math.round(M.msVerify / 100) / 10}s` : ''}`) : t('미리 읽어 둔 결과라 생략', 'Skipped for a saved reading')],
    [t('표준화', 'Mapping'), t(`표준 항목 ${M.items.length}개, LOINC 코드 ${M.items.filter(i => RD_BY[i.key].loinc).length + M.other.filter(o => o.loinc).length}개`, `${M.items.length} standard items, ${M.items.filter(i => RD_BY[i.key].loinc).length + M.other.filter(o => o.loinc).length} LOINC codes`)],
    [t('규칙 엔진', 'Rules engine'), t(`${nFound}개 항목이 검진 안내에 반영`, `${nFound} findings feed the plan`)]
  ];
  const rows = M.items.concat(M.other).map(it => { const c = RD_BY[it.key]; return `<tr class="${rdNeedsCheck(it) ? 'chk' : ''}"><td>${it.page || '-'}</td><td>${esc(it.label)}</td><td>${esc(String(it.value).slice(0, 40))}</td><td>${esc(c ? c.en : t('기타', 'Other'))}</td><td>${c && c.loinc ? esc(c.loinc) : '-'}</td><td>${Math.round(it.conf * 100)}</td></tr>`; }).join('');
  const demos = rdDemoList();
  const demo = demos.length ? `<div class="isub" style="margin-top:20px">${t('판독 실수 시연', 'Reading mistake demo')}</div><p class="ilead">${t('실수 하나를 일부러 넣으면, 같은 결과지의 다른 정보로 그 실수가 잡히는지 회원 화면에서 바로 볼 수 있어요.', 'Put one mistake in on purpose and see on the phone whether the rest of the report catches it.')}</p>
  <div class="rddemo-b">${demos.map(d => `<button class="btn sec sm" data-act="rddemo" data-v="${d.k}" aria-pressed="${!!(M.demo && M.demo.k === d.k)}">${esc(t(d.ko, d.en))}</button>`).join('')}${M.demo ? `<button class="btn sm" data-act="rddemo" data-v="undo">${t('원래대로', 'Undo')}</button>` : ''}</div>` : '';
  return `<div class="isub">${t('판독 단계', 'Reading pipeline')}</div><ol class="rdsteps">${steps.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ol>${demo}
  <div class="isub" style="margin-top:20px">${t('항목별 결과', 'Item by item')}</div><div class="rdtbl"><table><thead><tr><th>${t('쪽', 'Pg')}</th><th>${t('결과지 원문', 'As printed')}</th><th>${t('값', 'Value')}</th><th>${t('미국 용어', 'US term')}</th><th>LOINC</th><th>${t('신뢰도', 'Conf.')}</th></tr></thead><tbody>${rows}</tbody></table></div>
  <details class="rdjson"><summary>${t('AI가 돌려준 원본 JSON', 'Raw JSON from AI')}</summary><pre>${esc(JSON.stringify(M.raw, null, 1).slice(0, 4000))}</pre></details>`;
}
