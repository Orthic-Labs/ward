import asyncio, json
from playwright.async_api import async_playwright
ACC = "a"*32; BASE = "http://127.0.0.1:8792"
calls = []
async def relay(route, request):
    path = request.url.split("/api/cf-setup",1)[1].split("?")[0]
    calls.append(f"{request.method} {path}")
    def ok(result): return route.fulfill(status=200, content_type="application/json", body=json.dumps({"success": True, "result": result}))
    if path == "/user/tokens/verify": return await ok({"status": "active"})
    if path == "/accounts": return await ok([{"id": ACC, "name": "Test account"}])
    if path.endswith("/workers/subdomain"): return await ok({"subdomain": "example"})
    return await route.fulfill(status=500, content_type="application/json", body=json.dumps({"success": False, "errors": [{"code": 1, "message": "forced failure for test"}]}))
async def state(pg, label):
    info = await pg.evaluate("""() => { const q = (t) => !!document.querySelector(`[data-testid="${t}"]`); return {
      h1: document.querySelector('h1')?.textContent ?? null, kit: q('emergency-kit'), secretKey: document.querySelector('[data-testid="secret-key"]')?.textContent?.slice(0,6) ?? null,
      failed: q('setup-provision-failed'), unlockExisting: q('setup-unlock-existing'), startOver: q('start-over') || q('start-over-offer'), passwordForm: q('unlock-view'),
      err: (document.querySelector('[data-testid="unlock-error"],[data-testid="setup-unlock-error"],[data-testid="provision-error"]')?.textContent ?? null) }; }""")
    print(label, json.dumps(info)); return info
async def connect_and_password(pg):
    await pg.goto(BASE + "/setup/")
    await pg.wait_for_selector('[data-testid="cloudflare-connect"]', timeout=30000)
    await pg.click('[data-testid="cloudflare-token-toggle"]')
    await pg.fill('[data-testid="cloudflare-token"]', "test-token-not-real-0123456789")
    await pg.click('[data-testid="cloudflare-token-form"] button[type="submit"]')
    await pg.wait_for_selector('[data-testid="unlock-view"]', timeout=30000)
    await pg.fill('[data-testid="unlock-password"]', "correct horse battery staple")
    await pg.fill('[data-testid="unlock-confirm"]', "correct horse battery staple")
    await pg.click('[data-testid="unlock-submit"]')
    await pg.wait_for_selector('[data-testid="emergency-kit"], [data-testid="setup-provision-failed"], [data-testid="unlock-error"]', timeout=90000)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # S1: kit must appear before provisioning; then failure; then continue
        ctx = await b.new_context(); pg = await ctx.new_page(); await ctx.route("**/api/cf-setup/**", relay)
        await connect_and_password(pg)
        n_before = len(calls)
        s = await state(pg, "S1a after password    ")
        print("   relay calls made before kit acknowledged:", calls[3:] if len(calls) > 3 else "none beyond connect")
        sk = await pg.evaluate("() => document.querySelector('[data-testid=\"secret-key\"]')?.textContent ?? ''")
        await pg.click('[data-testid="kit-done"]')
        await pg.wait_for_selector('[data-testid="setup-provision-failed"], [data-testid="setup-sync-done"]', timeout=60000)
        await state(pg, "S1b after 'saved'     ")
        await pg.click('[data-testid="provision-continue-without-sync"]'); await pg.wait_for_timeout(4000)
        info = await pg.evaluate("() => ({path: location.pathname, h1: document.querySelector('h1')?.textContent ?? null, ids: [...document.querySelectorAll('[data-testid]')].slice(0,6).map(e=>e.dataset.testid)})")
        print("S1c continue w/o sync ", json.dumps(info))
        await ctx.close()
        # S2: reload while the kit is on screen, before clicking saved
        ctx = await b.new_context(); pg = await ctx.new_page(); await ctx.route("**/api/cf-setup/**", relay)
        await connect_and_password(pg)
        await pg.goto(BASE + "/setup/"); await pg.wait_for_timeout(6000)
        await state(pg, "S2a reload at kit     ")
        await pg.screenshot(path="/tmp/s5-2a.png")
        so = await pg.query_selector('[data-testid="start-over"], [data-testid="start-over-offer"]')
        if so:
            await so.click(); await pg.wait_for_timeout(1500)
            c = await pg.query_selector('[data-testid="start-over-confirm"]')
            if c: await c.click()
            await pg.wait_for_timeout(6000)
            await state(pg, "S2b after start over  ")
            dbs = await pg.evaluate("async () => (await indexedDB.databases()).map(d => d.name)")
            print("   databases left:", dbs)
        await ctx.close()
        # S3: reload on the failure screen (user has seen and saved the key) -> can they get back in with it?
        ctx = await b.new_context(); pg = await ctx.new_page(); await ctx.route("**/api/cf-setup/**", relay)
        await connect_and_password(pg)
        sk = await pg.evaluate("() => document.querySelector('[data-testid=\"secret-key\"]')?.textContent ?? ''")
        await pg.click('[data-testid="kit-done"]')
        await pg.wait_for_selector('[data-testid="setup-provision-failed"]', timeout=60000)
        await pg.goto(BASE + "/"); await pg.wait_for_timeout(6000)
        await state(pg, "S3a reopened / after failure")
        txt = await pg.evaluate("() => document.body.innerText.slice(0, 260)")
        print("   text:", json.dumps(txt))
        pwd = await pg.query_selector('[data-testid="unlock-password"]')
        skf = await pg.query_selector('[data-testid="unlock-secret-key"], input[autocomplete="off"]')
        if pwd:
            await pwd.fill("correct horse battery staple")
            inputs = await pg.query_selector_all('input')
            if len(inputs) >= 2: await inputs[1].fill(sk)
            await pg.click('[data-testid="unlock-submit"]'); await pg.wait_for_timeout(8000)
            info = await pg.evaluate("() => ({h1: document.querySelector('h1')?.textContent ?? null, err: document.querySelector('[data-testid=\"unlock-error\"]')?.textContent ?? null, ids: [...document.querySelectorAll('[data-testid]')].slice(0,6).map(e=>e.dataset.testid)})")
            print("S3b unlock with saved key", json.dumps(info))
        await ctx.close(); await b.close()
asyncio.run(main())
