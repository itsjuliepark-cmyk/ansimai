import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=__import__('os').environ.get('CHROME') or None, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1240,'height':1750})
        await pg.goto((__import__('pathlib').Path(__file__).resolve().parent/'us.html').as_uri()); await pg.wait_for_timeout(400)
        e = await pg.query_selector('.pg'); await e.screenshot(path='us1.png')
        await b.close()
asyncio.run(main())
