"""The trip to Cloudflare and back. Run serve-with-isolation-headers.py first.

There is no pop-up any more: the same tab leaves for consent and comes back to /start. Checks that no window opens, the
code reaches the account service once, it leaves the address bar, and sign-up goes on to the first sync. The file keeps
its old name because qa-e2e/regressions/version-2.json (R13) names it.

The fakes and helpers are browser-check-setup.py's. Exit status 1 means a check failed.
"""
import asyncio, importlib.util, json, pathlib, sys
from playwright.async_api import async_playwright

spec = importlib.util.spec_from_file_location("setup_check", pathlib.Path(__file__).with_name("browser-check-setup.py"))
ward = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ward)


async def main():
    async with async_playwright() as playwright:
        browser = await ward.launch(playwright)
        calls = []
        context = await browser.new_context()
        await ward.fakes(context, calls, 200)
        page = await context.new_page()
        await ward.to_sheet(page)
        await ward.to_consent(page)
        ward.check("the tab itself left for consent, no window opened", len(context.pages) == 1, len(context.pages))
        await page.click("#allow")
        ward.check("sign-up goes on to the first sync",
                   await ward.shown(page, "setup-sync-done", "setup-provision-failed", "signup-error") == "setup-sync-done")
        sent = [json.loads(body) for path, body in calls if path == "/cf/provision"]
        ward.check("the code reached the account service once",
                   len(sent) == 1 and sent[0].get("oauth_code") == "made-up-code", len(sent))
        ward.check("the code left the address bar", "code=" not in page.url, page.url)
        ward.check("the vault is opened again before it syncs", await page.query_selector(ward.test_id("unlock-view")) is not None)
        await browser.close()
    return 1 if ward.failures else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
