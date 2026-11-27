import os
import asyncio, sys
from playwright.async_api import async_playwright
U='http://localhost:8765/index.html'
async def clk(pg, sel, wait=250):
    el = await pg.query_selector(sel)
    if not el: return False
    try: await el.click(timeout=3000)
    except Exception as e: print('click fail', sel); return False
    await pg.wait_for_timeout(wait); return True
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
        pg = await b.new_page(viewport={'width':1440,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(U); await pg.wait_for_timeout(900)
        await pg.click('[data-act=persona][data-v=kim]'); await pg.wait_for_timeout(300)
        await to_plan(pg)
        await clk(pg,'[data-act=book]'); await pg.screenshot(path='shots/s_book.png')
        await clk(pg,'[data-act=bkpref]'); await clk(pg,'[data-act=cstart]', 9500); await clk(pg,'[data-act=ctohome]')
        for i in range(3):
            await clk(pg,'[data-act=cnext]:not([data-v])'); await clk(pg,'.lk-card[data-act=cevopen]')
            if await pg.evaluate("window.__ansim.S.screen==='cres'"):
                await clk(pg,'[data-act=cchg]'); await clk(pg,'[data-act=ctohome]')
        await pg.screenshot(path='shots/s_run_gi.png')
        await clk(pg,'[data-act=ccall]', 500); await pg.screenshot(path='shots/s_call.png')
        await clk(pg,'.ss-x', 300); await clk(pg,'[data-act=ctohome]')
        await pg.screenshot(path='shots/s_home.png')
        await pg.evaluate("window.location.hash='console'"); await pg.wait_for_timeout(2500)
        await clk(pg,'[data-act=csec][data-v=loop]', 600); await pg.screenshot(path='shots/s_console.png', full_page=True)
        await pg.evaluate("window.location.hash='member'"); await pg.wait_for_timeout(600)
        await clk(pg,'[data-act=toplan]'); await pg.screenshot(path='shots/s_plan.png')
        await clk(pg,'[data-act=lang][data-v=en]', 500); await pg.screenshot(path='shots/s_plan_en.png')
        await clk(pg,'[data-act=ctohome]'); await pg.screenshot(path='shots/s_home_en.png')
        print(errs or 'no errors')
        await b.close()
asyncio.run(main())
