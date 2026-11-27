import os
import asyncio, sys, json
from playwright.async_api import async_playwright
U='http://localhost:8765/index.html'
who = sys.argv[1] if len(sys.argv)>1 else 'kim'
maxsteps = int(sys.argv[2]) if len(sys.argv)>2 else 40
shots = sys.argv[3] if len(sys.argv)>3 else ''
async def clk(pg, sel, wait=250):
    el = await pg.query_selector(sel)
    if not el: return False
    await el.click(); await pg.wait_for_timeout(wait); return True
async def to_plan(pg):
    for i in range(60):
        scr = await pg.evaluate('window.__ansim.S.screen')
        if scr == 'plan': return True
        if scr == 'cout': await clk(pg, '[data-act=coopen]'); continue
        if scr == 'welcome': await clk(pg, '[data-act=start]'); continue
        if scr == 'upload': await clk(pg, '[data-act=rdsample]', 2600); continue
        if scr == 'review': await clk(pg, '[data-act=revok]'); continue
        if await clk(pg, '[data-act=pdemo]', 200):
            await clk(pg, '[data-act=psubmit]', 380); continue
        if await clk(pg, '[data-act=scrdemo]', 200):
            if not await clk(pg, '[data-act=scrgo]', 380): await clk(pg, '[data-act=sincego]', 380)
            continue
        for s in ['[data-act=example]','[data-act=sincego]','[data-act=scrgo]','[data-act=psubmit]','[data-act=submit]']:
            if await clk(pg, s, 380): break
        else:
            print('stuck at', scr); return False
    return False
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1440,'height':900})
        errs=[]
        pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
        pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type in ('error','warning') else None)
        await pg.goto(U); await pg.wait_for_timeout(900)
        await pg.click(f'[data-act=persona][data-v={who}]'); await pg.wait_for_timeout(400)
        ok = await to_plan(pg)
        print('plan', ok)
        await clk(pg, '[data-act=book]')
        if shots: await pg.screenshot(path=f'shots/c_{who}_book.png')
        await clk(pg, '[data-act=bkpref]')
        if shots: await pg.screenshot(path=f'shots/c_{who}_pref.png')
        await clk(pg, '[data-act=cstart]', 9500)
        if shots: await pg.screenshot(path=f'shots/c_{who}_run.png')
        await clk(pg, '[data-act=ctohome]')
        if shots: await pg.screenshot(path=f'shots/c_{who}_home0.png')
        log=[]
        for i in range(maxsteps):
            if not await clk(pg, '[data-act=cnext]:not([data-v])', 350): print('no more events'); break
            st = await pg.evaluate('(()=>{const C=window.__ansim.S.care;const e=C.ev;return {d:C.today,k:e.kind,id:e.id||e.vid||(e.a&&e.a.stop)}})()')
            log.append(st)
            if shots: await pg.screenshot(path=f'shots/c_{who}_{i:02d}_lock.png')
            if st['k']=='due': await clk(pg, '[data-act=cevopen][data-v=book]', 5200)
            else: await clk(pg, '.lk-card[data-act=cevopen]', 400)
            scr = await pg.evaluate('window.__ansim.S.screen')
            if scr == 'cres':
                for w in range(30):
                    if await pg.query_selector('[data-act=cchg]'): break
                    await pg.wait_for_timeout(500)
                if shots: await pg.screenshot(path=f'shots/c_{who}_{i:02d}_res.png')
                await clk(pg, '[data-act=cchg]', 300)
                if shots: await pg.screenshot(path=f'shots/c_{who}_{i:02d}_chg.png')
            elif scr in ('bkrun',):
                if shots: await pg.screenshot(path=f'shots/c_{who}_{i:02d}_run.png')
                if await clk(pg, '[data-act=ccall]', 300): await clk(pg, '.ss-x', 200)
            await clk(pg, '[data-act=ctohome]', 300)
            if not await pg.evaluate("window.__ansim.S.screen==='care'"):
                await pg.evaluate("(()=>{window.__ansim.S.screen='care';window.__ansim.renderPhone()})()")
        if shots: await pg.screenshot(path=f'shots/c_{who}_homeN.png')
        r = await pg.evaluate("(()=>{const A=window.Ansim;const S=window.__ansim.S;return {today:S.care.today, appts:S.care.appts.map(a=>[a.stop,a.date,a.time,a.ch,a.items.join('+')]), read:Object.keys(S.care.read)}})()")
        print(json.dumps(log, ensure_ascii=False))
        print(json.dumps(r, ensure_ascii=False))
        miss = await pg.evaluate('Array.from(window.__miss||[])')
        import json as _j; _j.dump(miss, open(f'/tmp/miss_{who}.json','w'), ensure_ascii=False, indent=0)
        print('miss', len(miss))
        print('\n'.join(errs[:20]) or 'no errors')
        await b.close()
asyncio.run(main())
