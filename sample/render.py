import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=__import__('os').environ.get('CHROME') or None, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1240,'height':1754})
        await pg.goto((__import__('pathlib').Path(__file__).resolve().parent/'report.html').as_uri()); await pg.wait_for_timeout(400)
        els = await pg.query_selector_all('.pg')
        for i,e in enumerate(els): await e.screenshot(path=f'page{i+1}.png')
        await pg.pdf(path='report.pdf', width='1240px', height='1754px', print_background=True)
        await b.close()
asyncio.run(main())
