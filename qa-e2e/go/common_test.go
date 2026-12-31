// Ward journeys use ward-dev on a new synthetic profile only. Nothing reads, snapshots, restores, or
// launches the daily profile. Resolve the tester from Gate before executing it, then prove its engine identity and
// fresh run folder before touching any test data. Native window journeys use right-ctl qa, one isolated managed session
// for each test program (rightctl.Suite): nothing of the owner's is copied or restored, and the installed app's data
// is only compared.
//
// A run must be armed with WARD_QA_JOURNEYS=1 and have no test timeout.
package journeys

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"flag"
	"fmt"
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
	"github.com/bogusyogi/rightkit/qa/go/proc"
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

// desktopRun is what every window journey of this program shares: the managed session and the tester's own root.
type desktopRun struct {
	shared     *rightctl.Suite
	config     rightctl.Config
	testerRoot string
}

// desktop is nil without right-ctl, so the engine journeys run alone; desktopErr says why it could not be made.
var (
	desktop    *desktopRun
	desktopErr string
)

// atStart takes a failed step of TestMain, which has no test of its own, so the checks a journey uses serve there too.
type atStart struct {
	testing.TB
	said string
}

func (a *atStart) Helper() {}

func (a *atStart) Fatalf(format string, args ...any) {
	a.said = fmt.Sprintf(format, args...)
	runtime.Goexit()
}

// TestMain refuses a test timeout before a journey touches anything. Without the switch no journey runs, so the harness
// test needs no flag.
func TestMain(m *testing.M) {
	flag.Parse()
	suite.RefuseTimeout(journeysEnv)
	if !journeysOn() || os.Getenv(rightCtlEnv) == "" {
		os.Exit(m.Run())
	}
	start := &atStart{}
	done := make(chan struct{})
	go func() {
		defer close(done)
		desktop = newDesktop(start)
	}()
	<-done
	if desktop == nil {
		desktopErr = start.said
		os.Exit(m.Run())
	}
	code := desktop.shared.Run(m)
	// A failed run keeps its suite folder: the session's log and journals are in it.
	if code == 0 {
		_ = os.RemoveAll(desktop.config.SuiteRoot)
	}
	os.Exit(code)
}

// newDesktop names the tester, the data that must stay as it was (the installed app's) and the only places the tester
// may write: its own root and a new private suite folder.
func newDesktop(t testing.TB) *desktopRun {
	t.Helper()
	exe := devEngine(t)
	realData := realDataRoot(t)
	testerRoot := filepath.Dir(testerDataFolder(t, exe))
	// A short path: the app's local sockets go in the suite folder.
	scratch := os.TempDir()
	workspace := "/Volumes/D/scratch"
	if runtime.GOOS == "windows" {
		workspace = `D:\scratch`
	}
	if info, err := os.Stat(workspace); err == nil && info.IsDir() {
		scratch = workspace
	}
	suiteDir, err := os.MkdirTemp(scratch, "wq")
	must(t, "create the suite folder", err)
	suiteDir, err = filepath.EvalSymlinks(suiteDir)
	must(t, "resolve the suite folder", err)
	evidence := os.Getenv(evidenceEnv)
	if evidence == "" {
		evidence, err = os.MkdirTemp("", "ward-qa-evidence-")
		must(t, "create the evidence folder", err)
	}
	config := rightctl.Config{
		App: appID, RightCtl: os.Getenv(rightCtlEnv), AppExe: exe, EvidenceRoot: evidence, SuiteRoot: suiteDir,
		Isolation: &rightctl.Isolation{
			// The installed app's folder is also the one beside the tester's root.
			OwnerRoots:   []string{realData, filepath.Join(filepath.Dir(testerRoot), appID, dataDir)},
			ScratchRoots: []string{testerRoot, suiteDir},
		},
	}
	return &desktopRun{shared: rightctl.NewSuite(config), config: config, testerRoot: testerRoot}
}

// testerDataFolder is the data folder the dev entry's engine reports when no run is named: <tester root>/data.
func testerDataFolder(t testing.TB, exe string) string {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), doctorTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe, doctor...)
	cmd.SysProcAttr = proc.PlainSysProcAttr()
	out, err := cmd.Output()
	must(t, "ask the tester's engine for its folder", err)
	var reply struct {
		Identity string `json:"identity"`
		AppData  string `json:"app_data"`
	}
	must(t, "read the tester engine's answer", json.Unmarshal(out, &reply))
	if reply.Identity != devIdentity || !filepath.IsAbs(reply.AppData) {
		t.Fatalf("BLOCKED: the tester's engine did not report its identity and folder")
	}
	return reply.AppData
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
	// newItem is in the title bar only while a list of items is on screen.
	newItem = `[data-testid="new-item"]`
	// Settings holds Import and export, and Recovery and backup, as sections.
	navSettings   = `button[data-nav-id="settings"]`
	settingsPanel = `[data-testid="settings-panel"]`
)

// settingsSection is the button of one section of Settings.
func settingsSection(id string) string { return `button[data-section-id="` + id + `"]` }

// canaryPrefix is the first word of every run-time secret canary.
const canaryPrefix = "rpqa"

var vault = vaultscreen.Screen{
	UnlockPassword: unlockPassword,
	UnlockConfirm:  unlockConfirm,
	UnlockSubmit:   unlockSubmit,
	Lock:           lockButton,
	NewItem:        newItem,
	ItemForm:       `[data-testid="item-form"]`,
	ItemTemplate:   `[data-testid="item-template"]`,
	ItemTitle:      `[data-testid="item-title"]`,
	ItemUsername:   `[data-testid="item-username"]`,
	ItemOrigins:    `[data-testid="item-origins"]`,
	ItemPassword:   `[data-testid="secret-input-password"]`,
	ItemSave:       `[data-testid="item-save"]`,
	// Import is a section of Settings: openSettings shows the panel first.
	ImportNav:             `button[data-section-id="migration"]`,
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
	if os.Getenv(rightCtlEnv) == "" {
		t.Fatalf("BLOCKED: set %s to the right-ctl executable", rightCtlEnv)
	}
	if desktop == nil {
		t.Fatalf("BLOCKED: prepare the tester session: %s", desktopErr)
	}
	testrun.HoldLock(t, runLock, appID+":"+journey)
	t.Logf("screenshots: %s", desktop.config.EvidenceRoot)
	return newRunFolder(t)
}

// newRunFolder names a new run and proves its folder. The app takes it at its next start.
func newRunFolder(t *testing.T) tester {
	t.Helper()
	exe := desktop.config.AppExe
	data := testrun.ProveFolder(t, exe, testerProof(t, testrun.NewRun(t, runEnv)))
	// Outside the tester's root the session's comparison of the owner's data would not cover what the app writes.
	want, err := os.Stat(desktop.testerRoot)
	must(t, "read the tester's root", err)
	got, err := os.Stat(filepath.Dir(filepath.Dir(data)))
	must(t, "read the run's root", err)
	if !os.SameFile(want, got) {
		t.Fatalf("BLOCKED: the run's data folder is not under the tester root the session was made for")
	}
	return tester{exe: exe, data: data, config: desktop.config}
}

// open is the managed session's window, hidden, answering for this app and showing text.
func (d tester) open(t testing.TB, journey string) *rightctl.Session {
	t.Helper()
	s, _ := desktop.shared.Session(t, journey)
	answering(t, s)
	return s
}

func answering(t testing.TB, s *rightctl.Session) {
	t.Helper()
	s.RequireHealth()
	s.WaitFor(map[string]any{"selector": root, "state": "text", "nonEmpty": true}, ui)
	staysBehind(t)
	if s.WindowShown() {
		t.Fatal("the tester showed its window on the person's screen")
	}
}

// staysBehind fails the run when the tester is the app in front: it works behind the person at this computer.
func staysBehind(t testing.TB) {
	t.Helper()
	if runtime.GOOS != "darwin" {
		return
	}
	front, err := exec.Command("lsappinfo", "front").Output()
	must(t, "ask which app is in front", err)
	name, err := exec.Command("lsappinfo", "info", "-only", "name", strings.TrimSpace(string(front))).Output()
	must(t, "read the name of the app in front", err)
	if strings.Contains(strings.ToLower(string(name)), "ward-dev") {
		t.Fatalf("the tester came to the front of the person's screen: %s", name)
	}
}

// restart quits the app and starts it again on the run folder the environment names now.
func restart(t testing.TB, s *rightctl.Session) {
	t.Helper()
	s.Restart()
	answering(t, s)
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

// typeSecret types into the field at css and returns once the whole text is in it.
func typeSecret(s *rightctl.Session, css, secret string) error {
	return vaultscreen.TypeSecretWhole(s, css, secret, ui)
}

// createVault makes the vault from a master password alone and waits for the open vault's list.
func createVault(s *rightctl.Session, password string) error {
	s.Wait(unlockPassword, "present", ui)
	if err := typeSecret(s, unlockPassword, password); err != nil {
		return err
	}
	if err := typeSecret(s, unlockConfirm, password); err != nil {
		return err
	}
	s.Wait(unlockSubmit, "enabled", ui)
	s.Click(unlockSubmit)
	s.Wait(unlockPassword, "absent", ui)
	s.Wait(newItem, "present", ui)
	s.Wait(lockEnabled, "present", ui)
	return nil
}

// openSettings shows Settings; section, when named, is the one to show in it.
func openSettings(s *rightctl.Session, section string) {
	s.Click(navSettings)
	s.Wait(settingsPanel, "present", ui)
	if section != "" {
		s.Click(settingsSection(section))
	}
}

// emptyVault ends a journey that creates a vault unless the window offers to create one. Nothing here removes a vault.
func (d tester) emptyVault(t testing.TB, s *rightctl.Session) {
	t.Helper()
	vaultscreen.RequireNoVault(t, s, unlockPassword, unlockConfirm, lockEnabled, d.data, ui)
}

// closed locks the vault, reads back that none is open, records that as the run's baseline and closes the session.
func closed(t testing.TB, s *rightctl.Session) {
	t.Helper()
	if s.Count(lockEnabled) > 0 {
		s.Click(lockButton)
	}
	s.Wait(lockEnabled, "absent", ui)
	closeAsItIs(t, s)
}

// closeAsItIs records the baseline the caller has just read back and closes the session, which stops the app. It ends
// the journey if the close or the comparison of the owner's data failed.
func closeAsItIs(t testing.TB, s *rightctl.Session) {
	t.Helper()
	if !t.Failed() {
		s.BaselineVerified()
	}
	// Close reports its own failures on the test.
	s.Close()
	if t.Failed() {
		t.FailNow()
	}
}

// pickOption chooses label in the native select at css: a click opens it and the typed label moves to the option. On Windows
// the open list keeps the choice to itself until Return.
func pickOption(t testing.TB, s *rightctl.Session, css, label string) {
	t.Helper()
	s.Click(css)
	s.Write(label)
	if runtime.GOOS == "windows" {
		must(t, "take the chosen option", vaultscreen.Press(s, "return"))
	}
	s.WaitFor(map[string]any{"selector": css + " option:checked", "state": "text", "equals": label}, ui)
}
