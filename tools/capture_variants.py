"""Phone-photo versions of scanned eval cases, so one labelled scan is measured as a scan, a careful photo and a
hard photo (tilt, perspective, shadow, glare, blur, low resolution, heavy compression).

For every case folder whose case.json says capture "scan" or "pdf", writes two sibling folders:
  <id>_photo       desk photo: slight tilt and perspective, uneven light, mild blur (same look as evals/render.py)
  <id>_photo_hard  hand-held photo: stronger tilt and perspective, a shadow and a glare spot, low resolution
gold.json is copied unchanged (the answer does not change with the camera); output.json is not copied.
Real member cases stay inside the BAA environment: run this there, never on a laptop.

  python -I tools/capture_variants.py <set dir>
Needs Pillow."""
import json, os, random, shutil, sys
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

DESK = (92, 84, 74)

def photo(im, rnd, hard):
    im = im.convert('RGB')
    w, h = im.size
    m = 120 if hard else 80
    bg = Image.new('RGB', (w + 2 * m, h + 2 * m + 40), DESK)
    bg.paste(im, (m, m + 20))
    tilt = rnd.uniform(-5.0, 5.0) if hard else rnd.uniform(-2.2, 2.2)
    bg = bg.rotate(tilt, resample=Image.BICUBIC, expand=False, fillcolor=DESK)
    W, H = bg.size
    dx = rnd.randint(50, 90) if hard else rnd.randint(20, 45)
    dy = rnd.randint(10, 40) if hard else 0
    bg = bg.transform((W, H), Image.QUAD, (dx, dy, 0, H, W, H - dy, W - dx, 0), resample=Image.BICUBIC)
    # light falls off across the page
    shade = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(shade)
    for i in range(0, W, 8): dr.line([(i, 0), (i, H)], fill=int((110 if hard else 70) * (i / W) ** 1.6))
    if hard:
        # a hand or phone shadow and a glare spot from a ceiling light
        sx, sy = rnd.randint(0, W // 2), rnd.randint(H // 3, H)
        dr.ellipse([sx - W // 3, sy - H // 5, sx + W // 3, sy + H // 5], fill=120)
    bg = Image.composite(Image.new('RGB', (W, H), (40, 36, 30)), bg, shade.filter(ImageFilter.GaussianBlur(40)))
    if hard:
        glare = Image.new('L', (W, H), 0); g = ImageDraw.Draw(glare)
        gx, gy = rnd.randint(W // 4, 3 * W // 4), rnd.randint(H // 5, 3 * H // 5)
        g.ellipse([gx - W // 8, gy - H // 14, gx + W // 8, gy + H // 14], fill=150)
        bg = Image.composite(Image.new('RGB', (W, H), (250, 250, 245)), bg, glare.filter(ImageFilter.GaussianBlur(30)))
    bg = ImageEnhance.Color(bg).enhance(0.8 if hard else 0.85)
    bg = ImageEnhance.Brightness(bg).enhance(0.93 if hard else 0.97)
    r, gch, b = bg.split()
    bg = Image.merge('RGB', (r.point(lambda v: min(255, v + 8)), gch, b.point(lambda v: max(0, v - 14))))
    bg = bg.filter(ImageFilter.GaussianBlur(1.4 if hard else 0.9))
    scale = 0.6 if hard else 0.82
    return bg.resize((int(W * scale), int(H * scale)), Image.LANCZOS), (55 if hard else 68)

def main(root):
    made = 0
    for cid in sorted(os.listdir(root)):
        src = os.path.join(root, cid)
        cf = os.path.join(src, 'case.json')
        if not os.path.isfile(cf):
            continue
        case = json.load(open(cf, encoding='utf8'))
        if case.get('capture') not in ('scan', 'pdf'):
            continue
        for kind, hard in (('photo', False), ('photo_hard', True)):
            dst = os.path.join(root, f'{cid}_{kind}')
            os.makedirs(dst, exist_ok=True)
            rnd = random.Random(f'{cid}:{kind}')
            pages = []
            for i, name in enumerate(case['pages']):
                im, q = photo(Image.open(os.path.join(src, name)), rnd, hard)
                out = f'p{i + 1}.jpg'
                im.save(os.path.join(dst, out), quality=q)
                pages.append(out)
            c2 = dict(case, id=f"{case['id']}_{kind}", capture=kind, pages=pages, source=case['id'])
            json.dump(c2, open(os.path.join(dst, 'case.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
            shutil.copyfile(os.path.join(src, 'gold.json'), os.path.join(dst, 'gold.json'))
            made += 1
    print(f'wrote {made} photo variants under {root}')

if __name__ == '__main__':
    if len(sys.argv) != 2:
        print(__doc__); sys.exit(1)
    main(sys.argv[1])
