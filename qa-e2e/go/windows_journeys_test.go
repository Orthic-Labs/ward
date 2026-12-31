// Windows-specific contract journeys (Lane C): Windows path isolation, Windows Hello status & fallback, single
// instance, autostart registry isolation, tray/shell runtime health, Windows concealed clipboard clearing (including
// exit clear), and Windows 11 passkey provider contract & registration readiness (>= 10.0.26100.6725).
//
// Cross-platform compilation: this file uses no platform-specific build tags or Win32 syscalls; every Windows-only
// journey skips cleanly at runtime when runtime.GOOS != "windows", so macOS and Linux `go vet` and `go test` stay
// green without conditional stubs.
package journeys

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/clipboard"
	"github.com/bogusyogi/rightkit/qa/go/proc"
	"github.com/bogusyogi/rightkit/qa/go/testrun"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

const (
	winRunRegKey     = `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
	winCurrentVerKey = `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion`
	winPasskeyCLSID  = "7c3e9a52-5b1d-4f0e-9a64-3d2b8e1f6c07"
	winMinBuildText  = "10.0.26100.6725"
	winProbeTimeout  = 20 * time.Second
)

func requireWindows(t testing.TB) {
	t.Helper()
	if runtime.GOOS != "windows" {
		t.Skipf("windows-only journey (host OS: %s)", runtime.GOOS)
	}
}

// meetsPasskeyPluginMinBuild reports whether Windows build `10.0.<build>.<ubr>` meets the Windows 11 24H2/25H2
// WebAuthn plugin authenticator floor (26100.6725 on 24H2, 26200.6725 on 25H2, or any later feature build).
func meetsPasskeyPluginMinBuild(build, ubr uint32) bool {
	if build > 26200 {
		return true
	}
	if build == 26200 {
		return ubr >= 6725
	}
	if build == 26100 {
		return ubr >= 6725
	}
	return false
}

// parseRegQueryValue extracts the data column for `valueName` from `reg query <key> /v <valueName>` stdout.
func parseRegQueryValue(output, valueName string) (string, bool) {
	for _, rawLine := range strings.Split(output, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 3 || !strings.EqualFold(fields[0], valueName) {
			continue
		}
		if !strings.HasPrefix(strings.ToUpper(fields[1]), "REG_") {
			continue
		}
		idx := strings.Index(line, fields[1])
		if idx < 0 {
			continue
		}
		value := strings.TrimSpace(line[idx+len(fields[1]):])
		return value, true
	}
	return "", false
}

// parseRegQueryUint32 parses a decimal (`REG_SZ` build number) or `0x`-hex (`REG_DWORD` UBR) registry value.
func parseRegQueryUint32(output, valueName string) (uint32, bool) {
	raw, ok := parseRegQueryValue(output, valueName)
	if !ok || raw == "" {
		return 0, false
	}
	n, err := strconv.ParseUint(raw, 0, 32)
	if err != nil {
		return 0, false
	}
	return uint32(n), true
}

// normalizeWinPath normalises separators and casing for Windows path containment checks (pure, OS-independent).
func normalizeWinPath(p string) string {
	clean := strings.ReplaceAll(strings.TrimSpace(p), "/", `\`)
	for strings.Contains(clean, `\\`) && !strings.HasPrefix(clean, `\\`) {
		clean = strings.ReplaceAll(clean, `\\`, `\`)
	}
	clean = strings.TrimRight(clean, `\`)
	return strings.ToLower(clean)
}

// windowsPathOverlaps reports whether `a` and `b` are equal or one is an ancestor of the other under Windows
// case-insensitive path rules.
func windowsPathOverlaps(a, b string) bool {
	na, nb := normalizeWinPath(a), normalizeWinPath(b)
	if na == "" || nb == "" {
		return false
	}
	if na == nb {
		return true
	}
	return strings.HasPrefix(na, nb+`\`) || strings.HasPrefix(nb, na+`\`)
}

// queryRegistryValue runs `reg query <key> /v <valueName>` and returns `(value, exists, err)`.
func queryRegistryValue(ctx context.Context, key, valueName string) (string, bool, error) {
	cmd := exec.CommandContext(ctx, "reg", "query", key, "/v", valueName)
	cmd.SysProcAttr = proc.PlainSysProcAttr()
	out, err := cmd.CombinedOutput()
	if err != nil {
		var exitErr *exec.ExitError
		if errors.As(err, &exitErr) && exitErr.ExitCode() == 1 {
			return "", false, nil
		}
		return "", false, err
	}
	val, ok := parseRegQueryValue(string(out), valueName)
	return val, ok, nil
}

// W-001: Windows paths isolation and Windows Hello status/fallback contract on the headless synthetic engine.
// rk-test: contract
func TestWindowsPathsAndHelloStatusFallback(t *testing.T) {
	needsJourneys(t)
	requireWindows(t)
	testrun.HoldLock(t, runLock, appID+":W-001")

	engine := devEngine(t)
	run := testrun.NewRun(t, runEnv)
	root := testrun.ProveFolder(t, engine, testerProof(t, run))
	realRoot := realDataRoot(t)

	if !filepath.IsAbs(root) {
		t.Fatalf("tester data root is not absolute: %q", root)
	}
	if windowsPathOverlaps(root, realRoot) {
		t.Fatalf("tester data root overlaps installed Windows data root")
	}
	wantSuffix := strings.ToLower(filepath.Join(devIdentity, run, dataDir))
	if !strings.HasSuffix(normalizeWinPath(root), normalizeWinPath(wantSuffix)) {
		t.Fatalf("tester data root %q does not end with expected isolated path %q", root, wantSuffix)
	}
	if localAppData := os.Getenv("LOCALAPPDATA"); localAppData != "" {
		if !windowsPathOverlaps(root, localAppData) {
			t.Fatalf("tester data root %q does not reside under LOCALAPPDATA %q", root, localAppData)
		}
	}

	s := startSyntheticSidecar(t, engine, root)
	defer s.end(t)

	status := s.ok(t, "vault.status", nil)
	if status["exists"] != false || status["unlocked"] != false {
		t.Fatalf("fresh Windows tester profile is not an empty locked vault: %v", status)
	}
	device := fixtureObject(t, status["device_unlock"], "device_unlock")
	if device["mechanism"] != "windows-hello" {
		t.Fatalf("expected Windows device_unlock mechanism windows-hello, got %v", device["mechanism"])
	}
	if device["less_protected"] != true {
		t.Fatalf("expected Windows device_unlock less_protected=true, got %v", device["less_protected"])
	}
	state, _ := device["state"].(string)
	switch state {
	case "available", "unsupported", "unavailable":
		t.Logf("Windows Hello status on fresh synthetic vault: state=%s mechanism=%v less_protected=%v", state, device["mechanism"], device["less_protected"])
	default:
		t.Fatalf("unexpected Windows Hello state on fresh synthetic vault: %q", state)
	}

	password := canary.New(canaryPrefix, "win-hello").Text()
	createEngineVault(t, s, devIdentity, password)
	vaultFile := filepath.Join(root, "vault", "vault.rkpv")
	info, err := os.Stat(vaultFile)
	must(t, "find synthetic vault under isolated Windows data root", err)
	if info.Size() == 0 {
		t.Fatal("synthetic Windows vault file is empty")
	}

	s.ok(t, "vault.lock", nil)
	lockedStatus := s.ok(t, "vault.status", nil)
	if lockedStatus["exists"] != true || lockedStatus["unlocked"] != false {
		t.Fatalf("vault did not report locked after vault.lock: %v", lockedStatus)
	}

	// Unenrolled Windows Hello unlock must fail closed and leave the vault locked.
	if _, code := s.call(t, "vault.unlock_device", nil); code == "" {
		t.Fatal("vault.unlock_device succeeded on an unenrolled Windows synthetic vault")
	}
	afterRefusal := s.ok(t, "vault.status", nil)
	if afterRefusal["unlocked"] != false {
		t.Fatal("vault unlocked after refused vault.unlock_device")
	}

	// The master password fallback must always succeed.
	s.ok(t, "vault.unlock", map[string]any{"password": password})
	unlocked := s.ok(t, "vault.status", nil)
	if unlocked["unlocked"] != true {
		t.Fatal("the master password fallback did not unlock the Windows vault")
	}
}

// W-002: Windows single instance forwarding, HKCU Run autostart isolation, tray/shell runtime health, and GUI paths.
// rk-test: contract
func TestWindowsSingleInstanceTrayAutostartAndShellPaths(t *testing.T) {
	needsJourneys(t)
	requireWindows(t)

	dev := startTester(t, "W-002")

	ctx, cancel := context.WithTimeout(context.Background(), winProbeTimeout)
	defer cancel()
	beforeWardRun, beforeWardHas, err := queryRegistryValue(ctx, winRunRegKey, "Ward")
	must(t, "read HKCU Run entry for Ward before launch", err)
	beforeDevRun, beforeDevHas, err := queryRegistryValue(ctx, winRunRegKey, devIdentity)
	must(t, "read HKCU Run entry for ward-dev before launch", err)

	s := dev.open(t, "W-002")
	enterMainView(t, s)

	platform, err := vaultscreen.TextOf(s, platformText)
	must(t, "read rendered platform string", err)
	if !strings.Contains(strings.ToLower(platform), "win") {
		t.Fatalf("rendered platform %q does not identify Windows", platform)
	}

	// Verify GUI artefacts live exclusively inside the isolated tester folder.
	for _, rel := range []string{receiptFile, settingsFile, "shell"} {
		if _, err := os.Stat(filepath.Join(dev.data, rel)); err != nil {
			t.Fatalf("expected Windows shell artefact %q under tester data root: %v", rel, err)
		}
	}

	// Single-instance check: launching a second copy of ward-dev.exe on the same WARD_DEV_RUN must forward to the
	// running primary and exit 0 rather than staying resident as a second primary.
	primaryPID := dev.config.AppPid(t)
	secondCtx, secondCancel := context.WithTimeout(context.Background(), winProbeTimeout)
	defer secondCancel()
	second := exec.CommandContext(secondCtx, dev.exe)
	second.SysProcAttr = proc.PlainSysProcAttr()
	// The dev entry starts only with the admission of the open session; what is tested comes after that.
	second.Env = append(os.Environ(),
		"RIGHTKIT_QA_CONTROL_TOKEN_FILE="+filepath.Join(dev.config.SuiteRoot, "runtime", "control-ward-owner", "session", "launch.token"),
		"RIGHTKIT_SUITE_ROOT="+dev.config.SuiteRoot)
	secondOut, secondErr := second.CombinedOutput()
	if secondCtx.Err() != nil {
		t.Fatalf("second ward-dev.exe did not exit promptly via single-instance handoff: %v", secondCtx.Err())
	}
	if secondErr != nil {
		t.Fatalf("second ward-dev.exe failed single-instance handoff (expected exit 0): %v (output: %s)", secondErr, strings.TrimSpace(string(secondOut)))
	}

	// Primary instance must remain healthy with the same PID and still supervise its engine.
	s.RequireHealth()
	s.NoCrash()
	if afterPID := dev.config.AppPid(t); primaryPID != "" && !strings.HasPrefix(primaryPID, "unavailable") && afterPID != primaryPID {
		t.Fatalf("primary app PID changed after second-instance launch: before=%s after=%s", primaryPID, afterPID)
	}
	s.Click(runDoctor)
	must(t, "supervised engine answered after second-instance handoff",
		vaultscreen.WaitUntil("doctor output to name ward-engine and ward-dev", ui, func() (bool, error) {
			text, err := vaultscreen.TextOf(s, doctorText)
			return strings.Contains(text, "ward-engine") && strings.Contains(text, devIdentity), err
		}))

	// Tray & shell health: confirm no tray/shell panic or error in the session log.
	// Note: src-tauri/src/lib.rs currently uses Shell::builder defaults (tray opt-in is owned by Lane B);
	// once .tray(TraySpec) is wired, extend this check to assert tray visibility/toggle as well.
	appLog := s.Log()
	if strings.Contains(strings.ToLower(appLog), "tray") && strings.Contains(strings.ToLower(appLog), "panic") {
		t.Fatal("app log recorded a tray panic")
	}
	t.Log("Windows shell single-instance handoff verified; tray opt-in pending Lane B src-tauri wiring")

	closed(t, s)

	// Autostart registry isolation: ward-dev must never alter installed Ward's HKCU Run value or register itself.
	afterCtx, afterCancel := context.WithTimeout(context.Background(), winProbeTimeout)
	defer afterCancel()
	afterWardRun, afterWardHas, err := queryRegistryValue(afterCtx, winRunRegKey, "Ward")
	must(t, "read HKCU Run entry for Ward after close", err)
	afterDevRun, afterDevHas, err := queryRegistryValue(afterCtx, winRunRegKey, devIdentity)
	must(t, "read HKCU Run entry for ward-dev after close", err)

	if afterWardHas != beforeWardHas || afterWardRun != beforeWardRun {
		t.Fatalf("ward-dev modified installed Ward autostart registry entry (before present=%t, after present=%t)", beforeWardHas, afterWardHas)
	}
	if afterDevHas != beforeDevHas || afterDevRun != beforeDevRun {
		t.Fatalf("ward-dev left an unexpected HKCU Run autostart entry (before present=%t, after present=%t)", beforeDevHas, afterDevHas)
	}
}

// W-003: Windows concealed clipboard clearing (30s auto-clear, preserving user text, and immediate clear on app exit).
// rk-test: contract
func TestWindowsConcealedClipboardClearingAndUserTextPreservation(t *testing.T) {
	needsJourneys(t)
	requireWindows(t)

	dev := startTester(t, "W-003")
	prior, err := clipboard.Save()
	must(t, "save the Windows clipboard", err)
	t.Cleanup(func() {
		if err := clipboard.Write(prior); err != nil {
			t.Errorf("put the clipboard's earlier text back: %v", err)
		}
	})
	must(t, "the Windows clipboard answers", clipboard.RoundTrip(clipboardProbe))

	s := dev.open(t, "W-003")
	passGate(t, s)
	dev.emptyVault(t, s)
	must(t, "create the synthetic vault", createVault(s, canary.New(canaryPrefix, "win-clip-vault").Text()))
	login := canary.New(canaryPrefix, "win-clip-login")
	must(t, "save the synthetic login",
		vault.SaveLogin(s, "Windows Clipboard Login", canary.New(canaryPrefix, "user").Text(), "https://canary.invalid", login.Text()))
	s.Click(itemRow)
	s.Wait(copyPassword, "present", ui)

	// 1. Timed clear after 30s when unchanged.
	pressed := copySecretInWindow(t, s, login.Text())
	for time.Since(pressed) < clearAfter-2*time.Second {
		held, err := clipboard.Read()
		must(t, "read Windows clipboard before timeout", err)
		if held != login.Text() && time.Since(pressed) < clearAfter {
			t.Fatalf("copied password disappeared early on Windows after %v", time.Since(pressed))
		}
		time.Sleep(time.Second)
	}
	must(t, "copied password cleared on Windows after 30s",
		vaultscreen.WaitUntil("an empty Windows clipboard", clearSlack, func() (bool, error) {
			held, err := clipboard.Read()
			if err == nil && held != "" && held != login.Text() {
				err = errors.New("clipboard holds unexpected text")
			}
			return held == "", err
		}))

	// 2. User-owned clipboard text is never cleared by the timer.
	pressed = copySecretInWindow(t, s, login.Text())
	must(t, "write user text to Windows clipboard", clipboard.Write(personText))
	if time.Since(pressed) >= clearAfter {
		t.Fatal("user clipboard write landed after timeout, so it proves nothing")
	}
	time.Sleep(time.Until(pressed.Add(clearAfter + clearSlack)))
	held, err := clipboard.Read()
	must(t, "read Windows clipboard after timeout", err)
	if held != personText {
		t.Fatal("Windows clipboard clear overwrote user-owned text")
	}

	// 3. Exit clear: closing the app while our copied secret is still on the clipboard must clear it.
	_ = copySecretInWindow(t, s, login.Text())
	// A lock would clear the clipboard before the exit does, so the exit alone closes the vault here.
	s.Wait(itemRow, "present", ui)
	closeAsItIs(t, s)
	must(t, "copied password cleared when Windows app closed",
		vaultscreen.WaitUntil("clipboard cleared on exit", 10*time.Second, func() (bool, error) {
			afterClose, err := clipboard.Read()
			return afterClose != login.Text(), err
		}))
}

// W-004: Windows 11 passkey provider contract (CLSID / min build / MSIX manifest agreement) and OS registration
// readiness check (>= 10.0.26100.6725). Non-interactive: never invokes `ward-passkey-provider.exe --status` because
// `rightkit-passkeys 0.2.5` displays a modal `MessageBoxW` for CLI subcommands.
// rk-test: contract
func TestWindows11PasskeyProviderContractAndRegistrationCheck(t *testing.T) {
	needsJourneys(t)
	requireWindows(t)

	root := repoRoot(t)
	libSrc, err := os.ReadFile(filepath.Join(root, "crates", "win-passkey", "src", "lib.rs"))
	must(t, "read crates/win-passkey/src/lib.rs", err)
	manifestSrc, err := os.ReadFile(filepath.Join(root, "packaging", "windows", "AppxManifest.xml"))
	must(t, "read packaging/windows/AppxManifest.xml", err)

	clsidMatch := regexp.MustCompile(`pub const CLSID_TEXT: &str = "([^"]+)"`).FindStringSubmatch(string(libSrc))
	if clsidMatch == nil || clsidMatch[1] != winPasskeyCLSID {
		t.Fatalf("crates/win-passkey/src/lib.rs CLSID_TEXT mismatch: got %v want %s", clsidMatch, winPasskeyCLSID)
	}
	minBuildMatch := regexp.MustCompile(`pub const MIN_WINDOWS_BUILD_TEXT: &str = "([^"]+)"`).FindStringSubmatch(string(libSrc))
	if minBuildMatch == nil || minBuildMatch[1] != winMinBuildText {
		t.Fatalf("crates/win-passkey/src/lib.rs MIN_WINDOWS_BUILD_TEXT mismatch: got %v want %s", minBuildMatch, winMinBuildText)
	}

	manifest := string(manifestSrc)
	for _, required := range []string{
		`Id="` + winPasskeyCLSID + `"`,
		`MaxVersionTested="` + winMinBuildText + `"`,
		`Executable="ward-passkey-provider.exe"`,
		`Arguments="-PluginActivated"`,
		`Name="runFullTrust"`,
	} {
		if !strings.Contains(manifest, required) {
			t.Fatalf("packaging/windows/AppxManifest.xml missing required token %q", required)
		}
	}
	if strings.Contains(manifest, `Category="windows.appExecutionAlias"`) {
		t.Fatalf("packaging/windows/AppxManifest.xml must not register windows.appExecutionAlias (S24)")
	}

	// Check host Windows 11 version (`CurrentBuildNumber` + `UBR`) and System32\webauthn.dll presence.
	ctx, cancel := context.WithTimeout(context.Background(), winProbeTimeout)
	defer cancel()
	buildCmd := exec.CommandContext(ctx, "reg", "query", winCurrentVerKey, "/v", "CurrentBuildNumber")
	buildCmd.SysProcAttr = proc.PlainSysProcAttr()
	buildOut, err := buildCmd.CombinedOutput()
	must(t, "query Windows CurrentBuildNumber", err)
	buildNum, ok := parseRegQueryUint32(string(buildOut), "CurrentBuildNumber")
	if !ok {
		t.Fatalf("could not parse CurrentBuildNumber from reg output: %q", string(buildOut))
	}

	ubrCmd := exec.CommandContext(ctx, "reg", "query", winCurrentVerKey, "/v", "UBR")
	ubrCmd.SysProcAttr = proc.PlainSysProcAttr()
	ubrOut, err := ubrCmd.CombinedOutput()
	must(t, "query Windows UBR", err)
	ubrNum, ok := parseRegQueryUint32(string(ubrOut), "UBR")
	if !ok {
		t.Fatalf("could not parse UBR from reg output: %q", string(ubrOut))
	}
	t.Logf("Windows host build: 10.0.%d.%d (passkey plugin floor: %s)", buildNum, ubrNum, winMinBuildText)

	systemRoot := os.Getenv("SystemRoot")
	if systemRoot == "" {
		systemRoot = `C:\Windows`
	}
	webauthnDLL := filepath.Join(systemRoot, "System32", "webauthn.dll")
	if _, err := os.Stat(webauthnDLL); err != nil {
		t.Fatalf("expected System32 webauthn.dll at %q: %v", webauthnDLL, err)
	}

	if !meetsPasskeyPluginMinBuild(buildNum, ubrNum) {
		t.Skipf("Windows build 10.0.%d.%d is below %s; Windows 11 passkey plugin authenticator API is unsupported on this host", buildNum, ubrNum, winMinBuildText)
	}

	// Check whether a signed Ward MSIX package is installed (non-interactive).
	psCtx, psCancel := context.WithTimeout(context.Background(), winProbeTimeout)
	defer psCancel()
	ps := exec.CommandContext(
		psCtx,
		"powershell",
		"-NoProfile",
		"-NonInteractive",
		"-Command",
		`Get-AppxPackage | Where-Object { $_.Name -like '*Ward*' } | Select-Object -ExpandProperty InstallLocation`,
	)
	ps.SysProcAttr = proc.PlainSysProcAttr()
	psOut, psErr := ps.CombinedOutput()
	if psErr != nil {
		t.Fatalf("query installed Ward MSIX package: %v (%s)", psErr, strings.TrimSpace(string(psOut)))
	}
	installLoc := strings.TrimSpace(string(psOut))
	if installLoc == "" {
		t.Skipf("UNPACKAGED: Windows 11 10.0.%d.%d meets >= %s and System32\\webauthn.dll is present, but no signed Ward MSIX package is installed yet (pending Lane G MSIX packaging); live WebAuthNPluginAddAuthenticator registration not run", buildNum, ubrNum, winMinBuildText)
	}

	// If a Ward MSIX is installed, verify its installed AppxManifest.xml declares our exact passkey CLSID.
	firstLoc := strings.TrimSpace(strings.Split(installLoc, "\n")[0])
	installedManifest, err := os.ReadFile(filepath.Join(firstLoc, "AppxManifest.xml"))
	must(t, "read installed Ward MSIX AppxManifest.xml", err)
	if !strings.Contains(strings.ToLower(string(installedManifest)), strings.ToLower(winPasskeyCLSID)) {
		t.Fatalf("installed Ward MSIX AppxManifest.xml does not declare passkey CLSID %s", winPasskeyCLSID)
	}
	if !strings.Contains(string(installedManifest), "-PluginActivated") {
		t.Fatal("installed Ward MSIX AppxManifest.xml does not declare -PluginActivated COM activation")
	}
}

// Pure unit test for Windows build threshold, registry output parsing, and case-insensitive Windows path overlap.
// rk-test: pure
func TestWindowsPasskeyBuildThresholdAndPathIsolationHelpers(t *testing.T) {
	for _, tc := range []struct {
		build, ubr uint32
		want       bool
	}{
		{22631, 9999, false},
		{26100, 0, false},
		{26100, 6724, false},
		{26100, 6725, true},
		{26100, 8524, true},
		{26200, 6724, false},
		{26200, 6725, true},
		{26300, 0, true},
	} {
		if got := meetsPasskeyPluginMinBuild(tc.build, tc.ubr); got != tc.want {
			t.Errorf("meetsPasskeyPluginMinBuild(%d, %d) = %t, want %t", tc.build, tc.ubr, got, tc.want)
		}
	}

	regOut := "\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\r\n" +
		"    CurrentBuildNumber    REG_SZ    26100\r\n" +
		"    UBR    REG_DWORD    0x1a45\r\n"
	if got, ok := parseRegQueryUint32(regOut, "CurrentBuildNumber"); !ok || got != 26100 {
		t.Errorf("parseRegQueryUint32(CurrentBuildNumber) = (%d, %t), want (26100, true)", got, ok)
	}
	if got, ok := parseRegQueryUint32(regOut, "UBR"); !ok || got != 6725 {
		t.Errorf("parseRegQueryUint32(UBR) = (%d, %t), want (6725, true)", got, ok)
	}

	if !windowsPathOverlaps(`C:\Users\Alice\AppData\Local\Ward\data`, `c:/users/alice/appdata/local/ward/data`) {
		t.Error("identical Windows paths with different casing/separators must overlap")
	}
	if !windowsPathOverlaps(`C:\Users\Alice\AppData\Local\Ward\data\vault`, `C:\Users\Alice\AppData\Local\ward\data`) {
		t.Error("child path under Windows data root must overlap")
	}
	if windowsPathOverlaps(`C:\Users\Alice\AppData\Local\ward-dev\run-1\data`, `C:\Users\Alice\AppData\Local\ward\data`) {
		t.Error("isolated ward-dev run folder must not overlap installed ward data root")
	}
}
