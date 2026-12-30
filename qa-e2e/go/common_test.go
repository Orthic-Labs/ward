// Ward journeys use ward-dev on a new synthetic profile only. Nothing reads, snapshots, restores, or
// launches the daily profile. Resolve the tester from Gate before executing it, then prove its engine identity and
// fresh run folder before touching any test data. Native window journeys use right-ctl qa.
//
// A run must be armed with WARD_QA_JOURNEYS=1 and have no test timeout.
package journeys

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"flag"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/disposable"
	"github.com/bogusyogi/rightkit/qa/go/gateoutput"
	suite "github.com/bogusyogi/rightkit/qa/go/journeys"
	"github.com/bogusyogi/rightkit/qa/go/legalgate"
	"github.com/bogusyogi/rightkit/qa/go/owner"
	"github.com/bogusyogi/rightkit/qa/go/rightctl"
	"github.com/bogusyogi/rightkit/qa/go/testrun"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

// engineLaunchEnv carries the launch secret to the engine.
const engineLaunchEnv = "RIGHTKIT_ENGINE_LAUNCH"

// journeysOn tells whether this run may start journeys: only the value 1 does.
func journeysOn() bool { return suite.Armed(journeysEnv) }

// needsJourneys is the first line of every test that starts an app or its engine.
func needsJourneys(t testing.TB) {
	t.Helper()
	suite.Gate(t, journeysEnv, "a journey drives the real app")
}

// TestMain refuses a test timeout before a journey touches anything. Without the switch no journey runs, so the harness
// test needs no flag.
func TestMain(m *testing.M) {
	flag.Parse()
	suite.RefuseTimeout(journeysEnv)
	os.Exit(m.Run())
}

const (
	ui = 30 * time.Second
	// appID is the app id the control service reports (rightkit_qa_host::builder("ward")).
	appID = "ward"
	root  = "#root"
	// dataDir is the folder under the app's data folder that holds its private data.
	dataDir = "data"
	// runLock is the lock every native journey of this app holds, one at a time on this machine.
	runLock = "ward-native-e2e.lock"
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

// qa-journeys sets cwd to the declared Go package folder. Gate's source paths can be trimmed, so runtime.Caller is
// not a filesystem path. Resolve the real checkout upward from the runner's working directory instead.
func repoRoot(t testing.TB) string {
	t.Helper()
	cwd, err := os.Getwd()
	must(t, "resolve the journey working directory", err)
	for dir := cwd; ; dir = filepath.Dir(dir) {
		if _, err := os.Stat(filepath.Join(dir, "rightkit-qa.toml")); err == nil {
			return dir
		}
		if parent := filepath.Dir(dir); parent == dir {
			break
		}
	}
	found, err := owner.AppRootFrom(cwd)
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
	devIdentity = "ward-dev"
	// runEnv names one run's data folder to the dev entry (crates/dev RUN_ENV).
	runEnv        = "WARD_DEV_RUN"
	journeysEnv   = "WARD_QA_JOURNEYS"
	rightCtlEnv   = "WARD_QA_RIGHT_CTL"
	evidenceEnv   = "WARD_QA_EVIDENCE"
	doctorTimeout = 60 * time.Second
)

// The tester executable runs as its own engine under --engine; proving any other file would say nothing about the one
// the journey then drives.
var doctor = []string{"--engine", "doctor"}

// devEngine uses the verified output of the current checkout's Gate build. In particular, neither the former
// RIGHTKIT_QA_ENGINE nor the former QA_DEV_UI_BINARY path can make this test launch an installed executable.
func devEngine(t testing.TB) string {
	t.Helper()
	root := repoRoot(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	head, err := exec.CommandContext(ctx, "git", "-C", root, "rev-parse", "--verify", "HEAD").Output()
	if err != nil {
		t.Fatalf("BLOCKED: resolve the QA source commit: %v", err)
	}
	commit := strings.TrimSpace(string(head))
	stored, err := exec.CommandContext(ctx, "gate", "stored", root, "--commit", commit, "--to", "build", "--workspace", devIdentity).Output()
	if err != nil {
		t.Fatalf("BLOCKED: read Gate's tester output: %v", err)
	}
	record, err := gateoutput.ParseRecord(bytes.NewReader(stored))
	if err != nil {
		t.Fatalf("BLOCKED: parse Gate's tester output: %v", err)
	}
	ref := devIdentity + "/release/" + devIdentity
	if runtime.GOOS == "windows" {
		ref += ".exe"
	}
	out, err := gateoutput.Resolve(record, commit, ref, func(p string) (io.ReadCloser, error) { return os.Open(p) })
	if err != nil || !out.Verified() {
		t.Fatalf("BLOCKED: build and retain the exact Ward tester with gate before this journey: %v", err)
	}
	return out.Path
}

func realDataRoot(t testing.TB) string {
	t.Helper()
	found, err := qaConfig(t).RealDataDir(dataDir)
	must(t, "resolve the installed app's data folder", err)
	return found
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
	testrun.HoldLock(t, runLock, appID+":"+journey)
	data := testrun.ProveFolder(t, exe, testerProof(t, testrun.NewRun(t, runEnv)))
	evidence := os.Getenv(evidenceEnv)
	if evidence == "" {
		var err error
		evidence, err = os.MkdirTemp("", "ward-qa-evidence-")
		must(t, "create the evidence folder", err)
		t.Logf("screenshots: %s", evidence)
	}
	return tester{exe: exe, data: data, config: rightctl.Config{App: appID, RightCtl: rightCtl, AppExe: exe, EvidenceRoot: evidence}}
}

// open is a hidden session on the dev entry, its window answering for this app and showing text.
func (d tester) open(t testing.TB, journey string) *rightctl.Session {
	t.Helper()
	s := rightctl.Open(t, d.config, journey)
	s.RequireHealth()
	s.WaitFor(map[string]any{"selector": root, "state": "text", "nonEmpty": true}, ui)
	return s
}

// enterMainView accepts the first-run agreement if the folder has none and waits for the main view. It reports whether
// the agreement was shown. It is this build's only first-run step, so accepting it ends the setup.
func enterMainView(t testing.TB, s *rightctl.Session) bool {
	t.Helper()
	s.WaitFor(map[string]any{
		"anyOf": []map[string]any{{"selector": legalAgree}, {"selector": platformText}},
		"state": "present",
	}, ui)
	shown := len(s.Texts(legal.Screen)) != 0
	if shown {
		legalgate.Accept(t, s, legal, ui)
	}
	s.Wait(platformText, "present", ui)
	return shown
}

// passGate reaches the vault's page, past the first-run agreement when the folder has none.
func passGate(t testing.TB, s *rightctl.Session) {
	t.Helper()
	t.Logf("first-run agreement shown: %t", enterMainView(t, s))
}

// launchSecret is what the program that starts the engine hands it: 32 random bytes, new for every start.
func launchSecret(t testing.TB) string {
	t.Helper()
	random := make([]byte, 32)
	_, err := rand.Read(random)
	must(t, "make the engine's launch secret", err)
	return base64.StdEncoding.EncodeToString(random)
}

// emptyVault ends a journey that creates a vault unless the window offers to create one. Nothing here removes a vault.
func (d tester) emptyVault(t testing.TB, s *rightctl.Session) {
	t.Helper()
	vaultscreen.RequireNoVault(t, s, unlockPassword, unlockConfirm, lockEnabled, d.data, ui)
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
