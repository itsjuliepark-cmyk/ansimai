"""Render the eval reports: a Korean comprehensive checkup layout (summary page, result tables with past columns,
readings), one older national-checkup layout, and phone-photo versions for some cases. All clinics are fictional."""
import asyncio, json, html, os, random, sys
from playwright.async_api import async_playwright
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw

D = json.load(open('render_data.json', encoding='utf8'))
OUT = 'img'; os.makedirs(OUT, exist_ok=True)
E = html.escape
CENTERS = {'gc': ('가온의료재단 강북검진센터', 'Gaon Medical Foundation Health Checkup Center (가상 기관)'),
           'old': ('국민건강검진 지정기관 한마음의원', 'Hanmaeum Clinic, national checkup site (가상 기관)')}

def fmt(d): y, m, dd = d.split('-'); return f'{y}.{m}.{dd}'

def num(v):
    return f'{v:,.10g}' if isinstance(v, float) else f'{v:,}'

def flag_cell(f, style):
    if style == 'old': return {'H': '높음', 'L': '낮음', 'P': '양성'}.get(f, '')
    return {'H': '▲', 'L': '▼', 'P': '●'}.get(f, '')

def table(rows, cols, style, prior):
    h = ['<table class="res"><tr><th class="lb">검사 항목</th>']
    h.append(f'<th>이번 결과<br><small>{fmt(cols)}</small></th>')
    for p in prior: h.append(f'<th class="pv">이전 결과<br><small>{fmt(p)}</small></th>')
    h.append('<th>단위</th><th>참고치</th><th class="fl">판정</th></tr>')
    for r in rows:
        vals = r['vals'] + [''] * (1 + len(prior) - len(r['vals']))
        cells = []
        for i, v in enumerate(vals[:1 + len(prior)]):
            s = (num(v) if isinstance(v, (int, float)) else E(str(v))) if v != '' else '-'
            cls = 'num' + (' pv' if i else '') + (' hi' if i == 0 and r['flags'][0] in ('H', 'L', 'P') else '')
            cells.append(f'<td class="{cls}">{s}</td>')
        h.append(f'<tr><td class="lb">{E(r["label"])}</td>{"".join(cells)}<td class="u">{E(r["unit"])}</td><td class="r">{E(r["ref"])}</td><td class="fl">{flag_cell(r["flags"][0], style)}</td></tr>')
    h.append('</table>')
    return ''.join(h)

def build(c):
    st = c['style']; cn, ce = CENTERS[st]
    rrn = f"{str(c['birth'])[2:]}{c['bm']:02d}{random.randint(10,28):02d}-{'2' if c['sex']=='F' else '1'}******"
    m = c['meas']; bmi = round(m['weight'] / (m['height'] / 100) ** 2, 1)
    blocks = []
    blocks.append(f'''<div class="blk"><table class="info"><tr><th>성명</th><td>{E(c["name"])}</td><th>주민등록번호</th><td>{rrn}</td></tr>
<tr><th>등록번호</th><td>{random.randint(10000000, 99999999)}</td><th>검진일</th><td>{fmt(c["date"])}</td></tr>
<tr><th>검진종류</th><td>{E(c["kind"])}</td><th>연락처</th><td>010-****-{random.randint(1000, 9999)}</td></tr>
<tr><th>주소</th><td colspan="3">서울특별시 ○○구 ○○로 {random.randint(10, 200)} (가상 주소)</td></tr></table></div>''')
    blocks.append('<div class="blk"><h3>종합 소견</h3><div class="sum">' + ''.join(f'<p>{i+1}. {E(s)}</p>' for i, s in enumerate(c['summary'])) + '<p class="sig">판정의: 김○○ (가정의학과 전문의)</p></div></div>')
    meas = [{'label': '신장', 'unit': 'cm', 'ref': '', 'vals': [m['height']], 'flags': ['']}, {'label': '체중', 'unit': 'kg', 'ref': '', 'vals': [m['weight']], 'flags': ['']},
            {'label': '체질량지수 (BMI)', 'unit': 'kg/m²', 'ref': '18.5~22.9', 'vals': [bmi], 'flags': ['H' if bmi >= 23 else 'L' if bmi < 18.5 else '']},
            {'label': '허리둘레', 'unit': 'cm', 'ref': '남 <90, 여 <85', 'vals': [m['waist']], 'flags': ['']},
            {'label': '혈압 (수축기/이완기)', 'unit': 'mmHg', 'ref': '<120/80', 'vals': [m['bp']], 'flags': ['H' if int(m['bp'].split('/')[0]) >= 140 or int(m['bp'].split('/')[1]) >= 90 else '']}]
    pr = c['prior']
    blocks.append('<div class="blk"><h3>계측 검사</h3>' + table(meas, c['date'], st, []) + '</div>')
    blocks.append('<div class="blk"><h3>혈액 검사</h3>' + table(c['lab'], c['date'], st, pr) + '</div>')
    blocks.append('<div class="blk"><h3>간염 및 감염 검사, 소변 검사</h3>' + table(c['sero'], c['date'], st, pr) + '</div>')
    if c['tm']: blocks.append('<div class="blk"><h3>종양표지자 검사</h3>' + table(c['tm'], c['date'], st, []) + '<p class="note">종양표지자는 암 진단 검사가 아니며 참고용입니다.</p></div>')
    blocks.append('<div class="blk"><h3>영상 및 내시경 검사 판독</h3><table class="read">' + ''.join(f'<tr><th>{E(t["label"])}</th><td>{E(t["text"])}</td></tr>' for t in c['text']) + '</table></div>')
    if c['past']: blocks.append('<div class="blk"><h3>과거 검사 이력 (본원 기록)</h3><table class="read"><tr><th>검사</th><th class="d">검사일</th><th>결과</th></tr>' + ''.join(f'<tr><td>{E(t["label"])}</td><td class="d">{fmt(t["date"])}</td><td>{E(t["text"])}</td></tr>' for t in c['past']) + '</table></div>')
    blocks.append('<div class="blk"><p class="note">' + ('▲ 참고치보다 높음, ▼ 참고치보다 낮음, ● 양성. ' if st != 'old' else '') + '이 결과표는 검진 당시의 결과이며, 진단은 담당 의사의 진료를 통해 확인하시기 바랍니다.</p></div>')
    head = f'<div class="top"><div class="c">{cn}<small>{ce}</small></div><div class="t">{"종합건강검진 결과표" if st != "old" else "건강검진 결과통보서"}</div></div>'
    return f'''<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
*{{box-sizing:border-box;margin:0;padding:0}}
body{{font-family:{"'Noto Serif CJK KR',serif" if st == 'old' else "'Noto Sans CJK KR',sans-serif"};color:#1d1d1d;background:#fff}}
.pg{{width:1240px;height:1750px;padding:64px 76px 90px;position:relative;overflow:hidden;background:#fff}}
.top{{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:4px solid {"#2e6b4f" if st != 'old' else "#333"};padding-bottom:12px;margin-bottom:8px}}
.top .c{{font-size:25px;font-weight:700;color:{"#2e6b4f" if st != 'old' else "#222"}}}.top .c small{{display:block;font-size:14px;font-weight:400;color:#666;margin-top:4px}}
.top .t{{font-size:36px;font-weight:700;letter-spacing:5px}}
.pn{{position:absolute;bottom:36px;left:0;right:0;text-align:center;font-size:15px;color:#777}}
h3{{font-size:21px;margin:22px 0 8px;padding-left:10px;border-left:6px solid {"#2e6b4f" if st != 'old' else "#555"}}}
table{{width:100%;border-collapse:collapse;font-size:17.5px}}
th,td{{border:1px solid #a9b4ad;padding:6px 9px;text-align:left;vertical-align:top}}
th{{background:{"#e9f2ec" if st != 'old' else "#eee"};font-weight:700}}
.info th{{width:14%}}
td.num{{text-align:right;white-space:nowrap}}td.pv{{color:#666}}th.pv{{color:#555;font-weight:500}}td.hi{{font-weight:700;color:#b3261e}}
td.fl,th.fl{{text-align:center;color:#b3261e;font-weight:700;width:6%}}td.u,td.r{{white-space:nowrap;color:#333;font-size:16px}}
th small{{font-weight:400;font-size:14px}}
.sum{{border:1px solid #a9b4ad;padding:12px 16px;font-size:18px;line-height:1.7}}.sum .sig{{text-align:right;color:#444;margin-top:6px}}
.read th{{width:19%}}.read td{{line-height:1.55}}td.d,th.d{{width:13%;white-space:nowrap}}
.note{{font-size:15px;color:#555;margin-top:8px}}
</style></head><body><div id="src" style="display:none">{"".join(blocks)}</div><div id="pages"></div>
<script>
const src=[...document.querySelectorAll('#src .blk')], pages=document.getElementById('pages'), HEAD={json.dumps(head)};
let pg=null, n=0;
function newPage(){{ n++; pg=document.createElement('div'); pg.className='pg'; pg.innerHTML=HEAD+'<div class="pn">'+n+'</div>'; pages.appendChild(pg); }}
newPage();
for(const b of src){{ pg.insertBefore(b, pg.querySelector('.pn')); if(pg.scrollHeight>pg.clientHeight+1){{ const rows=b.querySelectorAll('tr'); pg.removeChild(b); newPage(); pg.insertBefore(b, pg.querySelector('.pn')); }} }}
document.querySelectorAll('.pn').forEach(e=>e.textContent=e.textContent+' / '+n);
</script></body></html>'''

def photo(path, seed):
    rnd = random.Random(seed)
    im = Image.open(path).convert('RGB')
    w, h = im.size
    # paper on a desk: margin, slight rotation, perspective squeeze, uneven light, blur, compression
    bg = Image.new('RGB', (w + 160, h + 200), (92, 84, 74))
    bg.paste(im, (80, 100))
    bg = bg.rotate(rnd.uniform(-2.2, 2.2), resample=Image.BICUBIC, expand=False, fillcolor=(92, 84, 74))
    W, H = bg.size; dx = rnd.randint(20, 45)
    bg = bg.transform((W, H), Image.QUAD, (dx, 0, 0, H, W, H, W - dx, 0), resample=Image.BICUBIC)
    shade = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(shade)
    for i in range(0, W, 8): dr.line([(i, 0), (i, H)], fill=int(70 * (i / W) ** 1.6))
    bg = Image.composite(Image.new('RGB', (W, H), (40, 36, 30)), bg, shade.filter(ImageFilter.GaussianBlur(40)))
    bg = ImageEnhance.Color(bg).enhance(0.85); bg = ImageEnhance.Brightness(bg).enhance(0.97)
    r, g, b = bg.split(); bg = Image.merge('RGB', (r.point(lambda v: min(255, v + 6)), g, b.point(lambda v: max(0, v - 10))))
    bg = bg.filter(ImageFilter.GaussianBlur(0.9)).resize((int(W * 0.82), int(H * 0.82)), Image.LANCZOS)
    bg.save(path, quality=68)

async def main():
    random.seed(7)
    only = set(sys.argv[1:])
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1240, 'height': 1754})
        man = {}
        for c in D:
            if only and c['id'] not in only: continue
            f = f'/tmp/eval_{c["id"]}.html'; open(f, 'w', encoding='utf8').write(build(c))
            await pg.goto('file://' + f); await pg.wait_for_timeout(250)
            els = await pg.query_selector_all('#pages .pg'); names = []
            for i, e in enumerate(els):
                out = f'{OUT}/{c["id"]}_p{i+1}.jpg'
                await e.screenshot(path=out, type='jpeg', quality=88)
                if c['photo']: photo(out, c['id'] + str(i))
                names.append(out)
            man[c['id']] = names
            print(c['id'], len(names), 'pages')
        await b.close()
        old = json.load(open('img/manifest.json')) if os.path.exists('img/manifest.json') and only else {}
        old.update(man); json.dump(old, open('img/manifest.json', 'w'), indent=1)
asyncio.run(main())
