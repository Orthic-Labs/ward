package checks

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

const deployCommit = "0123456789abcdef0123456789abcdef01234567"

func digest(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

// artifact makes a `ward-web-<sha>` artifact of made-up files, sealed as the build seals one.
func artifact(t testing.TB) string {
	t.Helper()
	dist := filepath.Join(tempFolder(t), "dist")
	files := map[string]string{
		"_headers":   "/*\n  Content-Security-Policy: frame-ancestors 'none'\n",
		"_worker.js": "export default { fetch: (request, env) => env.ASSETS.fetch(request) };\n",
		"index.html": "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'\">\n",
	}
	var listed []builtFile
	must(t, "make the artifact", os.MkdirAll(dist, 0o700))
	for name, text := range files {
		write(t, filepath.Join(dist, name), text)
		listed = append(listed, builtFile{Path: name, Bytes: len(text), SHA256: digest(text)})
	}
	slices.SortFunc(listed, func(a, b builtFile) int { return strings.Compare(a.Path, b.Path) })
	manifest, err := json.Marshal(map[string]any{"commit": deployCommit, "files": listed})
	must(t, "write the manifest", err)
	seal(t, dist, string(manifest))
	return dist
}

func seal(t testing.TB, dist, manifest string) {
	t.Helper()
	write(t, filepath.Join(dist, "build-manifest.json"), manifest)
	write(t, filepath.Join(dist, "build-manifest.json.sha256"), digest(manifest)+"  build-manifest.json\n")
}

// The script both deploy jobs run on the downloaded artifact, run as they run it: the artifact as built passes, and a
// changed `_worker.js`, an added file, a changed manifest and another commit's artifact stop the job.
func TestWebTheDeployJobRefusesAChangedArtifact(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("the deploy job runs on Linux")
	}
	run := func(dist, commit string) (int, string) {
		t.Helper()
		command := exec.Command("bash", repo(t, ".github/workflows/scripts/check-web-artifact.sh"), dist, commit)
		command.Dir = repo(t, ".")
		output, err := command.CombinedOutput()
		if command.ProcessState == nil {
			t.Fatalf("the check did not start: %v", err)
		}
		return command.ProcessState.ExitCode(), string(output)
	}
	refused := func(dist, commit, reason string) {
		t.Helper()
		code, output := run(dist, commit)
		if code == 0 || !strings.Contains(output, reason) {
			t.Fatalf("expected a refusal saying %q, got exit %d:\n%s", reason, code, output)
		}
	}

	built := artifact(t)
	if code, output := run(built, deployCommit); code != 0 {
		t.Fatalf("the artifact as built was refused:\n%s", output)
	}
	refused(built, strings.Repeat("f", 40), "manifest commit")

	tampered := artifact(t)
	write(t, filepath.Join(tampered, "_worker.js"), "export default { fetch: () => new Response('taken') };\n")
	refused(tampered, deployCommit, "a file does not match the manifest: _worker.js")

	added := artifact(t)
	write(t, filepath.Join(added, "extra.js"), "// not listed\n")
	refused(added, deployCommit, "unlisted: extra.js")

	// The dist check does not list these, so the script refuses them itself.
	for _, name := range []string{"build-manifest.json.js", "sub/build-manifest.json"} {
		hidden := artifact(t)
		must(t, "make a folder of the copy", os.MkdirAll(filepath.Dir(filepath.Join(hidden, name)), 0o700))
		write(t, filepath.Join(hidden, name), "// not listed\n")
		refused(hidden, deployCommit, "cannot vouch for: ./"+name)
	}
	linked := artifact(t)
	must(t, "link a file into the copy", os.Symlink("index.html", filepath.Join(linked, "link.html")))
	refused(linked, deployCommit, "cannot vouch for: ./link.html")

	resealed := artifact(t)
	manifestPath := filepath.Join(resealed, "build-manifest.json")
	write(t, manifestPath, read(t, manifestPath)+"\n")
	refused(resealed, deployCommit, "does not match its checksum")
}

// The Cloudflare token is set on the publish step alone, and the job that checks the live site holds no secret.
func TestWebTheDeployTokenReachesThePublishStepOnly(t *testing.T) {
	text := read(t, repo(t, ".github/workflows/deploy-web.yml"))
	publish, verify, found := strings.Cut(text, "\n  verify-live:\n")
	if !found {
		t.Fatal("no verify-live job")
	}
	if strings.Contains(verify, "secrets.") || strings.Contains(verify, "environment:") {
		t.Error("the live check must hold no secret")
	}
	steps := strings.Split(publish, "\n      - ")
	for _, step := range steps {
		if strings.Contains(step, "secrets.") && !strings.Contains(step, "pnpm exec wrangler pages deploy") {
			t.Errorf("a secret outside the publish step:\n%s", step)
		}
	}
	if strings.Contains(text, "npx ") {
		t.Error("Wrangler must come from the reviewed lockfile, not npx")
	}
}
