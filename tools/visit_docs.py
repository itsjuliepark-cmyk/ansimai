import os
"""Render the US visit documents the care loop reads (endoscopy, pathology, MRI), and their saved readings.
All clinics, people and numbers are fictional. Usage: python3 visit_docs.py"""
import asyncio, json, html
from playwright.async_api import async_playwright
E = html.escape

CSS = """
*{box-sizing:border-box} body{margin:0;background:#fff;font:13.5px/1.45 'Helvetica Neue',Arial,sans-serif;color:#1d232a}
.pg{width:860px;padding:34px 40px 30px}
.lh{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #1f4e79;padding-bottom:10px}
.lh b{font-size:19px;color:#1f4e79;letter-spacing:.01em} .lh small{display:block;font-size:11.5px;color:#55606b;margin-top:3px}
.lh .r{text-align:right;font-size:11.5px;color:#55606b}
h1{font-size:15px;letter-spacing:.04em;margin:16px 0 8px;color:#1d232a}
h2{font-size:12.5px;letter-spacing:.05em;color:#1f4e79;margin:16px 0 5px;border-bottom:1px solid #d5dbe1;padding-bottom:3px}
table.pt{width:100%;border-collapse:collapse;font-size:12px;margin:6px 0 4px}
table.pt td{border:1px solid #d5dbe1;padding:5px 7px} table.pt td.k{background:#f2f5f8;color:#55606b;width:15%;white-space:nowrap}
p{margin:4px 0} ul{margin:3px 0 3px 18px;padding:0} li{margin:2px 0}
.dx{background:#f6f8fa;border-left:3px solid #1f4e79;padding:7px 10px;margin:6px 0;font-weight:600}
.ft{margin-top:18px;border-top:1px solid #d5dbe1;padding-top:7px;font-size:10.5px;color:#7a848e;display:flex;justify-content:space-between}
.sig{margin-top:10px;font-size:12px;color:#38424c}
"""

def page(org, addr, phone, title, pt, body, foot):
    rows = ''.join(f'<tr>{"".join(f"<td class=k>{E(k)}</td><td>{E(v)}</td>" for k, v in r)}</tr>' for r in pt)
    return f"""<!doctype html><html><head><meta charset=utf-8><style>{CSS}</style></head><body><div class=pg>
<div class=lh><div><b>{E(org)}</b><small>{E(addr)}</small></div><div class=r>{E(phone)}<br>Fictional clinic for a demo</div></div>
<h1>{E(title)}</h1><table class=pt>{rows}</table>{body}<div class=ft><span>{E(foot)}</span><span>Page 1 of 1</span></div></div></body></html>"""

DOCS = {
 'v_kim_egd': dict(
  org='Hanbit Network Olympic GI & Endoscopy', addr='3150 W Olympic Blvd, Suite 210, Los Angeles, CA 90006', phone='Tel (213) 555-0186  Fax (213) 555-0187',
  title='PROCEDURE AND PATHOLOGY REPORT: EGD WITH BIOPSY',
  pt=[[('Patient', 'KIM, SOONJA'), ('DOB', '04/12/1958'), ('MRN', '00482913')], [('Procedure date', '12/15/2026'), ('Reported', '12/18/2026'), ('Accession', 'SP26-18842')], [('Referring', 'Clara Song, MD'), ('Endoscopist', 'Rachel Han, MD'), ('Sedation', 'Propofol (MAC)')]],
  body="""<h2>INDICATION</h2><p>Gastric intestinal metaplasia on outside EGD (Korea, 09/2025) without biopsies. First-degree relative with gastric cancer. H. pylori stool antigen positive 12/03/2026; on bismuth quadruple therapy.</p>
<h2>FINDINGS</h2><ul><li>Esophagus: normal. Z-line regular at 38 cm.</li><li>Stomach: patchy pale flat mucosa with an intestinal metaplasia pattern on NBI in the antrum and lesser curvature of the body. No mass, ulcer or depressed lesion.</li><li>Duodenum: normal to the second portion.</li></ul>
<p>Biopsies taken per the updated Sydney System, 5 sites (antrum x2, incisura x1, body x2), separate jars.</p>
<h2>SURGICAL PATHOLOGY</h2><ul><li>A. Antrum: chronic active gastritis with intestinal metaplasia, incomplete type. H. pylori organisms present on immunostain. No dysplasia.</li><li>B. Incisura: intestinal metaplasia, incomplete type. No dysplasia.</li><li>C. Body: mild chronic gastritis with focal intestinal metaplasia. H. pylori present. No dysplasia.</li></ul>
<div class=dx>OLGIM stage II. OLGA stage II. Negative for dysplasia.</div>
<h2>COMMENT AND PLAN</h2><p>Incomplete-type intestinal metaplasia with a family history of gastric cancer: surveillance EGD in 3 years is suggested (ACG 2025). Complete H. pylori treatment and confirm eradication 4 or more weeks after the last dose.</p>
<p class=sig>Electronically signed: Rachel Han, MD (Gastroenterology); Helen Moore, MD (Pathology)</p>""",
  foot='Hanbit Network Olympic GI & Endoscopy  |  SP26-18842',
  read=dict(center='Hanbit Network Olympic GI & Endoscopy', exam_type='EGD with biopsy, surgical pathology', exam_date='2026-12-15', result_date='2026-12-18', origin='us', marks_abnormal=False,
    summary='Incomplete-type intestinal metaplasia with a family history of gastric cancer: surveillance EGD in 3 years is suggested (ACG 2025). Complete H. pylori treatment and confirm eradication 4 or more weeks after the last dose.',
    items=[dict(key='egd', label='EGD with biopsy', value='Esophagus normal. Stomach: intestinal metaplasia pattern in the antrum and body, no mass or ulcer. Biopsies (updated Sydney, 5 sites): antrum chronic active gastritis with incomplete intestinal metaplasia, H. pylori present; incisura incomplete intestinal metaplasia; body focal intestinal metaplasia, H. pylori present. No dysplasia. OLGIM stage II, OLGA stage II.',
      value_ko='식도 정상. 위: 전정부와 체부 장상피화생 소견, 종괴나 궤양 없음. 조직검사 시행 (시드니 프로토콜 5곳): 전정부 만성 활동성 위염과 불완전형 장상피화생, 헬리코박터 양성. 위각부 불완전형 장상피화생. 체부 국소 장상피화생, 헬리코박터 양성. 이형성 없음. OLGIM 2기, OLGA 2기.',
      unit='', ref='', flag='', date='', past=[], page=1, img=1, y=0.55, source='detail', confidence=0.96)], unreadable=[])),
 'v_yoon_endo': dict(
  org='Hanbit Network Olympic GI & Endoscopy', addr='3150 W Olympic Blvd, Suite 210, Los Angeles, CA 90006', phone='Tel (213) 555-0186  Fax (213) 555-0187',
  title='PROCEDURE AND PATHOLOGY REPORT: EGD AND COLONOSCOPY',
  pt=[[('Patient', 'YOON, BOKHEE'), ('DOB', '10/07/1960'), ('MRN', '00491177')], [('Procedure date', '12/10/2026'), ('Reported', '12/14/2026'), ('Accession', 'SP26-18511')], [('Referring', 'Clara Song, MD'), ('Endoscopist', 'Rachel Han, MD'), ('Sedation', 'Propofol (MAC)')]],
  body="""<h2>INDICATION</h2><p>Iron deficiency anemia (Hb 10.4 g/dL, ferritin 7 ng/mL, MCV 76 fL), age 66. Bidirectional endoscopy.</p>
<h2>EGD FINDINGS</h2><ul><li>Esophagus normal. Stomach: erythematous antral mucosa, no ulcer. Duodenum normal.</li><li>Biopsies: antrum and body (Sydney), second portion of duodenum x4.</li></ul>
<h2>COLONOSCOPY FINDINGS</h2><ul><li>Cecum reached, ileocecal valve and appendiceal orifice photographed. Boston bowel prep score 8. Withdrawal time 11 minutes.</li><li>7 mm sessile polyp, transverse colon, cold snare. 4 mm sessile polyp, sigmoid colon, cold snare.</li><li>No blood, angioectasia or mass.</li></ul>
<h2>SURGICAL PATHOLOGY</h2><ul><li>A. Gastric antrum and body: chronic active gastritis, H. pylori present. No intestinal metaplasia. No dysplasia.</li><li>B. Duodenum: normal villous architecture (no celiac pattern).</li><li>C. Transverse colon polyp (7 mm): tubular adenoma, low grade.</li><li>D. Sigmoid colon polyp (4 mm): tubular adenoma, low grade.</li></ul>
<div class=dx>H. pylori gastritis. Two small tubular adenomas, completely removed. No source of bleeding.</div>
<h2>PLAN</h2><p>Treat H. pylori (bismuth quadruple therapy, 14 days) and confirm eradication. Continue oral iron and recheck CBC and ferritin. Surveillance colonoscopy in 7 to 10 years (USMSTF 2020). If anemia does not correct, small-bowel evaluation.</p>
<p class=sig>Electronically signed: Rachel Han, MD (Gastroenterology); Helen Moore, MD (Pathology)</p>""",
  foot='Hanbit Network Olympic GI & Endoscopy  |  SP26-18511',
  read=dict(center='Hanbit Network Olympic GI & Endoscopy', exam_type='EGD and colonoscopy, surgical pathology', exam_date='2026-12-10', result_date='2026-12-14', origin='us', marks_abnormal=False,
    summary='Treat H. pylori (bismuth quadruple therapy, 14 days) and confirm eradication. Continue oral iron and recheck CBC and ferritin. Surveillance colonoscopy in 7 to 10 years (USMSTF 2020).',
    items=[dict(key='egd', label='EGD', value='Erythematous antral mucosa, no ulcer. Biopsies: chronic active gastritis, H. pylori present, no intestinal metaplasia, no dysplasia. Duodenal biopsies normal (no celiac pattern).',
      value_ko='전정부 만성 위염, 궤양 없음. 조직검사 시행: 전정부와 체부 만성 활동성 위염, 헬리코박터 양성, 장상피화생 없음, 이형성 없음. 십이지장 조직검사 정상 (셀리악병 아님).', unit='', ref='', flag='', date='', past=[], page=1, img=1, y=0.35, source='detail', confidence=0.95),
      dict(key='colo', label='Colonoscopy', value='Cecum reached, prep good. Transverse colon 7 mm and sigmoid 4 mm polyps removed with cold snare: both tubular adenoma, low grade. No blood, angioectasia or mass.',
      value_ko='맹장까지 삽입, 장 정결 양호. 횡행결장 관상선종 7 mm, S상결장 관상선종 4 mm, 2개 모두 냉올가미로 절제. 출혈 병변 없음. 고도 이형성 없음.', unit='', ref='', flag='', date='', past=[], page=1, img=1, y=0.6, source='detail', confidence=0.95)], unreadable=[])),
 'v_namgoong_mri': dict(
  org='Gwinnett Hanbit Imaging Center', addr='3505 Duluth Park Ln, Duluth, GA 30096', phone='Tel (770) 555-0142  Fax (770) 555-0143',
  title='MRI ABDOMEN WITH AND WITHOUT CONTRAST (LIVER PROTOCOL)',
  pt=[[('Patient', 'NAMGOONG, CHEOL'), ('DOB', '09/21/1968'), ('MRN', '00517730')], [('Exam date', '12/07/2026'), ('Reported', '12/08/2026'), ('Accession', 'MR26-07719')], [('Ordering', 'Grace Park, MD'), ('Radiologist', 'Hannah Yoon, MD'), ('Contrast', 'Gadoxetate 10 mL')]],
  body="""<h2>CLINICAL HISTORY</h2><p>Chronic hepatitis B. 1.8 cm liver nodule on outside ultrasound (Korea). AFP 11.2 ng/mL on outside report, 4.1 ng/mL on 12/03/2026.</p>
<h2>FINDINGS</h2><ul><li>Liver: normal size and contour, no cirrhotic morphology. Segment 6 lesion, 1.8 cm, T2 hyperintense, with peripheral nodular discontinuous enhancement and progressive centripetal fill-in on delayed phases: typical hemangioma.</li><li>No other focal liver lesion. No arterial-phase hyperenhancing observation. No washout.</li><li>Portal and hepatic veins patent. Spleen 10.5 cm. No ascites.</li></ul>
<div class=dx>IMPRESSION: 1.8 cm hemangioma, segment 6 (LI-RADS LR-1, definitely benign). No cirrhosis. No findings suspicious for hepatocellular carcinoma.</div>
<h2>RECOMMENDATION</h2><p>No dedicated follow-up for the hemangioma. Continue routine HCC surveillance for chronic hepatitis B (ultrasound with AFP every 6 months).</p>
<p class=sig>Electronically signed: Hannah Yoon, MD (Abdominal Radiology)</p>""",
  foot='Gwinnett Hanbit Imaging Center  |  MR26-07719',
  read=dict(center='Gwinnett Hanbit Imaging Center', exam_type='MRI abdomen with and without contrast', exam_date='2026-12-07', result_date='2026-12-08', origin='us', marks_abnormal=False,
    summary='1.8 cm hemangioma, segment 6 (LI-RADS LR-1, definitely benign). No cirrhosis. No findings suspicious for hepatocellular carcinoma. Continue routine HCC surveillance.',
    items=[dict(key='liver_mri', label='MRI abdomen (liver protocol)', value='Segment 6 lesion 1.8 cm with peripheral nodular discontinuous enhancement and progressive fill-in: hemangioma (LI-RADS LR-1). No other focal lesion. No cirrhosis. Spleen 10.5 cm.',
      value_ko='간 우엽 6분절에 1.8 cm 혈관종 (주변부 결절성 조영증강 후 점진적 채움, LI-RADS LR-1). 그 밖의 간 결절 없음. 간경변 소견 없음. 비장 크기 정상.', unit='', ref='', flag='', date='', past=[], page=1, img=1, y=0.5, source='detail', confidence=0.96)], unreadable=[])),
 'v_ha_path': dict(
  org='Back Bay Hanbit Breast Imaging', addr='220 Boylston St, Boston, MA 02116', phone='Tel (617) 555-0119  Fax (617) 555-0120',
  title='BREAST BIOPSY: PATHOLOGY AND RADIOLOGY CORRELATION',
  pt=[[('Patient', 'HA, YUNSEO'), ('DOB', '02/18/1985'), ('MRN', '00533408')], [('Biopsy date', '11/09/2026'), ('Reported', '11/12/2026'), ('Accession', 'BP26-03366')], [('Ordering', 'Emily Carter, MD'), ('Radiologist', 'Emily Carter, MD'), ('Device', '14G core, US-guided x4')]],
  body="""<h2>CLINICAL HISTORY</h2><p>Left breast mass, 2 o'clock, 4 cm from the nipple, 1.1 cm, oval, circumscribed, BI-RADS 4A on ultrasound (06/2026).</p>
<h2>PROCEDURE</h2><p>Ultrasound-guided core needle biopsy, 14 gauge, 4 cores. Clip placed; post-procedure mammogram confirms clip at the biopsy site.</p>
<h2>SURGICAL PATHOLOGY</h2><div class=dx>Left breast, 2:00, 4 cm FN, core biopsy: FIBROADENOMA. Negative for atypia and malignancy.</div>
<h2>RADIOLOGY-PATHOLOGY CORRELATION</h2><p>Concordant, benign. Recommendation: follow-up left breast ultrasound in 6 months, then return to routine screening if stable.</p>
<p class=sig>Electronically signed: Emily Carter, MD (Breast Imaging); Helen Moore, MD (Pathology)</p>""",
  foot='Back Bay Hanbit Breast Imaging  |  BP26-03366',
  read=dict(center='Back Bay Hanbit Breast Imaging', exam_type='Breast core biopsy, pathology', exam_date='2026-11-09', result_date='2026-11-12', origin='us', marks_abnormal=False,
    summary='Fibroadenoma, negative for atypia and malignancy. Concordant, benign. Follow-up left breast ultrasound in 6 months.',
    items=[dict(key='breast_bx', label='Breast core biopsy, left 2:00', value='Fibroadenoma. Negative for atypia and malignancy. Radiology-pathology correlation: concordant, benign.',
      value_ko='좌측 유방 2시 방향, 유두에서 4 cm, 1.1 cm 결절: 섬유선종, 양성. 비정형 없음, 악성 없음. 영상 소견(BI-RADS 4A)과 일치.', unit='', ref='', flag='', date='', past=[], page=1, img=1, y=0.55, source='detail', confidence=0.97)], unreadable=[]))
}

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 860, 'height': 1100}, device_scale_factor=1.6)
        for k, d in DOCS.items():
            await pg.set_content(page(d['org'], d['addr'], d['phone'], d['title'], d['pt'], d['body'], d['foot']))
            el = await pg.query_selector('.pg')
            await el.screenshot(path=f'sample/{k}.jpg', type='jpeg', quality=84)
            json.dump(d['read'], open(f'sample/{k}.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
            print('wrote', k)
        await b.close()
asyncio.run(main())
