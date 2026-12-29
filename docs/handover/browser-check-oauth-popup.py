import asyncio, json
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright
BASE = "http://127.0.0.1:8795"; ACC = "a"*32
async def snap(pg, label):
    info = await pg.evaluate("""() => ({ path: location.pathname, h1: document.querySelector('h1')?.textContent ?? null,
      notices: [...document.querySelectorAll('.rp-notice')].map(e => e.textContent.slice(0,110)).slice(0,3),
      ids: [...document.querySelectorAll('[data-testid]')].slice(0,7).map(e => e.dataset.testid) })""")
    print(label, json.dumps(info))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context()
        async def fake_cf(route, request):
            u = request.url
            if "/oauth2/token" in u:
                return await route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": BASE},
                    body=json.dumps({"access_token": "t"*40, "token_type": "bearer", "expires_in": 3600, "scope": "account-settings.read"}))
            if "/oauth2/revoke" in u:
                return await route.fulfill(status=200, headers={"access-control-allow-origin": BASE}, body="")
            await route.fulfill(status=200, content_type="text/html", body="<html><body><h1>Fake Cloudflare consent</h1></body></html>")
        async def relay(route, request):
            path = request.url.split("/api/cf-setup",1)[1].split("?")[0]
            ok = lambda r: route.fulfill(status=200, content_type="application/json", body=json.dumps({"success": True, "result": r}))
            if path == "/user/tokens/verify": return await ok({"status": "active"})
            if path == "/accounts": return await ok([{"id": ACC, "name": "Test account"}])
            if path.endswith("/workers/subdomain"): return await ok({"subdomain": "example"})
            return await route.fulfill(status=500, content_type="application/json", body=json.dumps({"success": False, "errors": [{"code": 1, "message": "forced failure for test"}]}))
        await ctx.route("https://dash.cloudflare.com/**", fake_cf)
        await ctx.route("**/api/cf-setup/**", relay)
        pg = await ctx.new_page()
        await pg.goto(BASE + "/"); await pg.wait_for_selector('[data-testid="enroll-create"]', timeout=30000)
        await pg.click('[data-testid="enroll-create"]')
        await pg.wait_for_selector('[data-testid="unlock-password"]', timeout=30000)
        await pg.fill('[data-testid="unlock-password"]', "correct horse battery staple")
        await pg.fill('[data-testid="unlock-confirm"]', "correct horse battery staple")
        await pg.click('[data-testid="unlock-submit"]')
        await pg.wait_for_selector('[data-testid="emergency-kit"]', timeout=90000)
        await pg.click('[data-testid="kit-done"]'); await pg.wait_for_selector('[data-testid="cloudflare-start"]', timeout=20000)
        async with ctx.expect_page(timeout=15000) as pop_info:
            await pg.click('[data-testid="cloudflare-start"]')
        pop = await pop_info.value
        await pop.wait_for_url("https://dash.cloudflare.com/**", timeout=20000)
        q = parse_qs(urlparse(pop.url).query)
        print("redirect_uri:", q.get("redirect_uri"), "scope:", q.get("scope"))
        await pg.wait_for_timeout(2500)   # give the opener's 600 ms close-poll time to run while popup is cross-origin
        back = f"{q['redirect_uri'][0]}?code=fakecode123&state={q['state'][0]}"
        await pop.goto(back)
        await pop.wait_for_timeout(22000)   # popup RPC timeout is 15 s
        if not pop.is_closed():
            await snap(pop, "POPUP after return  ")
        else:
            print("POPUP closed itself")
        await snap(pg, "OPENER after return ")
        await b.close()
asyncio.run(main())
