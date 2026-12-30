"""Web sign-up with Cloudflare setup forced to fail. Usage: browser-check-setup.py web/dist

Checks: signed out, the page leads to the account site; signed in there, no account password is asked and none is sent;
the recovery sheet appears before anything reaches Cloudflare; a failed provision shows the failure screen and a retry
goes back to Cloudflare; a reload keeps the person's place; "later" leaves sign-up.

The page runs at its real address with the headers the build ships, answered from the folder. The account service and
Cloudflare are faked here and every other host is blocked. It uses Playwright's own
headless Chromium (playwright install --only-shell chromium). On a Mac it runs without access to the
keychain or to system dialogs: a test browser that asks for a keychain puts a dialog on the owner's screen. Exit status 1 means a check failed.
A review aid, not part of the test suite.
"""
import asyncio, fnmatch, json, mimetypes, os, sys, time
from urllib.parse import parse_qs, urlparse
from playwright.async_api import async_playwright

BASE = "https://ward-app.orthiclabs.com"
ACCOUNT = "https://ward.orthiclabs.com/api/account/v1"
PASSWORD = "correct horse battery staple"
EMAIL = "ward-dev@example.com"
SHEET_SAVED = '[data-testid="signup-sheet"] input[type="checkbox"]'
SHEET_NEXT = '[data-testid="signup-sheet"] section:nth-of-type(2) > .rp-row-plain > button'
failures = []
# What a browser asks for a keychain, and what draws the dialog when there is none.
QUIET = "(version 1)(allow default)(deny mach-lookup " + " ".join(f'(global-name "{name}")' for name in (
    "com.apple.SecurityServer", "com.apple.securityd.xpc", "com.apple.security.agent",
    "com.apple.UNCUserNotification")) + ")"


def check(label, passed, seen=""):
    print("pass" if passed else "FAIL", label, seen)
    if not passed:
        failures.append(label)


def test_id(name):
    return f'[data-testid="{name}"]'


async def shown(page, *names, timeout=90000):
    """The first of these screens to appear, or None with what is on the page instead."""
    try:
        await page.wait_for_selector(", ".join(map(test_id, names)), timeout=timeout)
    except Exception:
        ids = await page.eval_on_selector_all("[data-testid]", "all => all.map(e => e.dataset.testid)")
        print("      on screen instead:", ids)
        return None
    for name in names:
        if await page.query_selector(test_id(name)):
            return name


def header_rules(dist):
    """The build's own `_headers`: (path pattern, headers) in order."""
    rules = []
    with open(os.path.join(dist, "_headers"), encoding="utf-8") as file:
        for line in file:
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            if not line[0].isspace():
                rules.append((line.strip(), {}))
            elif rules and ":" in line:
                name, value = line.strip().split(":", 1)
                rules[-1][1][name.lower()] = value.strip()
    return rules


async def site(context, dist):
    rules = header_rules(dist)

    async def answer(route, request):
        path = urlparse(request.url).path
        file = os.path.join(dist, path.lstrip("/"))
        if not os.path.isfile(file):
            if "." in path.rsplit("/", 1)[-1]:
                return await route.fulfill(status=404)
            file = os.path.join(dist, "index.html")
        kind = {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm"}.get(
            os.path.splitext(file)[1]) or mimetypes.guess_type(file)[0] or "application/octet-stream"
        headers = {"content-type": kind}
        for pattern, sent in rules:
            if fnmatch.fnmatchcase(path, pattern):
                headers.update(sent)
        with open(file, "rb") as body:
            await route.fulfill(status=200, headers=headers, body=body.read())

    await context.route(f"{BASE}/**", answer)


async def launch(playwright):
    # No name resolves, so a request the fakes below miss fails here and never reaches the live service.
    return await playwright.chromium.launch(args=["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])


async def fakes(context, calls, provision_status, signed_in=True):
    await site(context, sys.argv[1])

    """The account service and Cloudflare's consent page. `calls` collects every request made to them."""

    async def account(route, request):
        path = request.url[len(ACCOUNT):]
        calls.append((path, request.post_data or ""))
        soon = int(time.time()) + 600
        status, body = 200, {}
        if path == "/session" and not signed_in:
            status, body = 401, {"error": {"code": "signed_out"}}
        elif path == "/session":
            body = {"email": EMAIL, "account_id": "acct_0000000000000001", "access_ticket": "made-up-ticket", "ticket_expires_at": soon,
                    "level1_session": "made-up-session", "session_expires_at": soon}
        elif path == "/cf/provision" and provision_status == 200:
            body = {"sync_worker_url": "https://ward-check.example.workers.dev"}
        else:
            status, body = 500, {"error": {"code": "service_error"}}
        await route.fulfill(status=status, content_type="application/json", body=json.dumps(body),
                            headers={"access-control-allow-origin": BASE, "access-control-allow-credentials": "true",
                                     "access-control-allow-headers": "content-type"})

    async def consent(route, request):
        query = parse_qs(urlparse(request.url).query)
        calls.append(("consent", request.url))
        back = f"{query['redirect_uri'][0]}?code=made-up-code&state={query['state'][0]}"
        await route.fulfill(status=200, content_type="text/html",
                            body=f'<html><body><h1>Fake Cloudflare consent</h1><a id="allow" href="{back}">Allow</a></body></html>')

    await context.route(f"{ACCOUNT}/**", account)
    await context.route("https://dash.cloudflare.com/**", consent)


async def to_sheet(page):
    await page.goto(BASE + "/")
    await page.click(test_id("enroll-create"), timeout=30000)
    master = f'{test_id("signup-master")} input[type="password"]'
    await page.wait_for_selector(master, timeout=30000)
    for index in (0, 1):
        await page.locator(master).nth(index).fill(PASSWORD)
    await page.click(f'{test_id("signup-master")} button[type="submit"]')
    return await shown(page, "signup-sheet", "signup-error")


async def to_consent(page):
    await page.check(SHEET_SAVED)
    await page.click(SHEET_NEXT)
    await page.click(test_id("connect-cloudflare"), timeout=30000)
    await page.wait_for_url("https://dash.cloudflare.com/**", timeout=30000)


async def unlock(page):
    await page.goto(BASE + "/")
    await page.fill(f'{test_id("unlock-view")} input[type="password"]', PASSWORD, timeout=30000)
    await page.keyboard.press("Enter")


async def signed_out(page, calls):
    for button, screen in (("enroll-create", "signup-account"), ("enroll-have", "sign-in")):
        await page.goto(BASE + "/")
        await page.click(test_id(button), timeout=30000)
        link = page.locator(f'{test_id(screen)} {test_id("account-sign-in")}')
        await link.wait_for(timeout=30000)
        check(f"S0 signed out, {screen} leads to the account site",
              await link.get_attribute("href") == "https://ward.orthiclabs.com/sign-in")
        check(f"S0 {screen} asks for no password", await page.locator(f'{test_id(screen)} input').count() == 0)


async def failed_set_up(page, calls):
    check("S1 recovery sheet appears", await to_sheet(page) == "signup-sheet")
    await page.wait_for_selector(f'{test_id("recovery-code")}:not(:empty)', timeout=30000)
    early = [path for path, _ in calls if path in ("consent", "/cf/provision")]
    check("S1 nothing reached Cloudflare before the sheet was kept", not early, early)
    await to_consent(page)
    await page.click("#allow")
    check("S1 failed provision shows the failure screen",
          await shown(page, "setup-provision-failed", "setup-sync-done") == "setup-provision-failed")
    await page.click(test_id("provision-retry"))
    await page.wait_for_url("https://dash.cloudflare.com/**", timeout=30000)
    check("S1 retry goes back to Cloudflare without a password", True)
    paths = sorted({path for path, _ in calls})
    check("S1 only the session and the set-up reached the service", paths == ["/cf/provision", "/session", "consent"], paths)
    check("S1 the master password was never sent", not any(PASSWORD in body for _, body in calls))


async def back_without_approving(page, calls):
    await to_sheet(page)
    await to_consent(page)
    await unlock(page)
    check("S2 back from Cloudflare without approving, Connect is offered again",
          await shown(page, "signup-connect", "setup-provisioning", "vault-search") == "signup-connect")
    await page.locator(f'{test_id("signup-connect")} button[data-variant="ghost"]').click(timeout=5000)
    left = await shown(page, "signup-passkey", "first-run", "vault-search", "unlock-view")
    check("S2 'later' leaves sign-up", left is not None, left)


async def reload_at_the_sheet(page, calls):
    await to_sheet(page)
    await page.goto(BASE + "/")
    after = await shown(page, "signup-sheet", "unlock-view", "signup-connect", "enroll-choose")
    check("S3 reload at the sheet keeps the person in sign-up", after in ("signup-sheet", "unlock-view"), after)


async def main():
    async with async_playwright() as playwright:
        browser = await launch(playwright)

        async def run(part, signed_in=True):
            context, calls = await browser.new_context(), []
            await fakes(context, calls, 500, signed_in)
            try:
                await part(await context.new_page(), calls)
            except Exception as error:
                check(f"{part.__name__} ran to its end", False, str(error).splitlines()[0])
            await context.close()

        await asyncio.gather(run(signed_out, signed_in=False), run(failed_set_up), run(back_without_approving),
                             run(reload_at_the_sheet))
        await browser.close()
    return 1 if failures else 0


if __name__ == "__main__":
    if sys.platform == "darwin" and "WARD_CHECK_QUIET" not in os.environ:
        os.environ["WARD_CHECK_QUIET"] = "1"
        os.execvp("sandbox-exec", ["sandbox-exec", "-p", QUIET, sys.executable, "-u", *sys.argv])
    sys.exit(asyncio.run(main()))
