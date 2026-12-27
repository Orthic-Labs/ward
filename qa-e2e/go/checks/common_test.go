// Package checks holds the checks of Ward's files and builds: the web vault's built site and the Apple
// identifiers. They start no app and touch no vault. The repository is only read; every changed file is a copy.
package checks

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"testing"
)

func must(t testing.TB, what string, err error) {
	t.Helper()
	if err != nil {
		t.Fatalf("%s: %v", what, err)
	}
}

// repo is a path in the repository, from its root.
func repo(t testing.TB, path string) string {
	t.Helper()
	if wd, err := os.Getwd(); err == nil {
		for dir := wd; ; dir = filepath.Dir(dir) {
			if _, err := os.Stat(filepath.Join(dir, ".gate.toml")); err == nil {
				return filepath.Join(dir, filepath.FromSlash(path))
			}
			if parent := filepath.Dir(dir); parent == dir {
				break
			}
		}
	}
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("the checks' source folder is unknown")
	}
	return filepath.Join(filepath.Dir(file), "..", "..", "..", filepath.FromSlash(path))
}

func read(t testing.TB, path string) string {
	t.Helper()
	text, err := os.ReadFile(path)
	must(t, "read a file", err)
	return string(text)
}

func write(t testing.TB, path, text string) {
	t.Helper()
	must(t, "write a file of the copy", os.WriteFile(path, []byte(text), 0o600))
}

func parse[T any](t testing.TB, path string) T {
	t.Helper()
	var value T
	must(t, "parse "+filepath.Base(path), json.Unmarshal([]byte(read(t, path)), &value))
	return value
}

// copyTree copies a file or a folder of the repository, its own links resolved first.
func copyTree(t testing.TB, from, to string) {
	t.Helper()
	from, err := filepath.EvalSymlinks(from)
	must(t, "find what to copy", err)
	info, err := os.Stat(from)
	must(t, "find what to copy", err)
	if info.IsDir() {
		must(t, "copy a folder", os.CopyFS(to, os.DirFS(from)))
		return
	}
	must(t, "make the copy's folder", os.MkdirAll(filepath.Dir(to), 0o700))
	write(t, to, read(t, from))
}

// tempFolder is a temp folder with no link in its path: Node compares real paths.
func tempFolder(t testing.TB) string {
	t.Helper()
	folder, err := filepath.EvalSymlinks(t.TempDir())
	must(t, "resolve the temp folder", err)
	return folder
}

// node runs a script and returns its exit code and everything it printed.
func node(t testing.TB, folder string, args ...string) (int, string) {
	t.Helper()
	command := exec.Command("node", args...)
	command.Dir = folder
	out, err := command.CombinedOutput()
	var exit *exec.ExitError
	if err != nil && !errors.As(err, &exit) {
		t.Fatalf("run node: %v", err)
	}
	return command.ProcessState.ExitCode(), string(out)
}

func passes(t testing.TB, what string, code int, output string) {
	t.Helper()
	if code != 0 {
		t.Fatalf("%s: ended with %d\n%s", what, code, output)
	}
}

// refuses fails unless the command failed for the reason given: another failure would prove nothing.
func refuses(t testing.TB, reason string, code int, output string) {
	t.Helper()
	if code == 0 {
		t.Fatalf("accepted, expected %q", reason)
	}
	if !regexp.MustCompile(reason).MatchString(output) {
		t.Fatalf("refused for another reason than %q:\n%s", reason, output)
	}
}

// changed is text with old replaced once by new. A change that changes nothing would prove nothing.
func changed(t testing.TB, text, old, new string) string {
	t.Helper()
	if !strings.Contains(text, old) {
		t.Fatalf("the file no longer holds %q, which this check changes", old)
	}
	return strings.Replace(text, old, new, 1)
}
