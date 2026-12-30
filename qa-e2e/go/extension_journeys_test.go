// Browser extension journeys (Lane J): explicit user-gesture login fill and all nine required refusals against
// Lane G's signed dev builds on an isolated disposable user/profile (never the daily installed app or daily vault).
//
// Locked Decision 3 (v1): explicit gesture-driven fill ONLY (`capture: false`, zero page-load injection, zero passive
// prompts, zero post-fill save UI).
//
// Because crates/engine/src/browsers.rs restricts native-host registration to the INSTALLED identity and
// crates/engine/src/owner.rs enforces release-signer peer verification (`6KLGD3LLKF` on macOS,
// `"Damned Ventures LLC"` on Windows), these journeys require Lane G's signed dev executables via explicit environment
// variables:
//
//	WARD_QA_JOURNEYS=1
//	WARD_QA_ISOLATED_USER=1                 (confirms execution inside an isolated disposable OS test user/profile)
//	WARD_QA_SIGNED_DEV_HOST=<abs path>      (signed dev ward-browser-host / ward-browser-host.exe)
//	WARD_QA_SIGNED_DEV_ENGINE=<abs path>    (sibling signed dev ward-engine / ward-engine.exe in the same directory)
//	WARD_QA_EXTENSION_DIST=<abs path>       (optional; defaults to <repo>/extension/dist)
//	WARD_QA_BROWSER_BIN=<abs path>          (Chrome or Chromium Edge binary for J-011 disposable-browser journey)
//	WARD_QA_BROWSER_KIND=chrome|edge        (optional label for evidence logs; defaults to chrome)
//	WARD_QA_TLS_CERT=<abs path>             (locally trusted TLS cert for *.ward.localhost in J-011, e.g. mkcert)
//	WARD_QA_TLS_KEY=<abs path>              (locally trusted TLS private key for *.ward.localhost in J-011)
package journeys

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/installed"
	"github.com/bogusyogi/rightkit/qa/go/owner"
	"github.com/bogusyogi/rightkit/qa/go/proc"
	"github.com/bogusyogi/rightkit/qa/go/testrun"
)

const (
	signedDevHostEnv     = "WARD_QA_SIGNED_DEV_HOST"
	signedDevEngineEnv   = "WARD_QA_SIGNED_DEV_ENGINE"
	isolatedUserEnv      = "WARD_QA_ISOLATED_USER"
	extensionDistEnv     = "WARD_QA_EXTENSION_DIST"
	browserBinEnv        = "WARD_QA_BROWSER_BIN"
	browserKindEnv       = "WARD_QA_BROWSER_KIND"
	extensionTLSCertEnv  = "WARD_QA_TLS_CERT"
	extensionTLSKeyEnv   = "WARD_QA_TLS_KEY"
	expectedHostID       = "com.orthiclabs.ward.vault"
	expectedExtensionID  = "becijghjkckiomdffkbplnnojembaceh"
	unlistedExtensionID  = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	expectedMacTeamID    = "6KLGD3LLKF"
	expectedWinSubjectCN = "Damned Ventures LLC"
	maxNativeFrameBytes  = 256 * 1024
)

type signedDevCandidate struct {
	hostPath   string
	enginePath string
	mcpPath    string
	distDir    string
}

func requireSignedDevCandidate(t testing.TB) signedDevCandidate {
	t.Helper()
	if runtime.GOOS != "darwin" && runtime.GOOS != "windows" {
		t.Fatalf("BLOCKED: signed-dev browser extension journeys run on macOS and Windows only (got %s)", runtime.GOOS)
	}
	if os.Getenv(isolatedUserEnv) != "1" {
		t.Fatalf("BLOCKED: set %s=1 only inside an isolated disposable OS test user/profile (never on a daily profile)", isolatedUserEnv)
	}
	hostPath := strings.TrimSpace(os.Getenv(signedDevHostEnv))
	if hostPath == "" {
		t.Fatalf("BLOCKED: set %s to Lane G's signed dev ward-browser-host binary", signedDevHostEnv)
	}
	enginePath := strings.TrimSpace(os.Getenv(signedDevEngineEnv))
	if enginePath == "" {
		t.Fatalf("BLOCKED: set %s to Lane G's sibling signed dev ward-engine binary", signedDevEngineEnv)
	}
	config := qaConfig(t)
	hostReal := verifySignedCandidatePath(t, config, "signed dev ward-browser-host", hostPath)
	engineReal := verifySignedCandidatePath(t, config, "signed dev ward-engine", enginePath)

	// HostExpectation::sibling_executable requires ward-engine beside ward-browser-host.
	if filepath.Dir(hostReal) != filepath.Dir(engineReal) {
		t.Fatalf("BLOCKED: %s and %s must be sibling executables in the same directory", signedDevHostEnv, signedDevEngineEnv)
	}
	verifyReleaseSignature(t, hostReal)
	verifyReleaseSignature(t, engineReal)

	mcpName := "ward-mcp"
	if runtime.GOOS == "windows" {
		mcpName += ".exe"
	}
	mcpPath := filepath.Join(filepath.Dir(engineReal), mcpName)
	if info, err := os.Stat(mcpPath); err != nil || !info.Mode().IsRegular() {
		mcpPath = ""
	} else {
		verifyReleaseSignature(t, mcpPath)
	}

	distDir := strings.TrimSpace(os.Getenv(extensionDistEnv))
	if distDir == "" {
		distDir = filepath.Join(repoRoot(t), "extension", "dist")
	}
	verifyGestureExtensionDist(t, distDir)

	return signedDevCandidate{
		hostPath:   hostReal,
		enginePath: engineReal,
		mcpPath:    mcpPath,
		distDir:    distDir,
	}
}

func verifySignedCandidatePath(t testing.TB, config owner.QaConfig, label, raw string) string {
	t.Helper()
	if !filepath.IsAbs(raw) {
		t.Fatalf("BLOCKED: %s must be an absolute path", label)
	}
	info, err := os.Stat(raw)
	if err != nil || !info.Mode().IsRegular() {
		t.Fatalf("BLOCKED: %s is not an existing regular file: %v", label, err)
	}
	resolved, err := filepath.EvalSymlinks(raw)
	must(t, "resolve "+label, err)
	// Never execute the daily installed app binary from /Applications/Ward.app or %LOCALAPPDATA%\Ward.
	if daily, err := owner.InstalledBinary(config); err == nil && daily != "" {
		if dailyReal, err := filepath.EvalSymlinks(daily); err == nil {
			if resolved == dailyReal || isWithinPath(resolved, filepath.Dir(dailyReal)) {
				t.Fatalf("BLOCKED: %s points inside the daily installed application folder; use Lane G's signed dev candidate", label)
			}
		}
	}
	return resolved
}

func isWithinPath(candidate, dir string) bool {
	rel, err := filepath.Rel(dir, candidate)
	if err != nil {
		return false
	}
	return rel == "." || (rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)))
}

func verifyReleaseSignature(t testing.TB, binaryPath string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	switch runtime.GOOS {
	case "darwin":
		cmd := exec.CommandContext(ctx, "codesign", "-dv", "--verbose=4", binaryPath)
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("BLOCKED: codesign verification failed for %s: %v", filepath.Base(binaryPath), err)
		}
		if !strings.Contains(string(out), "TeamIdentifier="+expectedMacTeamID) {
			t.Fatalf("BLOCKED: %s is not signed by team %s", filepath.Base(binaryPath), expectedMacTeamID)
		}
	case "windows":
		script := fmt.Sprintf(
			`$s = Get-AuthenticodeSignature -LiteralPath '%s'; if ($s.Status -ne 'Valid') { exit 2 }; $s.SignerCertificate.Subject`,
			strings.ReplaceAll(binaryPath, "'", "''"),
		)
		cmd := exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-Command", script)
		out, err := cmd.CombinedOutput()
		if err != nil || !strings.Contains(string(out), expectedWinSubjectCN) {
			t.Fatalf("BLOCKED: %s does not carry a valid Authenticode signature for %q", filepath.Base(binaryPath), expectedWinSubjectCN)
		}
	}
}

func verifyGestureExtensionDist(t testing.TB, distDir string) {
	t.Helper()
	manifestBytes, err := os.ReadFile(filepath.Join(distDir, "manifest.json"))
	if err != nil {
		t.Fatalf("BLOCKED: unpacked extension bundle missing manifest.json in %s (build extension/dist first): %v", distDir, err)
	}
	var manifest map[string]any
	must(t, "parse extension dist manifest.json", json.Unmarshal(manifestBytes, &manifest))
	if manifest["manifest_version"] != float64(3) {
		t.Fatalf("extension manifest_version is %v, expected 3", manifest["manifest_version"])
	}
	if manifest["incognito"] != "not_allowed" {
		t.Fatalf("extension incognito is %v, expected not_allowed", manifest["incognito"])
	}
	if _, hasContentScripts := manifest["content_scripts"]; hasContentScripts {
		t.Fatal("Decision 3 violation: extension dist manifest declares static content_scripts")
	}
	if _, hasHostPerms := manifest["host_permissions"]; hasHostPerms {
		t.Fatal("Decision 3 violation: extension dist manifest declares host_permissions")
	}
	rawPerms, _ := manifest["permissions"].([]any)
	var perms []string
	for _, p := range rawPerms {
		if s, ok := p.(string); ok {
			perms = append(perms, s)
		}
	}
	slices.Sort(perms)
	wantPerms := []string{"activeTab", "nativeMessaging", "scripting", "webNavigation"}
	if !slices.Equal(perms, wantPerms) {
		t.Fatalf("extension permissions are %v, expected %v", perms, wantPerms)
	}
	keyB64, _ := manifest["key"].(string)
	keyDER, err := base64.StdEncoding.DecodeString(keyB64)
	if err != nil || len(keyDER) == 0 {
		t.Fatal("extension manifest.json is missing a valid base64 public key")
	}
	if gotID := chromiumIDFromKey(keyDER); gotID != expectedExtensionID {
		t.Fatalf("extension manifest.json key derives id %q, expected %q", gotID, expectedExtensionID)
	}
	for _, rel := range []string{"background.js", "popup.html", "popup.js", "popup.css", "content.js"} {
		if info, err := os.Stat(filepath.Join(distDir, rel)); err != nil || !info.Mode().IsRegular() {
			t.Fatalf("BLOCKED: unpacked extension dist is missing %s", rel)
		}
	}
	contentJS, err := os.ReadFile(filepath.Join(distDir, "content.js"))
	must(t, "read extension dist content.js", err)
	if !bytes.Contains(contentJS, []byte("capture: false")) {
		t.Fatal("Decision 3 violation: bundled content.js does not pass capture: false")
	}
}

func chromiumIDFromKey(der []byte) string {
	digest := sha256.Sum256(der)
	hexDigest := hex.EncodeToString(digest[:])[:32]
	var b strings.Builder
	b.Grow(32)
	for i := 0; i < len(hexDigest); i++ {
		nibble, _ := strconv.ParseUint(hexDigest[i:i+1], 16, 8)
		b.WriteByte(byte('a' + nibble))
	}
	return b.String()
}

// nativeHostClient speaks Chromium's 4-byte native-endian length-prefixed JSON framing over stdio.
type nativeHostClient struct {
	child      *proc.Child
	in         io.WriteCloser
	out        io.ReadCloser
	stderrPath string
	stderrDone <-chan error
	closeOnce  sync.Once
	nextID     int
}

// drainPipeToFile owns the read end and reports copy and close failures.
func drainPipeToFile(r io.ReadCloser, logPath string) <-chan error {
	done := make(chan error, 1)
	go func() {
		if r == nil {
			done <- nil
			return
		}
		f, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
		if err != nil {
			_, drainErr := io.Copy(io.Discard, r)
			done <- errors.Join(err, drainErr, r.Close())
			return
		}
		_, copyErr := io.Copy(f, r)
		done <- errors.Join(copyErr, f.Close(), r.Close())
	}()
	return done
}

// waitDrains uses one deadline for all pipes, including inherited descriptors.
func waitDrains(limit time.Duration, drains ...<-chan error) error {
	timer := time.NewTimer(limit)
	defer timer.Stop()
	var result error
	for _, done := range drains {
		if done == nil {
			continue
		}
		select {
		case err, ok := <-done:
			if !ok {
				result = errors.Join(result, errors.New("cleanup drain closed without a result"))
			} else {
				result = errors.Join(result, err)
			}
		case <-timer.C:
			return errors.Join(result, errors.New("timed out waiting for disposable process cleanup"))
		}
	}
	return result
}

func requireAbsent(path string) error {
	_, err := os.Lstat(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return fmt.Errorf("test host manifest still exists: %s", path)
}

// The registration CLI prints one outcome per line. Empty or unrecognized output is not proof.
func registrationAbsent(output string) bool {
	lines := strings.Split(strings.TrimSpace(output), "\n")
	if len(lines) == 0 {
		return false
	}
	for _, line := range lines {
		fields := strings.Fields(line)
		if len(fields) < 2 || fields[0] != "absent" {
			return false
		}
	}
	return true
}

func registrationIsAbsent(hostPath string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	raw, err := exec.CommandContext(ctx, hostPath, "register", "--host", hostPath, "--status").Output()
	if err != nil {
		return err
	}
	if !registrationAbsent(string(raw)) {
		return errors.New("test host registration is present or its status is unknown")
	}
	return nil
}

func startNativeHost(t testing.TB, hostPath, callerOrigin, stderrPath string) *nativeHostClient {
	t.Helper()
	cmd := proc.NewCommand(hostPath).
		Args(callerOrigin).
		Stdin(proc.StdioPiped).
		Stdout(proc.StdioPiped).
		Stderr(proc.StdioPiped)
	child, err := proc.Owned(cmd).KillOnParentExit(true).Spawn(t)
	must(t, "spawn signed ward-browser-host", err)
	host := &nativeHostClient{
		child:      child,
		in:         child.TakeStdin(),
		out:        child.TakeStdout(),
		stderrPath: stderrPath,
		stderrDone: drainPipeToFile(child.TakeStderr(), stderrPath),
	}
	t.Cleanup(func() { host.close(t) })
	return host
}

func (c *nativeHostClient) call(t testing.TB, method string, params map[string]any) (map[string]any, string, string) {
	t.Helper()
	c.nextID++
	reqID := fmt.Sprintf("qa-%d", c.nextID)
	req := map[string]any{
		"v":      1,
		"id":     reqID,
		"method": method,
	}
	if params != nil {
		req["params"] = params
	}
	payload, err := json.Marshal(req)
	must(t, "marshal native host request "+method, err)
	raw, err := exchangeNativeFrame(c.in, c.out, payload, 15*time.Second)
	if err != nil {
		t.Fatalf("%s native host exchange failed: %v", method, err)
	}

	var envelope struct {
		V      int            `json:"v"`
		ID     string         `json:"id"`
		OK     bool           `json:"ok"`
		Result map[string]any `json:"result"`
		Error  *struct {
			Code   string `json:"code"`
			Reason string `json:"reason"`
		} `json:"error"`
	}
	if err := json.Unmarshal(raw, &envelope); err != nil {
		t.Fatalf("%s returned unreadable native host frame (%T)", method, err)
	}
	if envelope.V != 1 || envelope.ID != reqID {
		t.Fatalf("%s reply header mismatch: v=%d id=%q (want 1, %q)", method, envelope.V, envelope.ID, reqID)
	}
	if envelope.OK {
		return envelope.Result, "", ""
	}
	if envelope.Error == nil {
		t.Fatalf("%s returned ok=false with no error object", method)
	}
	return nil, envelope.Error.Code, envelope.Error.Reason
}

// exchangeNativeFrame bounds both writes and reads. Closing the pipes on timeout
// releases the exchange goroutine before the owned child is cleaned up.
func exchangeNativeFrame(in io.WriteCloser, out io.ReadCloser, payload []byte, limit time.Duration) ([]byte, error) {
	if len(payload) == 0 || len(payload) > maxNativeFrameBytes {
		return nil, errors.New("invalid native request length")
	}
	type result struct {
		raw []byte
		err error
	}
	done := make(chan result, 1)
	go func() {
		packet := make([]byte, 4+len(payload))
		binary.NativeEndian.PutUint32(packet[:4], uint32(len(payload)))
		copy(packet[4:], payload)
		if _, err := io.Copy(in, bytes.NewReader(packet)); err != nil {
			done <- result{err: err}
			return
		}
		var header [4]byte
		if _, err := io.ReadFull(out, header[:]); err != nil {
			done <- result{err: err}
			return
		}
		n := binary.NativeEndian.Uint32(header[:])
		if n == 0 || n > maxNativeFrameBytes {
			done <- result{err: errors.New("invalid native response length")}
			return
		}
		raw := make([]byte, n)
		_, err := io.ReadFull(out, raw)
		done <- result{raw: raw, err: err}
	}()
	timer := time.NewTimer(limit)
	defer timer.Stop()
	select {
	case r := <-done:
		return r.raw, r.err
	case <-timer.C:
		_ = in.Close()
		_ = out.Close()
		return nil, errors.New("native host exchange timed out")
	}
}

// exchangeMCPLine bounds the synthetic agent's request and reply without
// leaving a blocked reader after timeout.
func exchangeMCPLine(in io.WriteCloser, out io.ReadCloser, reader *bufio.Reader, request []byte, limit time.Duration) ([]byte, error) {
	type result struct {
		raw []byte
		err error
	}
	done := make(chan result, 1)
	go func() {
		if _, err := io.Copy(in, bytes.NewReader(append(append([]byte(nil), request...), '\n'))); err != nil {
			done <- result{err: err}
			return
		}
		raw, err := reader.ReadBytes('\n')
		done <- result{raw: raw, err: err}
	}()
	timer := time.NewTimer(limit)
	defer timer.Stop()
	select {
	case r := <-done:
		return r.raw, r.err
	case <-timer.C:
		_ = in.Close()
		_ = out.Close()
		return nil, errors.New("synthetic agent exchange timed out")
	}
}

func revokedReply(reply map[string]any, code, principalID string) bool {
	return code == "" && reply["status"] == "revoked" && reply["principal_id"] == principalID && principalID != ""
}

func waitDrainsAfterHost(child *proc.Child, drain <-chan error, t testing.TB) error {
	status := installed.EndedClean(t, child, "ward-browser-host end of input", 5*time.Second)
	err := waitDrains(5*time.Second, drain)
	if !status.Success() {
		return errors.Join(err, errors.New("native host exited unsuccessfully"))
	}
	return err
}

func (c *nativeHostClient) close(t testing.TB) {
	t.Helper()
	c.closeOnce.Do(func() {
		if err := c.in.Close(); err != nil && !errors.Is(err, os.ErrClosed) {
			t.Errorf("close native host input: %v", err)
		}
		if err := waitDrainsAfterHost(c.child, c.stderrDone, t); err != nil {
			t.Errorf("drain native host stderr: %v", err)
		}
		if err := c.out.Close(); err != nil && !errors.Is(err, os.ErrClosed) {
			t.Errorf("close native host output: %v", err)
		}
	})
}

func startSignedDevEngine(t testing.TB, enginePath string) syntheticSidecar {
	t.Helper()
	cmd := proc.NewCommand(enginePath).
		Args("--stdio").
		Stdin(proc.StdioPiped).
		Stdout(proc.StdioPiped).
		Stderr(proc.StdioNull)
	child, err := proc.Owned(cmd).KillOnParentExit(true).Spawn(t)
	must(t, "start signed dev ward-engine", err)
	in := child.TakeStdin()
	sidecar := syntheticSidecar{client: installed.NewClient(child.TakeStdout(), in), child: child, in: in}
	ctx, cancel := context.WithTimeout(context.Background(), engineTimeout)
	defer cancel()
	_, err = sidecar.client.Hello(ctx)
	must(t, "read signed dev ward-engine hello", err)
	doctorBody, code := sidecar.call(t, "doctor", nil)
	if code != "" || doctorBody["ok"] != true {
		t.Fatalf("signed dev engine doctor refused or failed: %q", code)
	}
	// Safety gate: never proceed if a vault already exists in this OS user profile.
	status := sidecar.ok(t, "vault.status", nil)
	if status["exists"] != false {
		sidecar.end(t)
		t.Fatal("BLOCKED: signed dev profile already holds a vault; run Lane J only in a clean disposable OS test user/profile")
	}
	return sidecar
}

func seedSyntheticLogin(t testing.TB, engine syntheticSidecar, origin string) (vaultPassword, secretKey, itemID, username string, loginPassword *canary.Canary) {
	t.Helper()
	pw := canary.New(canaryPrefix, "ext-vault")
	kitText := fixtureText(t, engine.ok(t, "vault.create", map[string]any{"password": pw.Text()}), "secret_key")
	collections, _ := engine.ok(t, "vault.collections", nil)["collections"].([]any)
	var personalID string
	for _, entry := range collections {
		row := fixtureObject(t, entry, "collection")
		if row["name"] == "Personal" {
			personalID = fixtureText(t, row, "id")
		}
	}
	if personalID == "" {
		t.Fatal("fresh synthetic vault is missing the Personal collection")
	}
	username = "ward-ext-qa@example.invalid"
	loginPassword = canary.New(canaryPrefix, "ext-login")
	saved := engine.ok(t, "vault.save", map[string]any{
		"collection": personalID,
		"kind":       "login",
		"title":      "Ward Extension QA Login",
		"username":   username,
		"origins":    []string{origin},
		"secrets":    map[string]any{"password": loginPassword.Text()},
	})
	return pw.Text(), kitText, fixtureText(t, saved, "id"), username, loginPassword
}

func startActiveAgentLockdown(t testing.TB, engine syntheticSidecar, mcpPath string) func() {
	t.Helper()
	if mcpPath == "" {
		t.Fatal("BLOCKED: sibling signed ward-mcp executable is required to prove active agent-session lockdown")
	}
	currentUser, err := user.Current()
	must(t, "resolve isolated OS test username", err)
	paired := engine.ok(t, "vault.agent.pair", map[string]any{
		"display_name": "Ward QA Lockdown Witness",
		"harness":      "ward-qa",
		"peer": map[string]any{
			"executable": mcpPath,
			"user":       currentUser.Username,
		},
	})
	principalID := fixtureText(t, paired, "principal_id")
	var revokeOnce sync.Once
	revoke := func() {
		revokeOnce.Do(func() {
			reply, code := engine.call(t, "vault.agent.revoke", map[string]any{"principal_id": principalID})
			if !revokedReply(reply, code, principalID) {
				t.Errorf("synthetic agent revocation was not confirmed (code=%q)", code)
			}
		})
	}
	t.Cleanup(revoke)

	cmd := proc.NewCommand(mcpPath).
		Args("--principal", principalID, "--harness", "ward-qa").
		Stdin(proc.StdioPiped).
		Stdout(proc.StdioPiped).
		Stderr(proc.StdioNull)
	child, err := proc.Owned(cmd).KillOnParentExit(true).Spawn(t)
	must(t, "start sibling signed ward-mcp for agent lockdown proof", err)
	in := child.TakeStdin()
	stdout := child.TakeStdout()
	out := bufio.NewReader(stdout)

	var once sync.Once
	stop := func() {
		once.Do(func() {
			if err := in.Close(); err != nil && !errors.Is(err, os.ErrClosed) {
				t.Errorf("close synthetic agent input: %v", err)
			}
			defer revoke()
			status := installed.EndedClean(t, child, "ward-mcp end of input", 5*time.Second)
			if !status.Success() {
				t.Error("synthetic agent exited unsuccessfully")
			}
			if err := stdout.Close(); err != nil && !errors.Is(err, os.ErrClosed) {
				t.Errorf("close synthetic agent output: %v", err)
			}
		})
	}
	t.Cleanup(stop)

	sendMCP := func(req map[string]any) {
		raw, err := json.Marshal(req)
		must(t, "marshal MCP request", err)
		reply, err := exchangeMCPLine(in, stdout, out, raw, 15*time.Second)
		must(t, "exchange MCP request", err)
		var response struct {
			JSONRPC string          `json:"jsonrpc"`
			ID      int             `json:"id"`
			Result  json.RawMessage `json:"result"`
			Error   json.RawMessage `json:"error"`
		}
		if err := json.Unmarshal(reply, &response); err != nil ||
			response.JSONRPC != "2.0" || response.ID != req["id"] ||
			len(response.Result) == 0 || string(response.Result) == "null" || len(response.Error) != 0 {
			t.Fatal("synthetic agent returned an invalid MCP response")
		}
	}
	sendMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "initialize",
		"params": map[string]any{
			"protocolVersion": "2024-11-05",
			"capabilities":    map[string]any{},
			"clientInfo":      map[string]any{"name": "ward-qa", "version": "1.0.0"},
		},
	})
	// Triggering any tool opens the engine agent session (vault.agent.hello), activating vault.browser.lockdown.
	sendMCP(map[string]any{
		"jsonrpc": "2.0",
		"id":      2,
		"method":  "tools/call",
		"params":  map[string]any{"name": "list_services", "arguments": map[string]any{}},
	})

	return stop
}

// J-010: exercises Lane G's signed ward-browser-host + sibling ward-engine over Chromium's real 4-byte framed native
// messaging protocol on a disposable isolated user/profile, proving explicit origin-matched login fill, allowlist
// enforcement, fail-closed lockdown, missing-host/locked/iframe/origin/subdomain/redirect/agent-lockdown/revoked-scope
// refusals, and zero secret bytes in host stderr logs.
// rk-test: contract
func TestBrowserNativeHostExplicitFillAndRefusalContract(t *testing.T) {
	needsJourneys(t)
	testrun.HoldLock(t, runLock, appID+":J-010")
	candidate := requireSignedDevCandidate(t)

	scratch := t.TempDir()
	stderrLog := filepath.Join(scratch, "native-host-stderr.log")

	// Refusal 7a (unallowlisted caller): an extension origin outside com.orthiclabs.ward.vault.json exits 2 with zero frames.
	{
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		cmd := exec.CommandContext(ctx, candidate.hostPath, "chrome-extension://"+unlistedExtensionID+"/")
		var stdout bytes.Buffer
		cmd.Stdout = &stdout
		err := cmd.Run()
		var exitErr *exec.ExitError
		if !errors.As(err, &exitErr) || exitErr.ExitCode() != 2 {
			t.Fatalf("unallowlisted extension caller exited with %v, expected exit code 2", err)
		}
		if stdout.Len() != 0 {
			t.Fatal("unallowlisted extension caller wrote bytes to stdout")
		}
	}

	// Refusal 7b (missing host / unreachable engine): host fails closed on lockdown and returns engine_unavailable on status.
	allowedOrigin := "chrome-extension://" + expectedExtensionID + "/"
	{
		downHost := startNativeHost(t, candidate.hostPath, allowedOrigin, stderrLog)
		hello, code, _ := downHost.call(t, "hello", nil)
		if code != "" || hello["host"] != expectedHostID || hello["browser"] != "chromium" || hello["extension_id"] != expectedExtensionID {
			t.Fatalf("hello against stopped engine failed: code=%q reply=%v", code, hello)
		}
		lockdown, code, _ := downHost.call(t, "lockdown", nil)
		if code != "" || lockdown["locked"] != true {
			t.Fatalf("missing-engine lockdown must fail closed (locked=true), got code=%q reply=%v", code, lockdown)
		}
		if _, statusCode, _ := downHost.call(t, "status", nil); statusCode != "engine_unavailable" {
			t.Fatalf("status against stopped engine returned %q, expected engine_unavailable", statusCode)
		}
		downHost.close(t)
	}

	// Start signed dev engine in the clean isolated test user profile and create synthetic vault + canary login.
	const targetOrigin = "https://login.ward-qa.invalid"
	engine := startSignedDevEngine(t, candidate.enginePath)
	t.Cleanup(func() { engine.end(t) })

	vaultPW, kitText, itemID, wantUser, loginPW := seedSyntheticLogin(t, engine, targetOrigin)
	canaries := []*canary.Canary{canary.FromText(vaultPW), canary.FromText(kitText), loginPW}

	host := startNativeHost(t, candidate.hostPath, allowedOrigin, stderrLog)
	defer host.close(t)

	// Happy path: lockdown open, vault unlocked, matches returns summaries only (zero secrets), fill returns exact canary.
	lockdown, code, _ := host.call(t, "lockdown", nil)
	if code != "" || lockdown["locked"] != false || lockdown["agent_sessions"] != float64(0) {
		t.Fatalf("open lockdown check failed: code=%q reply=%v", code, lockdown)
	}
	status, code, _ := host.call(t, "status", nil)
	if code != "" || status["exists"] != true || status["unlocked"] != true {
		t.Fatalf("unlocked status check failed: code=%q reply=%v", code, status)
	}
	page := func(origin, topOrigin string, frameID int) map[string]any {
		return map[string]any{"origin": origin, "top_origin": topOrigin, "frame_id": frameID}
	}
	matches, code, _ := host.call(t, "matches", page(targetOrigin, targetOrigin, 0))
	if code != "" {
		t.Fatalf("matches on exact origin refused: %s", code)
	}
	matchesJSON, _ := json.Marshal(matches)
	if canary.AnyIn(canaries, string(matchesJSON)) {
		t.Fatal("matches response leaked a secret canary")
	}
	items, _ := matches["items"].([]any)
	if len(items) != 1 || fixtureText(t, fixtureObject(t, items[0], "match"), "id") != itemID {
		t.Fatalf("matches on exact origin returned unexpected count/item: %d", len(items))
	}
	filled, code, _ := host.call(t, "fill", map[string]any{
		"origin": targetOrigin, "top_origin": targetOrigin, "frame_id": 0, "item_id": itemID,
	})
	if code != "" || filled["username"] != wantUser || filled["password"] != loginPW.Text() {
		t.Fatalf("explicit fill on exact origin failed: code=%q", code)
	}

	// Refusals 1, 2, 3 (wrong origin, subdomain mismatch, cross-origin redirect target).
	for _, tc := range []struct {
		name   string
		origin string
	}{
		{"wrong origin", "https://other.ward-qa.invalid"},
		{"subdomain mismatch", "https://sub.login.ward-qa.invalid"},
		{"sibling host mismatch", "https://evil-login.ward-qa.invalid"},
		{"cross-origin redirect target", "https://redirect.ward-qa.invalid"},
	} {
		m, mCode, _ := host.call(t, "matches", page(tc.origin, tc.origin, 0))
		if mCode != "" {
			t.Fatalf("%s matches returned unexpected error %q", tc.name, mCode)
		}
		if list, _ := m["items"].([]any); len(list) != 0 {
			t.Fatalf("%s matches offered %d item(s), expected 0", tc.name, len(list))
		}
		if _, fCode, _ := host.call(t, "fill", map[string]any{
			"origin": tc.origin, "top_origin": tc.origin, "frame_id": 0, "item_id": itemID,
		}); fCode != "no_match" {
			t.Fatalf("%s fill returned %q, expected no_match", tc.name, fCode)
		}
	}

	// Refusal 5 (iframe mismatch: non-zero frame_id AND origin != top_origin).
	for _, tc := range []struct {
		name      string
		origin    string
		topOrigin string
		frameID   int
	}{
		{"same-origin subframe", targetOrigin, targetOrigin, 1},
		{"cross-origin iframe", targetOrigin, "https://outer.ward-qa.invalid", 0},
	} {
		if _, mCode, _ := host.call(t, "matches", page(tc.origin, tc.topOrigin, tc.frameID)); mCode != "frame_refused" {
			t.Fatalf("%s matches returned %q, expected frame_refused", tc.name, mCode)
		}
		if _, fCode, _ := host.call(t, "fill", map[string]any{
			"origin": tc.origin, "top_origin": tc.topOrigin, "frame_id": tc.frameID, "item_id": itemID,
		}); fCode != "frame_refused" {
			t.Fatalf("%s fill returned %q, expected frame_refused", tc.name, fCode)
		}
	}

	// Refusal 6 (locked vault): vault.lock refuses matches and fill with locked.
	engine.ok(t, "vault.lock", nil)
	lockedStatus, code, _ := host.call(t, "status", nil)
	if code != "" || lockedStatus["exists"] != true || lockedStatus["unlocked"] != false {
		t.Fatalf("status while locked unexpected: code=%q reply=%v", code, lockedStatus)
	}
	if _, fCode, _ := host.call(t, "fill", map[string]any{
		"origin": targetOrigin, "top_origin": targetOrigin, "frame_id": 0, "item_id": itemID,
	}); fCode != "locked" {
		t.Fatalf("fill while vault locked returned %q, expected locked", fCode)
	}
	engine.ok(t, "vault.unlock", map[string]any{"password": vaultPW, "secret_key": kitText})

	// Refusal 8 (active agent-session lockdown): sibling signed ward-mcp triggers vault.browser.lockdown.
	stopAgent := startActiveAgentLockdown(t, engine, candidate.mcpPath)
	lockedDown, code, _ := host.call(t, "lockdown", nil)
	if code != "" || lockedDown["locked"] != true {
		stopAgent()
		t.Fatalf("lockdown during active agent session must report locked=true, got code=%q reply=%v", code, lockedDown)
	}
	if _, fCode, _ := host.call(t, "fill", map[string]any{
		"origin": targetOrigin, "top_origin": targetOrigin, "frame_id": 0, "item_id": itemID,
	}); fCode != "engine_refused" {
		stopAgent()
		t.Fatalf("fill during active agent lockdown returned %q, expected engine_refused", fCode)
	}
	stopAgent()

	// Refusal 9 (revoked scope): disallowed methods refused AND removing the origin scope revokes fill immediately.
	if _, uCode, _ := host.call(t, "vault.list", nil); uCode != "unknown_method" {
		t.Fatalf("disallowed native-host method returned %q, expected unknown_method", uCode)
	}
	current := engine.ok(t, "vault.get", map[string]any{"id": itemID})
	engine.ok(t, "vault.save", map[string]any{
		"id":                itemID,
		"collection":        fixtureText(t, current, "collection"),
		"kind":              "login",
		"title":             "Ward Extension QA Login (Scope Revoked)",
		"username":          wantUser,
		"origins":           []string{"https://revoked-other.ward-qa.invalid"},
		"expected_revision": current["revision"],
		"secrets":           map[string]any{"password": loginPW.Text()},
	})
	if _, fCode, _ := host.call(t, "fill", map[string]any{
		"origin": targetOrigin, "top_origin": targetOrigin, "frame_id": 0, "item_id": itemID,
	}); fCode != "no_match" {
		t.Fatalf("fill after origin scope revocation returned %q, expected no_match", fCode)
	}

	// Zero secrets in native-host stderr logs.
	must(t, "scan native-host stderr for secret canaries", canary.ScanSurface("native-host stderr", stderrLog, canaries))
}

// ---- Disposable Chrome / Edge CDP driver (stdlib RFC 6455, macOS + Windows) ----------------------------------------

type cdpClient struct {
	conn   net.Conn
	reader *bufio.Reader
	mu     sync.Mutex
	nextID int
}

func dialCDPWebSocket(ctx context.Context, rawURL string) (*cdpClient, error) {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return nil, err
	}
	var dialer net.Dialer
	conn, err := dialer.DialContext(ctx, "tcp", parsed.Host)
	if err != nil {
		return nil, err
	}
	var nonce [16]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		_ = conn.Close()
		return nil, err
	}
	wsKey := base64.StdEncoding.EncodeToString(nonce[:])
	reqPath := parsed.RequestURI()
	if reqPath == "" {
		reqPath = "/"
	}
	handshake := fmt.Sprintf(
		"GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n",
		reqPath, parsed.Host, wsKey,
	)
	if _, err := io.WriteString(conn, handshake); err != nil {
		_ = conn.Close()
		return nil, err
	}
	reader := bufio.NewReader(conn)
	statusLine, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(statusLine, "101") {
		_ = conn.Close()
		return nil, fmt.Errorf("CDP websocket upgrade failed: %q (%v)", strings.TrimSpace(statusLine), err)
	}
	expectedAccept := wsAcceptKey(wsKey)
	gotAccept := ""
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			_ = conn.Close()
			return nil, err
		}
		line = strings.TrimRight(line, "\r\n")
		if line == "" {
			break
		}
		if k, v, ok := strings.Cut(line, ":"); ok && strings.EqualFold(strings.TrimSpace(k), "Sec-WebSocket-Accept") {
			gotAccept = strings.TrimSpace(v)
		}
	}
	if gotAccept != expectedAccept {
		_ = conn.Close()
		return nil, errors.New("CDP websocket Sec-WebSocket-Accept mismatch")
	}
	return &cdpClient{conn: conn, reader: reader}, nil
}

func wsAcceptKey(key string) string {
	h := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	return base64.StdEncoding.EncodeToString(h[:])
}

func (c *cdpClient) writeText(payload []byte) error {
	var mask [4]byte
	if _, err := rand.Read(mask[:]); err != nil {
		return err
	}
	var hdr []byte
	hdr = append(hdr, 0x81) // FIN + text
	n := len(payload)
	switch {
	case n < 126:
		hdr = append(hdr, byte(0x80|n))
	case n <= 0xffff:
		hdr = append(hdr, 0x80|126, byte(n>>8), byte(n))
	default:
		hdr = append(hdr, 0x80|127)
		var lenBuf [8]byte
		binary.BigEndian.PutUint64(lenBuf[:], uint64(n))
		hdr = append(hdr, lenBuf[:]...)
	}
	hdr = append(hdr, mask[:]...)
	masked := make([]byte, n)
	for i := range n {
		masked[i] = payload[i] ^ mask[i%4]
	}
	if _, err := c.conn.Write(hdr); err != nil {
		return err
	}
	_, err := c.conn.Write(masked)
	return err
}

func (c *cdpClient) readText() ([]byte, error) {
	for {
		var hdr [2]byte
		if _, err := io.ReadFull(c.reader, hdr[:]); err != nil {
			return nil, err
		}
		opcode := hdr[0] & 0x0f
		masked := hdr[1]&0x80 != 0
		length := uint64(hdr[1] & 0x7f)
		switch length {
		case 126:
			var ext [2]byte
			if _, err := io.ReadFull(c.reader, ext[:]); err != nil {
				return nil, err
			}
			length = uint64(binary.BigEndian.Uint16(ext[:]))
		case 127:
			var ext [8]byte
			if _, err := io.ReadFull(c.reader, ext[:]); err != nil {
				return nil, err
			}
			length = binary.BigEndian.Uint64(ext[:])
		}
		var mask [4]byte
		if masked {
			if _, err := io.ReadFull(c.reader, mask[:]); err != nil {
				return nil, err
			}
		}
		body := make([]byte, length)
		if _, err := io.ReadFull(c.reader, body); err != nil {
			return nil, err
		}
		if masked {
			for i := range body {
				body[i] ^= mask[i%4]
			}
		}
		switch opcode {
		case 0x1:
			return body, nil
		case 0x8:
			return nil, io.EOF
		case 0x9: // ping -> pong
			_ = c.writeControl(0xA, body)
		}
	}
}

func (c *cdpClient) writeControl(opcode byte, payload []byte) error {
	var mask [4]byte
	_, _ = rand.Read(mask[:])
	hdr := []byte{0x80 | opcode, byte(0x80 | len(payload)), mask[0], mask[1], mask[2], mask[3]}
	out := make([]byte, len(payload))
	for i := range payload {
		out[i] = payload[i] ^ mask[i%4]
	}
	if _, err := c.conn.Write(hdr); err != nil {
		return err
	}
	_, err := c.conn.Write(out)
	return err
}

func (c *cdpClient) call(method string, params map[string]any, sessionID string) (json.RawMessage, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.nextID++
	id := c.nextID
	req := map[string]any{"id": id, "method": method}
	if params != nil {
		req["params"] = params
	}
	if sessionID != "" {
		req["sessionId"] = sessionID
	}
	raw, err := json.Marshal(req)
	if err != nil {
		return nil, err
	}
	if err := c.conn.SetDeadline(time.Now().Add(30 * time.Second)); err != nil {
		return nil, err
	}
	if err := c.writeText(raw); err != nil {
		return nil, err
	}
	for {
		msg, err := c.readText()
		if err != nil {
			return nil, err
		}
		var reply struct {
			ID     int             `json:"id"`
			Result json.RawMessage `json:"result"`
			Error  *struct {
				Code    int    `json:"code"`
				Message string `json:"message"`
			} `json:"error"`
		}
		if json.Unmarshal(msg, &reply) != nil || reply.ID != id {
			continue
		}
		if reply.Error != nil {
			return nil, fmt.Errorf("CDP %s error %d: %s", method, reply.Error.Code, reply.Error.Message)
		}
		return reply.Result, nil
	}
}

func (c *cdpClient) evalJSON(sessionID, expr string, dest any) error {
	raw, err := c.call("Runtime.evaluate", map[string]any{
		"expression":    expr,
		"returnByValue": true,
		"awaitPromise":  true,
		"userGesture":   true,
	}, sessionID)
	if err != nil {
		return err
	}
	var env struct {
		Result struct {
			Value json.RawMessage `json:"value"`
		} `json:"result"`
		ExceptionDetails *struct {
			Text string `json:"text"`
		} `json:"exceptionDetails"`
	}
	if err := json.Unmarshal(raw, &env); err != nil {
		return err
	}
	if env.ExceptionDetails != nil {
		return fmt.Errorf("page evaluation threw: %s", env.ExceptionDetails.Text)
	}
	if dest == nil || len(env.Result.Value) == 0 {
		return nil
	}
	return json.Unmarshal(env.Result.Value, dest)
}

func (c *cdpClient) close() {
	_ = c.conn.Close()
}

type disposableHTTPSFixture struct {
	server *http.Server
	port   int
}

func startDisposableHTTPSFixture(t testing.TB, certPath, keyPath string) *disposableHTTPSFixture {
	t.Helper()
	cert, err := tls.LoadX509KeyPair(certPath, keyPath)
	must(t, "load locally-trusted TLS fixture cert/key", err)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	must(t, "listen local HTTPS fixture", err)
	port := ln.Addr().(*net.TCPAddr).Port

	mux := http.NewServeMux()
	mux.HandleFunc("/login", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ward QA Login</title></head><body>
<form id="login-form" method="post" action="/submit">
  <input id="username" name="username" type="text" autocomplete="username" />
  <input id="password" name="password" type="password" autocomplete="current-password" />
  <button id="submit-btn" type="submit">Sign in</button>
</form>
<script>
window.__wardMutations = 0;
window.__wardSubmitted = false;
document.getElementById("login-form").addEventListener("submit", function (e) {
  e.preventDefault();
  window.__wardSubmitted = true;
});
new MutationObserver(function (records) {
  window.__wardMutations += records.length;
}).observe(document.documentElement, { childList: true, subtree: true });
</script>
</body></html>`)
	})
	mux.HandleFunc("/redirect", func(w http.ResponseWriter, r *http.Request) {
		target := fmt.Sprintf("https://redirect.ward.localhost:%d/login", port)
		http.Redirect(w, r, target, http.StatusFound)
	})
	mux.HandleFunc("/frame", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = fmt.Fprintf(w, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ward QA Iframe Host</title></head><body>
<h1>Outer page</h1>
<iframe id="inner-login" src="https://login.ward.localhost:%d/login" width="420" height="240"></iframe>
</body></html>`, port)
	})

	srv := &http.Server{Handler: mux}
	tlsLn := tls.NewListener(ln, &tls.Config{
		MinVersion:   tls.VersionTLS12,
		Certificates: []tls.Certificate{cert},
	})
	served := make(chan error, 1)
	go func() {
		err := srv.Serve(tlsLn)
		if errors.Is(err, http.ErrServerClosed) {
			err = nil
		}
		served <- err
	}()
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := srv.Shutdown(ctx); err != nil {
			t.Errorf("shut down disposable HTTPS fixture: %v", err)
			if closeErr := srv.Close(); closeErr != nil {
				t.Errorf("close disposable HTTPS fixture: %v", closeErr)
			}
		}
		if err := waitDrains(5*time.Second, served); err != nil {
			t.Errorf("finish disposable HTTPS fixture: %v", err)
		}
	})
	return &disposableHTTPSFixture{server: srv, port: port}
}

func (f *disposableHTTPSFixture) origin(host string) string {
	return fmt.Sprintf("https://%s:%d", host, f.port)
}

func writeDisposableNativeHostManifest(t testing.TB, userDataDir, hostPath string) func() {
	t.Helper()
	if runtime.GOOS == "darwin" {
		dir := filepath.Join(userDataDir, "NativeMessagingHosts")
		must(t, "create disposable NativeMessagingHosts dir", os.MkdirAll(dir, 0o700))
		manifest := map[string]any{
			"name":            expectedHostID,
			"description":     "Ward native messaging host",
			"path":            hostPath,
			"type":            "stdio",
			"allowed_origins": []string{"chrome-extension://" + expectedExtensionID + "/"},
			"rightkit_lockdown": map[string]any{
				"service": "ward-browser",
				"app":     "ward-browser",
				"method":  "vault.browser.lockdown",
			},
		}
		raw, err := json.MarshalIndent(manifest, "", "  ")
		must(t, "marshal disposable macOS native host manifest", err)
		target := filepath.Join(dir, expectedHostID+".json")
		must(t, "verify disposable manifest does not exist", requireAbsent(target))
		must(t, "write disposable macOS native host manifest", os.WriteFile(target, raw, 0o600))
		return func() {
			if err := os.Remove(target); err != nil {
				t.Errorf("remove test host manifest: %v", err)
			}
			if err := requireAbsent(target); err != nil {
				t.Errorf("verify test host manifest absent: %v", err)
			}
		}
	}
	// Only an empty disposable user registration may be changed.
	if err := registrationIsAbsent(hostPath); err != nil {
		t.Fatalf("BLOCKED: test host registration is not empty: %v", err)
	}
	var once sync.Once
	unregister := func() {
		once.Do(func() {
			uCtx, uCancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer uCancel()
			if err := exec.CommandContext(uCtx, hostPath, "register", "--host", hostPath, "--uninstall").Run(); err != nil {
				t.Errorf("unregister test host: %v", err)
			}
			if err := registrationIsAbsent(hostPath); err != nil {
				t.Errorf("verify test host registration absent: %v", err)
			}
		})
	}
	t.Cleanup(unregister)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	reg := exec.CommandContext(ctx, hostPath, "register", "--host", hostPath, "--chrome-id", expectedExtensionID)
	if out, err := reg.CombinedOutput(); err != nil {
		t.Fatalf("ward-browser-host register failed: %v (%s)", err, strings.TrimSpace(string(out)))
	}
	return unregister
}

func launchDisposableChromium(t testing.TB, browserBin, userDataDir, distDir, logPath string) (*proc.Child, *cdpClient, func() error) {
	t.Helper()
	args := []string{
		"--user-data-dir=" + userDataDir,
		"--disable-extensions-except=" + distDir,
		"--load-extension=" + distDir,
		"--remote-debugging-port=0",
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-background-networking",
		"--disable-sync",
		"about:blank",
	}
	cmd := proc.NewCommand(browserBin).
		Args(args...).
		Stdin(proc.StdioNull).
		Stdout(proc.StdioPiped).
		Stderr(proc.StdioPiped)
	child, err := proc.Owned(cmd).KillOnParentExit(true).Spawn(t)
	must(t, "launch disposable Chromium browser", err)
	outDone := drainPipeToFile(child.TakeStdout(), logPath)
	errDone := drainPipeToFile(child.TakeStderr(), logPath)
	waitLogs := func() error { return waitDrains(5*time.Second, outDone, errDone) }

	portFile := filepath.Join(userDataDir, "DevToolsActivePort")
	var wsURL string
	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		if raw, err := os.ReadFile(portFile); err == nil {
			lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
			if len(lines) >= 2 && strings.TrimSpace(lines[0]) != "" && strings.TrimSpace(lines[1]) != "" {
				wsURL = fmt.Sprintf("ws://127.0.0.1:%s%s", strings.TrimSpace(lines[0]), strings.TrimSpace(lines[1]))
				break
			}
		}
		time.Sleep(150 * time.Millisecond)
	}
	if wsURL == "" {
		stopDisposableBrowser(t, child, nil, waitLogs)
		t.Fatal("disposable browser did not publish DevToolsActivePort within 30s")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	cdp, err := dialCDPWebSocket(ctx, wsURL)
	if err != nil {
		stopDisposableBrowser(t, child, nil, waitLogs)
		t.Fatalf("connect CDP websocket to disposable browser: %v", err)
	}
	return child, cdp, waitLogs
}

// Stop only the owned browser, then bound the pipe drains.
func stopDisposableBrowser(t testing.TB, child *proc.Child, cdp *cdpClient, waitLogs func() error) {
	t.Helper()
	if cdp != nil {
		if err := cdp.conn.Close(); err != nil {
			t.Errorf("close disposable browser connection: %v", err)
		}
	}
	terminated := make(chan error, 1)
	go func() {
		_, err := child.TerminateTree()
		terminated <- err
	}()
	if err := waitDrains(5*time.Second, terminated); err != nil {
		t.Errorf("terminate disposable browser: %v", err)
	}
	if err := waitLogs(); err != nil {
		t.Errorf("drain disposable browser output: %v", err)
	}
}

func waitForPopupText(t testing.TB, cdp *cdpClient, popupSession, wantSubstring string) string {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	var last string
	for time.Now().Before(deadline) {
		_ = cdp.evalJSON(popupSession, `document.getElementById("root")?.innerText ?? ""`, &last)
		if strings.Contains(last, wantSubstring) {
			return last
		}
		time.Sleep(150 * time.Millisecond)
	}
	t.Fatalf("extension popup did not show %q within 15s (last text: %q)", wantSubstring, last)
	return last
}

type pageFormState struct {
	Username  string `json:"username"`
	Password  string `json:"password"`
	Mutations int    `json:"mutations"`
	Submitted bool   `json:"submitted"`
	WardNodes int    `json:"wardNodes"`
}

func readPageFormState(t testing.TB, cdp *cdpClient, pageSession string) pageFormState {
	t.Helper()
	var state pageFormState
	must(t, "read login form state from disposable browser", cdp.evalJSON(pageSession, `({
		username: document.getElementById("username")?.value ?? "",
		password: document.getElementById("password")?.value ?? "",
		mutations: Number(window.__wardMutations ?? 0),
		submitted: Boolean(window.__wardSubmitted),
		wardNodes: document.querySelectorAll("[data-ward],[data-rightkit]").length
	})`, &state))
	return state
}

func findTargetByURL(t testing.TB, cdp *cdpClient, targetType, exactURL string, timeout time.Duration) string {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		raw, err := cdp.call("Target.getTargets", nil, "")
		if err == nil {
			var list struct {
				TargetInfos []struct {
					TargetID string `json:"targetId"`
					Type     string `json:"type"`
					URL      string `json:"url"`
				} `json:"targetInfos"`
			}
			if json.Unmarshal(raw, &list) == nil {
				for _, info := range list.TargetInfos {
					if info.URL == exactURL && (targetType == "" || info.Type == targetType) {
						return info.TargetID
					}
				}
			}
		}
		time.Sleep(150 * time.Millisecond)
	}
	t.Fatalf("CDP target %q (type=%q) did not appear within %s", exactURL, targetType, timeout)
	return ""
}

func attachTarget(t testing.TB, cdp *cdpClient, targetID string) string {
	t.Helper()
	attachRaw, err := cdp.call("Target.attachToTarget", map[string]any{"targetId": targetID, "flatten": true}, "")
	must(t, "attach to CDP target "+targetID, err)
	var attached struct {
		SessionID string `json:"sessionId"`
	}
	must(t, "parse Target.attachToTarget reply", json.Unmarshal(attachRaw, &attached))
	return attached.SessionID
}

// openExtensionPopupTarget opens the real browser toolbar action popup via chrome.action.openPopup() from the
// extension's MV3 service worker with userGesture=true (preserving !sender.tab and the temporary activeTab grant),
// then attaches to the real popup target.
func openExtensionPopupTarget(t testing.TB, cdp *cdpClient, activePageSess string) (targetID, sessionID string) {
	t.Helper()
	if activePageSess != "" {
		_, _ = cdp.call("Page.bringToFront", nil, activePageSess)
	}
	swURL := "chrome-extension://" + expectedExtensionID + "/background.js"
	swID := findTargetByURL(t, cdp, "service_worker", swURL, 15*time.Second)
	swSess := attachTarget(t, cdp, swID)
	defer func() {
		_, _ = cdp.call("Target.detachFromTarget", map[string]any{"sessionId": swSess}, "")
	}()
	must(t, "open real browser action popup via chrome.action.openPopup()", cdp.evalJSON(swSess, `chrome.action.openPopup()`, nil))

	popupURL := "chrome-extension://" + expectedExtensionID + "/popup.html"
	popupID := findTargetByURL(t, cdp, "", popupURL, 15*time.Second)
	popupSess := attachTarget(t, cdp, popupID)
	return popupID, popupSess
}

func closeExtensionPopup(cdp *cdpClient, popupID, popupSess string) {
	_ = cdp.evalJSON(popupSess, `window.close()`, nil)
	_, _ = cdp.call("Target.detachFromTarget", map[string]any{"sessionId": popupSess}, "")
	_, _ = cdp.call("Target.closeTarget", map[string]any{"targetId": popupID}, "")
}

func navigateAndWaitComplete(t testing.TB, cdp *cdpClient, pageSession, targetURL string) {
	t.Helper()
	_, err := cdp.call("Page.enable", nil, pageSession)
	must(t, "enable CDP Page domain", err)
	_, err = cdp.call("Page.navigate", map[string]any{"url": targetURL}, pageSession)
	must(t, "navigate disposable browser to "+targetURL, err)
	deadline := time.Now().Add(15 * time.Second)
	for time.Now().Before(deadline) {
		var ready string
		_ = cdp.evalJSON(pageSession, `document.readyState`, &ready)
		if ready == "complete" {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("page %s did not reach document.readyState == complete", targetURL)
}

// J-011: drives a real disposable Chrome or Chromium Edge profile with the unpacked MV3 Ward extension against
// Lane G's signed dev build, proving zero page-load/popup-open injection, explicit user-gesture login fill without
// auto-submit, all nine required refusals (including same-origin reload/navigation after popup open, cross-origin
// redirect, iframe mismatch, wrong origin, subdomain mismatch, locked vault, missing host, active agent-session
// lockdown, and revoked scope), and zero secrets in extension storage or browser/host logs.
// rk-test: contract
func TestBrowserExtensionDisposableProfileGestureFillAndAllNineRefusals(t *testing.T) {
	needsJourneys(t)
	testrun.HoldLock(t, runLock, appID+":J-011")
	candidate := requireSignedDevCandidate(t)

	browserBin := strings.TrimSpace(os.Getenv(browserBinEnv))
	if browserBin == "" {
		t.Fatalf("BLOCKED: set %s to the Chrome or Chromium Edge executable path", browserBinEnv)
	}
	if info, err := os.Stat(browserBin); err != nil || !info.Mode().IsRegular() {
		t.Fatalf("BLOCKED: %s does not point to an executable browser binary: %v", browserBinEnv, err)
	}
	certPath := strings.TrimSpace(os.Getenv(extensionTLSCertEnv))
	keyPath := strings.TrimSpace(os.Getenv(extensionTLSKeyEnv))
	if certPath == "" || keyPath == "" {
		t.Fatalf("BLOCKED: set %s and %s to a locally-trusted TLS cert/key for *.ward.localhost (e.g. mkcert)", extensionTLSCertEnv, extensionTLSKeyEnv)
	}
	browserKind := strings.TrimSpace(os.Getenv(browserKindEnv))
	if browserKind == "" {
		browserKind = "chrome"
	}
	t.Logf("running J-011 on %s/%s (%s) with extension %s", runtime.GOOS, runtime.GOARCH, browserKind, expectedExtensionID)

	fixture := startDisposableHTTPSFixture(t, certPath, keyPath)
	loginOrigin := fixture.origin("login.ward.localhost")
	subOrigin := fixture.origin("sub.login.ward.localhost")
	otherOrigin := fixture.origin("other.ward.localhost")

	// Refusal 7 (missing host in disposable browser profile): launch a fresh profile with NO NativeMessagingHosts entry.
	func() {
		noHostProfile := t.TempDir()
		noHostLog := filepath.Join(t.TempDir(), "browser-no-host.log")
		child, cdp, waitLogs := launchDisposableChromium(t, browserBin, noHostProfile, candidate.distDir, noHostLog)
		defer stopDisposableBrowser(t, child, cdp, waitLogs)
		popupID, popupSess := openExtensionPopupTarget(t, cdp, "")
		waitForPopupText(t, cdp, popupSess, "Ward couldn’t confirm the browser is ready to fill")
		closeExtensionPopup(cdp, popupID, popupSess)
	}()

	// Start signed dev engine and seed synthetic vault + runtime canary login for login.ward.localhost.
	engine := startSignedDevEngine(t, candidate.enginePath)
	t.Cleanup(func() { engine.end(t) })

	vaultPW, kitText, itemID, wantUser, loginPW := seedSyntheticLogin(t, engine, loginOrigin)
	canaries := []*canary.Canary{canary.FromText(vaultPW), canary.FromText(kitText), loginPW}

	userDataDir := t.TempDir()
	browserLog := filepath.Join(t.TempDir(), "disposable-browser.log")
	unregister := writeDisposableNativeHostManifest(t, userDataDir, candidate.hostPath)
	defer unregister()

	child, cdp, waitLogs := launchDisposableChromium(t, browserBin, userDataDir, candidate.distDir, browserLog)
	var stopOnce sync.Once
	stopBrowser := func() {
		stopOnce.Do(func() {
			stopDisposableBrowser(t, child, cdp, waitLogs)
		})
	}
	defer stopBrowser()

	// Create the page target and navigate to the approved HTTPS login origin.
	pageRaw, err := cdp.call("Target.createTarget", map[string]any{"url": "about:blank"}, "")
	must(t, "create login page target", err)
	var pageTarget struct {
		TargetID string `json:"targetId"`
	}
	must(t, "parse page Target.createTarget", json.Unmarshal(pageRaw, &pageTarget))
	attachRaw, err := cdp.call("Target.attachToTarget", map[string]any{"targetId": pageTarget.TargetID, "flatten": true}, "")
	must(t, "attach to login page target", err)
	var pageAttach struct {
		SessionID string `json:"sessionId"`
	}
	must(t, "parse page Target.attachToTarget", json.Unmarshal(attachRaw, &pageAttach))
	pageSess := pageAttach.SessionID

	navigateAndWaitComplete(t, cdp, pageSess, loginOrigin+"/login")

	// Zero page-load injection proof: inputs are empty, zero DOM mutations, zero Ward nodes.
	before := readPageFormState(t, cdp, pageSess)
	if before.Username != "" || before.Password != "" || before.Mutations != 0 || before.WardNodes != 0 {
		t.Fatalf("Decision 3 violation: page mutated or filled on load (mutations=%d wardNodes=%d)", before.Mutations, before.WardNodes)
	}

	// Open trusted popup: still zero content-script injection before user clicks an item.
	popupID, popupSess := openExtensionPopupTarget(t, cdp, pageSess)
	waitForPopupText(t, cdp, popupSess, "Ward Extension QA Login")
	afterPopupOpen := readPageFormState(t, cdp, pageSess)
	if afterPopupOpen.Username != "" || afterPopupOpen.Password != "" || afterPopupOpen.Mutations != 0 {
		t.Fatal("Decision 3 violation: opening popup injected or filled before explicit item click")
	}

	// Explicit user-gesture login fill: click the matching login button in the popup.
	must(t, "click matching login item in popup", cdp.evalJSON(popupSess, `(() => {
		const btn = [...document.querySelectorAll("button")].find(b => b.textContent.includes("Ward Extension QA Login"));
		if (!btn) throw new Error("login button missing");
		btn.click();
		return true;
	})()`, nil))

	deadline := time.Now().Add(15 * time.Second)
	var filled pageFormState
	for time.Now().Before(deadline) {
		filled = readPageFormState(t, cdp, pageSess)
		if filled.Username == wantUser && filled.Password == loginPW.Text() {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}
	if filled.Username != wantUser || filled.Password != loginPW.Text() {
		t.Fatal("explicit user-gesture fill did not populate the approved HTTPS login form")
	}
	if filled.Submitted {
		t.Fatal("Decision 3 violation: explicit fill auto-submitted the form")
	}
	if filled.WardNodes != 0 {
		t.Fatal("Decision 3 violation: explicit fill injected visible page UI/banner nodes")
	}
	closeExtensionPopup(cdp, popupID, popupSess)

	// Refusal 4 (same-origin navigation / reload after popup open): documentId changes -> refused with "The page changed. Try again."
	navigateAndWaitComplete(t, cdp, pageSess, loginOrigin+"/login")
	stalePopupID, stalePopupSess := openExtensionPopupTarget(t, cdp, pageSess)
	waitForPopupText(t, cdp, stalePopupSess, "Ward Extension QA Login")
	// Reload same-origin page while popup remains open (issues a new Chromium documentId).
	navigateAndWaitComplete(t, cdp, pageSess, loginOrigin+"/login?reloaded=1")
	must(t, "click stale popup button after same-origin reload", cdp.evalJSON(stalePopupSess, `(() => {
		const btn = [...document.querySelectorAll("button")].find(b => b.textContent.includes("Ward Extension QA Login"));
		if (!btn) throw new Error("login button missing");
		btn.click();
		return true;
	})()`, nil))
	waitForPopupText(t, cdp, stalePopupSess, "The page changed. Try again.")
	if reloaded := readPageFormState(t, cdp, pageSess); reloaded.Username != "" || reloaded.Password != "" {
		t.Fatal("same-origin reload after popup open was filled despite changed documentId")
	}
	closeExtensionPopup(cdp, stalePopupID, stalePopupSess)

	// Refusals 1, 2, 3, 5 (wrong origin, subdomain mismatch, cross-origin redirect, iframe mismatch).
	for _, tc := range []struct {
		name string
		url  string
	}{
		{"wrong origin", otherOrigin + "/login"},
		{"subdomain mismatch", subOrigin + "/login"},
		{"cross-origin redirect", loginOrigin + "/redirect"},
		{"iframe mismatch", otherOrigin + "/frame"},
	} {
		navigateAndWaitComplete(t, cdp, pageSess, tc.url)
		pID, pSess := openExtensionPopupTarget(t, cdp, pageSess)
		waitForPopupText(t, cdp, pSess, "No saved login for this site.")
		closeExtensionPopup(cdp, pID, pSess)
	}

	// Refusal 6 (locked vault): popup reports appLocked and offers zero logins.
	navigateAndWaitComplete(t, cdp, pageSess, loginOrigin+"/login")
	engine.ok(t, "vault.lock", nil)
	lockedPopupID, lockedPopupSess := openExtensionPopupTarget(t, cdp, pageSess)
	waitForPopupText(t, cdp, lockedPopupSess, "Ward is locked. Unlock it in the app.")
	closeExtensionPopup(cdp, lockedPopupID, lockedPopupSess)
	engine.ok(t, "vault.unlock", map[string]any{"password": vaultPW, "secret_key": kitText})

	// Refusal 8 (active agent-session lockdown): popup reports agent lockdown and refuses fill.
	stopAgent := startActiveAgentLockdown(t, engine, candidate.mcpPath)
	agentPopupID, agentPopupSess := openExtensionPopupTarget(t, cdp, pageSess)
	waitForPopupText(t, cdp, agentPopupSess, "An agent is using this browser.")
	closeExtensionPopup(cdp, agentPopupID, agentPopupSess)
	stopAgent()

	// Refusal 9 (revoked scope): open popup while origin is approved, revoke origin binding in engine, then click fill.
	revokedPopupID, revokedPopupSess := openExtensionPopupTarget(t, cdp, pageSess)
	waitForPopupText(t, cdp, revokedPopupSess, "Ward Extension QA Login")
	current := engine.ok(t, "vault.get", map[string]any{"id": itemID})
	engine.ok(t, "vault.save", map[string]any{
		"id":                itemID,
		"collection":        fixtureText(t, current, "collection"),
		"kind":              "login",
		"title":             "Ward Extension QA Login (Scope Revoked)",
		"username":          wantUser,
		"origins":           []string{otherOrigin},
		"expected_revision": current["revision"],
		"secrets":           map[string]any{"password": loginPW.Text()},
	})
	must(t, "click popup button after scope revocation", cdp.evalJSON(revokedPopupSess, `(() => {
		const btn = [...document.querySelectorAll("button")].find(b => b.textContent.includes("Ward Extension QA Login"));
		if (!btn) throw new Error("login button missing");
		btn.click();
		return true;
	})()`, nil))
	waitForPopupText(t, cdp, revokedPopupSess, "That item is not for this site.")
	if afterRevoke := readPageFormState(t, cdp, pageSess); afterRevoke.Username != "" || afterRevoke.Password != "" {
		t.Fatal("form was filled after origin scope revocation")
	}
	closeExtensionPopup(cdp, revokedPopupID, revokedPopupSess)

	// Close browser cleanly, then scan the entire disposable browser profile (extension storage, IndexedDB, LevelDB,
	// Preferences) and browser log for all runtime secret canaries.
	stopBrowser()
	must(t, "scan disposable browser profile for secret canaries", canary.ScanSurface("disposable browser profile", userDataDir, canaries))
	must(t, "scan disposable browser log for secret canaries", canary.ScanSurface("disposable browser log", browserLog, canaries))
}
