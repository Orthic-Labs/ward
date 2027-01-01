package checks

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type builtFile struct {
	Path   string `json:"path"`
	Bytes  int    `json:"bytes"`
	SHA256 string `json:"sha256"`
}

// The real check of the web vault's built site, run as a release runs it, on a copy: it passes, and a changed, unlisted or
// missing file and foreign or inline script are refused. `pnpm run build:release` in web/ makes the site first.
func TestWebTheSiteCheckRefusesChangedFilesAndForeignScript(t *testing.T) {
	web := repo(t, "web")
	if _, err := os.Stat(filepath.Join(web, "dist", "build-manifest.json")); err != nil {
		t.Fatalf("no built site: run `pnpm run build:release` in web/ first: %v", err)
	}
	folder := tempFolder(t)
	dist, aside := filepath.Join(folder, "dist"), filepath.Join(folder, "aside")
	copyTree(t, filepath.Join(web, "dist"), dist)
	check := func() (int, string) {
		return node(t, folder, filepath.Join(web, "scripts/web-dist-check.mjs"), "--dist", dist)
	}
	accepted := func(what string) {
		t.Helper()
		code, output := check()
		passes(t, what, code, output)
	}
	refused := func(reason string) {
		t.Helper()
		code, output := check()
		refuses(t, reason, code, output)
	}
	move := func(from, to string) {
		t.Helper()
		must(t, "move a file of the copy", os.Rename(from, to))
	}
	accepted("the site as it was built")

	manifestPath := filepath.Join(dist, "build-manifest.json")
	manifest := read(t, manifestPath)
	files := parse[struct {
		Files []builtFile `json:"files"`
	}](t, manifestPath).Files
	script := ""
	for _, file := range files {
		if strings.HasSuffix(file.Path, ".js") {
			script = filepath.Join(dist, filepath.FromSlash(file.Path))
			break
		}
	}
	if script == "" {
		t.Fatal("the built site lists no script")
	}
	code := read(t, script)
	write(t, script, code+"\n")
	refused("does not match the manifest")
	write(t, script, code)

	move(script, aside)
	refused("does not match the manifest")
	move(aside, script)

	extra := filepath.Join(dist, "extra.js")
	write(t, extra, "go();\n")
	refused("does not list exactly")
	move(extra, aside)
	accepted("the restored site")

	// The page is listed again with its new hash, so only the check of its content can refuse it.
	pagePath := filepath.Join(dist, "index.html")
	page := read(t, pagePath)
	for _, c := range []struct{ tag, reason string }{
		{"<script>go()</script>", "inline script"},
		{`<script src="https://cdn.example.test/a.js"></script>`, "third-party URL"},
	} {
		text := changed(t, page, "</head>", c.tag+"</head>")
		// Every other key of the manifest stays as it was built.
		listed := parse[map[string]any](t, manifestPath)
		entries, _ := listed["files"].([]any)
		found := false
		for _, entry := range entries {
			if file, _ := entry.(map[string]any); file["path"] == "index.html" {
				digest := sha256.Sum256([]byte(text))
				file["bytes"], file["sha256"] = len(text), hex.EncodeToString(digest[:])
				found = true
			}
		}
		if !found {
			t.Fatal("the built site does not list its page")
		}
		relisted, err := json.Marshal(listed)
		must(t, "list the changed page", err)
		write(t, pagePath, text)
		write(t, manifestPath, string(relisted))
		refused(c.reason)
		write(t, manifestPath, manifest)
	}
	write(t, pagePath, page)
	accepted("the restored site")
}

// The real web build on a copy of its settings: a policy value that would add a rule stops it. The copy is in web/.cache,
// where the build finds its packages.
func TestWebAPolicyValueThatWouldAddARuleStopsTheBuild(t *testing.T) {
	web := repo(t, "web")
	cache := filepath.Join(web, ".cache")
	must(t, "make the build's cache folder", os.MkdirAll(cache, 0o700))
	folder, err := os.MkdirTemp(cache, "refused-policy-")
	must(t, "make the folder of the copy", err)
	t.Cleanup(func() {
		if err := os.RemoveAll(folder); err != nil {
			t.Errorf("remove the copy: %v", err)
		}
	})
	write(t, filepath.Join(folder, "package.json"), read(t, filepath.Join(web, "package.json")))
	copyTree(t, filepath.Join(web, "scripts"), filepath.Join(folder, "scripts"))
	settings := filepath.Join(folder, "vite.config.ts")
	original := read(t, filepath.Join(web, "vite.config.ts"))
	// A `;` in a value the app gives the policy would start another directive: the production list and the dev one.
	for _, c := range []struct{ value, injected, reason string }{
		{`connect: ["'self'", ACCOUNT_SITE, CF_WORKERS_ORIGIN, syncOrigin]`, `connect: ["'self'", ACCOUNT_SITE, CF_WORKERS_ORIGIN, "https://a.example.test;sandbox"]`, "csp: directives connect-src has a bad value"},
		{`devConnect: "ws://127.0.0.1:5191"`, `devConnect: "ws://127.0.0.1:5191;sandbox"`, `csp: development\.prepend connect-src has a bad value`},
	} {
		write(t, settings, changed(t, original, c.value, c.injected))
		code, output := node(t, folder, filepath.Join(web, "node_modules/vite/bin/vite.js"), "build", "--config", settings)
		refuses(t, c.reason, code, output)
		if _, err := os.Stat(filepath.Join(folder, "dist")); !errors.Is(err, fs.ErrNotExist) {
			t.Fatalf("a refused build wrote a site: %v", err)
		}
	}
}
