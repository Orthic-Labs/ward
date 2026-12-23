package checks

import (
	"encoding/json"
	"path/filepath"
	"testing"
)

func TestTheExtensionKeepsToItsPolicy(t *testing.T) {
	e := extension{repo(t, "extension")}
	for _, rule := range extensionRules {
		t.Run(rule.name, func(t *testing.T) {
			if err := rule.run(e); err != nil {
				t.Fatal(err)
			}
		})
	}
}

// extensionCopy is a copy of the extension with its core, in the temp folder.
func extensionCopy(t testing.TB) extension {
	t.Helper()
	e := extension{filepath.Join(tempFolder(t), "extension")}
	for _, path := range []string{"manifest.json", "package.json", "native-host-manifests", "scripts", "src", coreFolder} {
		copyTree(t, filepath.Join(repo(t, "extension"), filepath.FromSlash(path)), filepath.Join(e.root, filepath.FromSlash(path)))
	}
	return e
}

// The policy must be able to fail: each unsafe change to a copy is refused by the one rule about it.
func TestTheExtensionPolicyRefusesUnsafeChanges(t *testing.T) {
	e := extensionCopy(t)
	refusedBy := func(what, name string) {
		t.Helper()
		for _, rule := range extensionRules {
			err := rule.run(e)
			if refused := err != nil; refused != (rule.name == name) {
				t.Errorf("%s: %q answered %v", what, rule.name, err)
			}
		}
	}
	refusedBy("the copy as it is", "")

	manifest := filepath.Join(e.root, "manifest.json")
	before := read(t, manifest)
	for _, permission := range []string{"tabs", "<all_urls>"} {
		m := parse[map[string]any](t, manifest)
		permissions, _ := m["permissions"].([]any)
		m["permissions"] = append(permissions, permission)
		text, err := json.Marshal(m)
		must(t, "write the changed manifest", err)
		write(t, manifest, string(text))
		refusedBy("the permission "+permission, permissionsRule)
		write(t, manifest, before)
	}
	refusedBy("the restored copy", "")

	// A space Go's own \s leaves out, and code on the line after an empty comment, hide nothing.
	source := filepath.Join(e.root, "src", "popup.ts")
	code := read(t, source)
	for _, hidden := range []string{"\nfetch\u00a0(1);\n", "\nlet a = 1; //\nfetch(1);\n"} {
		write(t, source, code+hidden)
		refusedBy("a network call in the popup", remoteCodeRule)
	}
	write(t, source, code)
	refusedBy("the restored copy", "")
}

// The real extension check, run as a person or a release runs it: the copy's build passes, and each unsafe change to the
// built files is refused.
func TestTheExtensionBuildCheckRefusesInlineRemoteAndDynamicCode(t *testing.T) {
	e := extensionCopy(t)
	source := repo(t, "extension")
	code, output := node(t, e.root, filepath.Join(source, "node_modules/typescript/bin/tsc"),
		"-p", filepath.Join(source, "tsconfig.build.json"), "--outDir", filepath.Join(e.root, "dist"))
	passes(t, "compile the extension", code, output)
	code, output = node(t, e.root, "scripts/build.mjs")
	passes(t, "build the extension", code, output)
	check := func() (int, string) { return node(t, e.root, "scripts/build.mjs", "--check") }
	code, output = check()
	passes(t, "check the built copy", code, output)

	popup := filepath.Join(e.root, "dist", "popup.html")
	background := filepath.Join(e.root, "dist", "background.js")
	page, script := read(t, popup), read(t, background)
	for _, c := range []struct{ file, before, after, reason string }{
		{popup, page, changed(t, page, "</body>", "<script>go()</script></body>"), `inline script in popup\.html`},
		{popup, page, changed(t, page, "</body>", `<script src="https://cdn.example.test/a.js"></script></body>`), `remote URL in popup\.html`},
		{background, script, script + "\nnew Function(\"return 1\")();\n", `dynamic code in the build: background\.js`},
	} {
		write(t, c.file, c.after)
		code, output := check()
		if code != 1 {
			t.Errorf("%s: ended with %d, not 1", c.reason, code)
		}
		refuses(t, c.reason, code, output)
		write(t, c.file, c.before)
	}
	code, output = check()
	passes(t, "check the restored copy", code, output)
}
