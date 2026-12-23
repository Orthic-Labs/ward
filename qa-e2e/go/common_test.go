// RightPass's native journeys. Every journey drives the app through the owner door of its rightkit-control service
// (ADR-0005): eyes (DOM, accessibility, screenshot) and hands (pointer, keys) only, no script and no private command.
// State the window cannot show is read from the app's data folder, which the snapshot covers and restores.
package journeys

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/appdriver"
	"github.com/bogusyogi/rightkit/qa/go/disposable"
	"github.com/bogusyogi/rightkit/qa/go/owner"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

const (
	ui = 30 * time.Second
	// appID is the app id the owner door reports (rightkit_control::builder("rightpass")).
	appID = "rightpass"
	root  = "#root"
	// dataDir is the folder under the app's data folder that holds its private data.
	dataDir = "data"
)

var legal = appdriver.LegalGate{
	Gate:        `[data-testid="onboarding-legal"]`,
	Agree:       `[data-testid="onboarding-legal"] .rk-legal-gate__agree`,
	Eligibility: `input[name="rk-legal-gate-eligibility"][value="individual"]`,
	Checkbox:    `.rk-legal-gate__checkbox-row input`,
}

const (
	setupFinish  = `[data-testid="onboarding"] footer button:last-child`
	platformText = `[data-testid="platform"]`
	runDoctor    = `[data-testid="run-doctor"]`
	doctorText   = `[data-testid="doctor"]`
)

const (
	unlockPassword = `[data-testid="unlock-password"]`
	unlockSubmit   = `[data-testid="unlock-submit"]`
	unlockError    = `[data-testid="unlock-error"]`
	vaultSearch    = `[data-testid="vault-search"]`
	itemRow        = `[data-testid="item-row"]`
	// The sidebar buttons carry the destination's id in data-nav-id.
	navAll = `button[data-nav-id="all"]`
	// itemCount is the item count of the main view, as the window words it.
	itemCount = `[data-testid="item-count"]`
)

// canaryPrefix is the first word of every run-time secret canary.
const canaryPrefix = "rpqa"

var vault = vaultscreen.Screen{
	UnlockPassword:        unlockPassword,
	UnlockConfirm:         `[data-testid="unlock-confirm"]`,
	UnlockSubmit:          unlockSubmit,
	RecoveryKey:           `[data-testid="secret-key"]`,
	RecoveryDone:          `[data-testid="kit-done"]`,
	Lock:                  `[data-testid="lock"]`,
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

// journey runs one scenario on the owner's real data under a snapshot, one at a time on this machine. A skipped
// scenario fails the test.
func journey(t *testing.T, name string, body func(t *testing.T, sc *owner.Scenario)) {
	t.Helper()
	platform := "platform:windows"
	if runtime.GOOS == "darwin" {
		platform = "platform:darwin"
	}
	config := owner.NewLiveAppConfig(appID, repoRoot(t), "", "", appID)
	config.LockPath = filepath.Join(os.TempDir(), "rightpass-native-e2e.lock")
	config.LockTimeout = 60 * time.Minute
	harness := owner.TestHarness(t, config, "rightpass-qa-")
	harness.RunScenario(t, name, "fast", []string{platform}, func(sc *owner.Scenario) {
		body(t, sc)
	}).RequireRan(t)
}

// dataFile is the text of a file in the app's data root; present is false when it does not exist.
func dataFile(t testing.TB, name string) (string, bool, error) {
	t.Helper()
	return qaConfig(t).ReadRealDataFile(dataDir, name)
}

// launchApp is the installed app, hidden and muted, ready once #root has content. The caller defers QuitIfRunning.
func launchApp(t testing.TB, sc *owner.Scenario) *appdriver.Driver {
	t.Helper()
	config := qaConfig(t)
	binary, err := owner.InstalledBinary(config)
	must(t, "launch the app: resolve the installed app", err)
	spec := owner.LaunchFromConfig(config, binary, sc.Scratch("run")).
		WithHidden(true).
		WithMute(true).
		WithFreshStart(false).
		WithReady(owner.Css("#root *"))
	app, err := appdriver.Launch(spec, sc.Tracker(), owner.DefaultGuards(), ui)
	must(t, "launch the app", err)
	return app.PageTextInErrors()
}

const (
	// dataRootEnv names the data folder. Only the tester build reads it; the installed app ignores it and would use the
	// owner's real data, so the installed app is never driven with a disposable target.
	dataRootEnv = "RIGHTKIT_QA_DATA_ROOT"
	// devIdentity is the identity the tester build reports. A disposable engine must report it before any vault is written.
	devIdentity    = "rightpass-dev"
	devUIBinaryEnv = "RIGHTPASS_QA_DEV_UI_BINARY"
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

func dataRoot(t testing.TB) string {
	t.Helper()
	found, err := qaConfig(t).RealDataDir(dataDir)
	must(t, "resolve the app's data folder", err)
	return found
}

func proofFor(t testing.TB, envKey string) disposable.IdentityProof {
	t.Helper()
	return disposable.IdentityProof{
		EnvKey:       envKey,
		Identity:     devIdentity,
		DoctorArgs:   doctor,
		RealDataRoot: dataRoot(t),
		Timeout:      doctorTimeout,
	}
}

// openFresh is a new disposable folder under the run's scratch, proved before it is returned.
func openFresh(t testing.TB, sc *owner.Scenario, label string) *disposable.Disposable {
	t.Helper()
	engine := devEngine(t)
	target, err := disposable.Create(sc.Scratch("disposable"), label)
	must(t, "create the disposable folder", err)
	must(t, "prove the disposable folder", disposable.Prove(t, engine, target, proofFor(t, dataRootEnv)))
	return target
}

// launchDevApp is the tester build, hidden and muted, on target's folder. Nothing is typed before the folder is proved.
// Page text is kept out of errors: a wait that fails while a secret is on screen must not print it. The caller defers
// QuitIfRunning.
func launchDevApp(t testing.TB, sc *owner.Scenario, target *disposable.Disposable) *appdriver.Driver {
	t.Helper()
	config := qaConfig(t)
	spec := owner.NewOwnerLaunch(appID, devUIBinary(t), sc.Scratch("run"))
	spec.ProductDirs = config.InstalledProductDirs()
	spec = spec.
		WithHidden(true).
		WithMute(true).
		WithFreshStart(false).
		WithReady(owner.Css("#root *")).
		WithEnv(target.Env(dataRootEnv), nil)
	app, err := appdriver.Launch(spec, sc.Tracker(), owner.DefaultGuards(), ui)
	must(t, "launch the app", err)
	return app
}
