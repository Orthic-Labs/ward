// RightPass's native journeys, in two kinds.
//
// J-002 and J-003 drive the installed, signed app through the owner door of its rightkit-control service, on the owner's
// real data under a snapshot and restore (rightkit qa/go/owner): packaging matters in them.
//
// J-004, J-005, P46 and J-006 are about the dev entry, rightpass-dev, through `right-ctl qa` (rightkit qa/go/rightctl).
// Each journey names a new data folder for it (RIGHTPASS_DEV_RUN), and before anything is typed its engine must report
// the tester identity and that folder, apart from the owner's. Around the session a journey holds the run lock the owner
// door takes, with the installed app closed, and afterwards it shows that no tester process is left and that the owner's
// data did not change; it restores nothing there. The run folders are never deleted, and all tester vaults share one key
// store entry, so an older one asks for its Secret Key: remove `rightpass-dev/run-*` by hand. They only look and act as a person would: DOM, accessibility, screenshot, pointer and
// keys, no script and no private command.
//
// The test binary runs without a timeout (-test.timeout=0), or not at all: a killed binary closes no session and restores
// nothing, the clipboard included, and `go test` kills after ten minutes by default.
//
// No journey starts by itself: without RIGHTPASS_QA_JOURNEYS=1 each one is reported as skipped, and only the harness test
// runs.
//
// The test operator sets RIGHTPASS_QA_DEV_UI_BINARY (rightpass-dev), RIGHTPASS_QA_RIGHT_CTL (right-ctl) and, to keep the
// screenshots, RIGHTPASS_QA_EVIDENCE (a folder).
package journeys

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/disposable"
	"github.com/bogusyogi/rightkit/qa/go/legalgate"
	"github.com/bogusyogi/rightkit/qa/go/owner"
	"github.com/bogusyogi/rightkit/qa/go/rightctl"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

// journeysOn tells whether this run may start journeys: only the value 1 does.
func journeysOn() bool { return os.Getenv(journeysEnv) == "1" }

// needsJourneys is the first line of every test that starts an app or its engine.
func needsJourneys(t testing.TB) {
	t.Helper()
	if !journeysOn() {
		t.Skipf("a journey drives the real app: set %s=1 to run it", journeysEnv)
	}
}

// TestMain refuses a test timeout before a journey touches anything. Without the switch no journey runs, so the harness
// test needs no flag.
func TestMain(m *testing.M) {
	flag.Parse()
	timeout := flag.Lookup("test.timeout")
	if journeysOn() && (timeout == nil || timeout.Value.String() != "0s") {
		fmt.Fprintln(os.Stderr, "BLOCKED: run these journeys with -test.timeout=0 (go test -timeout=0). A test binary "+
			"killed by its timeout closes no session and restores neither the owner's data nor the clipboard. "+
			"Nothing was touched.")
		os.Exit(1)
	}
	os.Exit(m.Run())
}

const (
	ui = 30 * time.Second
	// appID is the app id the control service reports (rightkit_control::builder("rightpass")).
	appID = "rightpass"
	root  = "#root"
	// dataDir is the folder under the app's data folder that holds its private data.
	dataDir = "data"
	// runLock is the lock every native journey of this app holds, one at a time on this machine.
	runLock = "rightpass-native-e2e.lock"
)

const (
	legalScreen = `[data-testid="onboarding-legal"]`
	legalAgree  = `[data-testid="onboarding-legal"] .rk-legal-gate__agree`
)

var legal = legalgate.Gate{
	Screen: legalScreen,
	// The eligibility choice, then the agreement box.
	Boxes: []string{
		`input[name="rk-legal-gate-eligibility"][value="individual"]`,
		`.rk-legal-gate__checkbox-row input`,
	},
	Agree: legalAgree,
}

const (
	setupFinish  = `[data-testid="onboarding"] footer button:last-child`
	platformText = `[data-testid="platform"]`
	runDoctor    = `[data-testid="run-doctor"]`
	doctorText   = `[data-testid="doctor"]`
)

const (
	unlockPassword = `[data-testid="unlock-password"]`
	unlockConfirm  = `[data-testid="unlock-confirm"]`
	unlockSubmit   = `[data-testid="unlock-submit"]`
	unlockError    = `[data-testid="unlock-error"]`
	// The lock button is always drawn; it is enabled only while the vault is open.
	lockButton  = `[data-testid="lock"]`
	lockEnabled = `[data-testid="lock"]:not([disabled])`
	vaultSearch = `[data-testid="vault-search"]`
	itemRow     = `[data-testid="item-row"]`
	// The sidebar buttons carry the destination's id in data-nav-id.
	navAll = `button[data-nav-id="all"]`
	// itemCount is the item count of the main view, as the window words it.
	itemCount = `[data-testid="item-count"]`
)

// canaryPrefix is the first word of every run-time secret canary.
const canaryPrefix = "rpqa"

var vault = vaultscreen.Screen{
	UnlockPassword:        unlockPassword,
	UnlockConfirm:         unlockConfirm,
	UnlockSubmit:          unlockSubmit,
	RecoveryKey:           `[data-testid="secret-key"]`,
	RecoveryDone:          `[data-testid="kit-done"]`,
	Lock:                  lockButton,
	NewItem:               `[data-testid="new-item"]`,
	ItemForm:              `[data-testid="item-form"]`,
	ItemTemplate:          `[data-testid="item-template"]`,
	ItemTitle:             `[data-testid="item-title"]`,
	ItemUsername:          `[data-testid="item-username"]`,
	ItemOrigins:           `[data-testid="item-origins"]`,
	ItemPassword:          `[data-testid="secret-input-password"]`,
	ItemSave:              `[data-testid="item-save"]`,
	ImportNav:             `button[data-nav-id="migration"]`,
	ImportView:            `[data-testid="migration-view"]`,
	ImportFormat:          `[data-testid="import-format"]`,
	ImportFormatLabel:     "Chrome (CSV)",
	ImportPath:            `[data-testid="import-path"]`,
	ImportCollection:      `[data-testid="import-collection"]`,
	ImportCollectionLabel: "Personal",
	ImportPreview:         `[data-testid="import-preview"]`,
	ImportCommit:          `[data-testid="import-commit"]`,
	ImportPlan:            `[data-testid="import-plan"]`,
	ImportPlanMessage:     `[data-testid="import-plan"] [data-testid="import-message"]`,
	ImportDone:            `[data-testid="import-done"]`,
	ImportDoneMessage:     `[data-testid="import-done"] [data-testid="import-message"]`,
	ReadyNotice:           "{count} items ready",
	ImportedNotice:        "Imported {count} items",
	// The synthetic set is ten thousand rows.
	ImportTimeout: 15 * time.Minute,
}

// must ends the journey with the step's name when err is not nil. Deferred stops and restores still run.
func must(t testing.TB, what string, err error) {
	t.Helper()
	if err != nil {
		t.Fatalf("%s: %v", what, err)
	}
}

// repoRoot is two folders above this file's folder, as the path was at compile time.
func repoRoot(t testing.TB) string {
	t.Helper()
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("the journeys' source folder is unknown")
	}
	found, err := owner.AppRootFrom(filepath.Dir(filepath.Dir(file)))
	must(t, "resolve the app's root", err)
	return found
}

func qaConfig(t testing.TB) owner.QaConfig {
	t.Helper()
	config, err := owner.LoadQaConfig(filepath.Join(repoRoot(t), "rightkit-qa.toml"))
	must(t, "load the QA config", err)
	return config
}

const (
	// devIdentity is the identity the dev entry's engine reports, and the name of the tester's folder.
	devIdentity = "rightpass-dev"
	// runEnv names one run's data folder to the dev entry (crates/dev RUN_ENV).
	runEnv         = "RIGHTPASS_DEV_RUN"
	journeysEnv    = "RIGHTPASS_QA_JOURNEYS"
	devUIBinaryEnv = "RIGHTPASS_QA_DEV_UI_BINARY"
	rightCtlEnv    = "RIGHTPASS_QA_RIGHT_CTL"
	evidenceEnv    = "RIGHTPASS_QA_EVIDENCE"
	doctorTimeout  = 60 * time.Second
)

// The tester executable runs as its own engine under --engine; proving any other file would say nothing about the one
// the journey then drives.
var doctor = []string{"--engine", "doctor"}

// devUIBinary is the tester build's executable, from the test operator's environment. Refused when it is the installed
// app.
func devUIBinary(t testing.TB) string {
	t.Helper()
	binary, err := owner.TesterBinary(qaConfig(t), devUIBinaryEnv, os.Getenv(devUIBinaryEnv))
	must(t, "resolve the tester build", err)
	return binary
}

// devEngine is the tester executable with its links resolved.
func devEngine(t testing.TB) string {
	t.Helper()
	engine, err := filepath.EvalSymlinks(devUIBinary(t))
	must(t, "resolve the tester engine", err)
	engine, err = filepath.Abs(engine)
	must(t, "resolve the tester engine", err)
	return engine
}

func realDataRoot(t testing.TB) string {
	t.Helper()
	found, err := qaConfig(t).RealDataDir(dataDir)
	must(t, "resolve the installed app's data folder", err)
	return found
}

// newRun names a new data folder to the dev entry and returns the name. Every process the test starts inherits it, so a
// close and a second open stay on the same folder.
func newRun(t *testing.T) string {
	t.Helper()
	run := fmt.Sprintf("run-%x-%d", time.Now().UnixNano(), os.Getpid())
	t.Setenv(runEnv, run)
	return run
}

func testerProof(t testing.TB, run string) disposable.TesterProof {
	t.Helper()
	return disposable.TesterProof{
		Identity:     devIdentity,
		Folder:       run,
		DoctorArgs:   doctor,
		RealDataRoot: realDataRoot(t),
		Timeout:      doctorTimeout,
	}
}

// proveFolder is the data folder the tester engine serves for this run: `<tester root>/<run>/data`.
func proveFolder(t testing.TB, exe, run string) string {
	t.Helper()
	data, err := disposable.ProveTester(t, exe, testerProof(t, run))
	must(t, "prove the tester build", err)
	if filepath.Base(filepath.Dir(filepath.Dir(data))) != devIdentity {
		t.Fatalf("BLOCKED: the run's data folder %s is not under the tester's own folder; nothing was typed", data)
	}
	return data
}

// holdRunLock waits for the lock every native journey of this app holds, and keeps it until the test ends.
func holdRunLock(t testing.TB, journey string) {
	t.Helper()
	lock, err := owner.AcquireRunLock(filepath.Join(os.TempDir(), runLock), appID+":"+journey, owner.LockOptions{
		Timeout: 60 * time.Minute, Stale: owner.DefaultLockOptions().Stale, Poll: owner.DefaultLockOptions().Poll})
	must(t, "take the run lock", err)
	t.Cleanup(lock.Release)
}

// guard holds, around a tester session: the run lock, and after the session closed the checks that no tester process is
// left and that the owner's data did not change. A tester session never writes that data, so nothing is restored: a
// restore could only undo what the owner saved meanwhile. It is called before the session opens, so its cleanups run after
// the close: the checks, then the lock's release. The close itself fails on a process the app started that is still
// running; the check by name here also sees the engine of an app that crashed before the close, which the close cannot.
func guard(t testing.TB, journey, exe string) {
	t.Helper()
	holdRunLock(t, journey)

	name := []string{filepath.Base(exe)}
	left, err := owner.RunningProcesses(name)
	must(t, "list the processes", err)
	if len(left) > 0 {
		t.Fatalf("BLOCKED: the tester build is already running (%s); quit it first", strings.Join(left, ", "))
	}

	config := qaConfig(t)
	snapshot, err := config.RequireSnapshot()
	must(t, "read [snapshot]", err)
	open, err := owner.RunningProcesses(snapshot.ProcessNames)
	must(t, "list the installed app's processes", err)
	if len(open) > 0 {
		t.Fatalf("BLOCKED: the installed app is running (%s), so a change of its data would prove nothing", strings.Join(open, ", "))
	}

	before, err := config.ReadDataState()
	must(t, "read the owner's data before the session", err)
	t.Cleanup(func() {
		err := vaultscreen.WaitUntil("no process of the tester build", 10*time.Second, func() (bool, error) {
			left, err := owner.RunningProcesses(name)
			if err == nil && len(left) > 0 {
				err = fmt.Errorf("still running: %s", strings.Join(left, ", "))
			}
			return err == nil, err
		})
		if err != nil {
			t.Errorf("after the close: %v", err)
		}
		after, err := config.ReadDataState()
		if err != nil {
			t.Errorf("read the owner's data after the session: %v", err)
			return
		}
		if changed := before.Changed(after); len(changed) > 0 {
			t.Errorf("the owner's data changed during the journey, by it or by the installed app if it was opened meanwhile:\n%s", strings.Join(changed, "\n"))
		}
	})
}

// tester is the dev entry, proved: its executable and the data folder its engine serves.
type tester struct {
	exe    string
	data   string
	config rightctl.Config
}

// startTester runs before any session opens: the guards, a new data folder and the proof of it, so nothing is typed
// before the identity and the folder are known.
func startTester(t *testing.T, journey string) tester {
	t.Helper()
	exe := devEngine(t)
	rightCtl := os.Getenv(rightCtlEnv)
	if rightCtl == "" {
		t.Fatalf("BLOCKED: set %s to the right-ctl executable", rightCtlEnv)
	}
	guard(t, journey, exe)
	data := proveFolder(t, exe, newRun(t))
	evidence := os.Getenv(evidenceEnv)
	if evidence == "" {
		var err error
		evidence, err = os.MkdirTemp("", "rightpass-qa-evidence-")
		must(t, "create the evidence folder", err)
		t.Logf("screenshots: %s", evidence)
	}
	return tester{exe: exe, data: data, config: rightctl.Config{App: appID, RightCtl: rightCtl, AppExe: exe, EvidenceRoot: evidence}}
}

// open is a hidden session on the dev entry, its window answering for this app and showing text.
func (d tester) open(t testing.TB, journey string) *rightctl.Session {
	t.Helper()
	s := rightctl.Open(t, d.config, journey)
	healthy(t, s)
	s.WaitFor(map[string]any{"selector": root, "state": "text", "nonEmpty": true}, ui)
	return s
}

// healthy is the control service answering in an owner session, for this app.
func healthy(t testing.TB, s *rightctl.Session) {
	t.Helper()
	answer, err := s.Do("health", nil)
	must(t, "the control service reports health", err)
	var health struct {
		App          string `json:"app"`
		OwnerSession bool   `json:"ownerSession"`
	}
	must(t, "read the health answer", json.Unmarshal(answer, &health))
	if !health.OwnerSession {
		t.Fatal("the control service did not report an owner session")
	}
	if health.App != appID {
		t.Fatalf("the control service answers for `%s`, not `%s`", health.App, appID)
	}
}

// passGate accepts the first-run agreement when the folder has none, once the gate or the vault is on the page.
func passGate(t testing.TB, s *rightctl.Session) {
	t.Helper()
	s.WaitFor(map[string]any{
		"anyOf": []map[string]any{{"selector": legalAgree}, {"selector": unlockPassword}, {"selector": lockEnabled}},
		"state": "present",
	}, ui)
	t.Logf("first-run agreement shown: %t", legalgate.AcceptIfShown(t, s, legal, setupFinish, ui))
}

// emptyVault ends a journey that creates a vault unless the window offers to create one. Nothing here removes a vault.
func (d tester) emptyVault(t testing.TB, s *rightctl.Session) {
	t.Helper()
	// The create form and a locked vault both show the password field; an open vault enables the lock button.
	s.WaitFor(map[string]any{
		"anyOf": []map[string]any{{"selector": unlockPassword}, {"selector": lockEnabled}},
		"state": "present",
	}, ui)
	offered, err := vaultscreen.Count(s, unlockConfirm)
	must(t, "read the vault's form", err)
	if offered == 0 {
		t.Fatalf("BLOCKED: the run's new data folder %s already holds a vault", d.data)
	}
}

// closed closes the session, which stops the app, and ends the journey if the close or its restore failed.
func closed(t testing.TB, s *rightctl.Session) {
	t.Helper()
	// Close reports its own failures on the test.
	s.Close()
	if t.Failed() {
		t.FailNow()
	}
}
