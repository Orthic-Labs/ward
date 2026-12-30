"""Serve a built web vault for the two browser checks: python3 serve-with-isolation-headers.py web/dist

Sends the build's own `_headers`, so the isolation headers and the worker's policy are the ones the site ships, and answers
an unknown path such as /start with index.html. One change, for localhost only: the account service is on the live site's
own origin, so `connect-src 'self'` there does not cover it here, and that origin is added. The checks answer it
themselves and block every other host, so nothing leaves this machine.
"""
import fnmatch, functools, http.server, os, sys

ACCOUNT_ORIGIN = "https://ward.orthiclabs.com"


def header_rules(dist):
    rules = []
    with open(os.path.join(dist, "_headers"), encoding="utf-8") as file:
        for line in file:
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            if not line[0].isspace():
                rules.append((line.strip(), []))
            elif rules and ":" in line:
                name, value = line.strip().split(":", 1)
                rules[-1][1].append((name, value.strip().replace("connect-src 'self'", f"connect-src 'self' {ACCOUNT_ORIGIN}")))
    return rules


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".wasm": "application/wasm", ".js": "text/javascript"}
    rules = []

    def send_head(self):
        self.asked = self.path.split("?", 1)[0]
        if not os.path.exists(self.translate_path(self.asked)) and "." not in self.asked.rsplit("/", 1)[-1]:
            self.path = "/index.html"
        return super().send_head()

    def end_headers(self):
        sent = {}
        for pattern, headers in self.rules:
            if fnmatch.fnmatchcase(self.asked, pattern):
                sent.update(headers)
        for name, value in sent.items():
            self.send_header(name, value)
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    dist = sys.argv[1]
    Handler.rules = header_rules(dist)
    http.server.ThreadingHTTPServer(("127.0.0.1", 8795), functools.partial(Handler, directory=dist)).serve_forever()
