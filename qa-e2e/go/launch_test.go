package journeys

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/legalgate"
	"github.com/bogusyogi/rightkit/qa/go/owner"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

// journey runs one scenario on the owner's real data under a snapshot, one at a time on this machine. A skipped
// scenario fails the test.
func journey(t *testing.T, name string, body func(t *testing.T, sc *owner.Scenario)) {
	t.Helper()
	platform := "platform:windows"
	if runtime.GOOS == "darwin" {
		platform = "platform:darwin"
	}
	config := owner.NewLiveAppConfig(appID, repoRoot(t), "", "", appID)
	config.LockPath = filepath.Join(os.TempDir(), runLock)
	config.LockTimeout = 60 * time.Minute
	harness := owner.TestHarness(t, config, "rightpass-qa-")
	harness.RunScenario(t, name, "fast", []string{platform}, func(sc *owner.Scenario) {
		body(t, sc)
	}).RequireRan(t)
}

// within is one wait of the owner door; a condition that does not come true in ui ends the journey.
func within(t testing.TB, app *owner.App, what string, spec owner.WaitSpec) {
	t.Helper()
	reply, err := app.WaitFor(spec.WithTimeout(ui), "")
	must(t, what, err)
	if !reply.Matched {
		t.Fatalf("%s: not matched within %v", what, ui)
	}
}

// gateOrMain waits until the agreement or the main view is on the page, so that the gate's absence means something.
func gateOrMain(t testing.TB, app *owner.App) {
	t.Helper()
	either := []owner.Locator{owner.Css(legal.Agree), owner.Css(platformText)}
	within(t, app, "the agreement or the main view", owner.WaitAnyOf(either, owner.StatePresent))
}

func count(t testing.TB, app *owner.App, css string) uint64 {
	t.Helper()
	reply, err := app.Dom(owner.Css(css), false, "")
	must(t, "read "+css, err)
	return reply.Count
}

func textOf(app *owner.App, css string) (string, error) {
	found, err := app.DomOne(owner.Css(css), "")
	if err != nil {
		return "", err
	}
	return found.Text, nil
}

func press(t testing.TB, app *owner.App, css string) {
	t.Helper()
	must(t, "click "+css, app.Click(owner.Css(css), owner.DefaultClickOpts(), ""))
}

// accept passes the first-run agreement: it checks each box, agrees and sees the gate close, then ends setup.
func accept(t testing.TB, app *owner.App) {
	t.Helper()
	legalgate.AcceptOwner(t, app, legal, setupFinish, ui)
}

// J-002: the installed app launches hidden on the owner's real data under a snapshot and restore, passes the first-run
// agreement when it is shown, supervises its engine and answers the doctor call from the window.
func TestTheAppLaunchesSupervisesItsEngineAndAnswersTheDoctorCall(t *testing.T) {
	needsJourneys(t)
	journey(t, "journey J-002", func(t *testing.T, sc *owner.Scenario) {
		app, stop := owner.LaunchHidden(t, qaConfig(t), sc, owner.Css("#root *"))
		defer stop()
		owner.RequireHealth(t, app, appID)
		within(t, app, "#root has rendered text", owner.WaitTextNonEmpty(owner.Css(root)))

		gateOrMain(t, app)
		if count(t, app, legal.Screen) > 0 {
			accept(t, app)
		}
		within(t, app, "reach the main view", owner.NewWaitSpec(owner.Css(platformText), owner.StatePresent))

		platform, err := textOf(app, platformText)
		must(t, "read the platform", err)
		if strings.TrimSpace(platform) == "" {
			t.Fatal("the native platform is not rendered")
		}

		press(t, app, runDoctor)
		must(t, "the supervised engine answered",
			vaultscreen.WaitUntil("the doctor output to name the engine", ui, func() (bool, error) {
				text, err := textOf(app, doctorText)
				return strings.Contains(text, "rightpass-engine"), err
			}))
		stop()
	})
}

const (
	receiptFile  = "legal-receipt.json"
	settingsFile = "settings.json"
)

// dataFile is the text of a file in the installed app's data root; present is false when it does not exist.
func dataFile(t testing.TB, name string) (string, bool, error) {
	t.Helper()
	return qaConfig(t).ReadRealDataFile(dataDir, name)
}

// J-003: on the installed app, the first run records the legal acceptance in the native receipt, keeps the setup progress
// in the settings document, and is not shown again on relaunch. The window shows neither, so both are read from the app's
// data root, which the snapshot covers and restores. Data that already holds an acceptance cannot exercise the first run:
// the rest is checked, and the journey ends BLOCKED.
func TestTheFirstRunAgreementIsRecordedAndNotShownAgain(t *testing.T) {
	needsJourneys(t)
	journey(t, "journey J-003", func(t *testing.T, sc *owner.Scenario) {
		app, stop := owner.LaunchHidden(t, qaConfig(t), sc, owner.Css("#root *"))
		defer stop()
		owner.RequireHealth(t, app, appID)
		within(t, app, "#root has rendered text", owner.WaitTextNonEmpty(owner.Css(root)))

		gateOrMain(t, app)
		shown := count(t, app, legal.Screen) > 0
		before, present, err := dataFile(t, receiptFile)
		must(t, "read the receipt before agreeing", err)
		accepted := present && strings.Contains(before, "individual")
		switch {
		case !shown && !accepted:
			t.Fatal("the agreement was not shown, and no receipt records an acceptance")
		case shown && accepted:
			t.Fatal("a receipt with an eligibility basis exists before the user agreed")
		}
		if shown {
			accept(t, app)
		}
		within(t, app, "reach the main view", owner.NewWaitSpec(owner.Css(platformText), owner.StatePresent))

		receipt, present, err := dataFile(t, receiptFile)
		must(t, "read the receipt", err)
		if !present {
			t.Fatalf("no %s in the app's data root after the agreement", receiptFile)
		}
		if !strings.Contains(receipt, "individual") {
			t.Fatalf("%s does not record the individual eligibility basis", receiptFile)
		}
		settings, present, err := dataFile(t, settingsFile)
		must(t, "read the settings", err)
		if !present {
			t.Fatalf("no %s in the app's data root after setup", settingsFile)
		}
		if !(strings.Contains(settings, "onboarding.state") && strings.Contains(settings, "legal")) {
			t.Fatalf("%s does not hold the onboarding progress with the legal step", settingsFile)
		}
		stop()
		if t.Failed() {
			t.FailNow()
		}

		again, stopAgain := owner.LaunchHidden(t, qaConfig(t), sc, owner.Css("#root *"))
		defer stopAgain()
		owner.RequireHealth(t, again, appID)
		within(t, again, "the main view is shown after the restart",
			owner.NewWaitSpec(owner.Css(platformText), owner.StatePresent))
		if count(t, again, legal.Screen) > 0 {
			t.Fatal("the accepted agreement is shown again on relaunch")
		}
		stopAgain()
		if !shown {
			t.Fatalf("BLOCKED: %s already recorded an acceptance, so the agreement was not shown and the first run was not "+
				"exercised; the receipt, the settings and the relaunch were checked", receiptFile)
		}
	})
}
