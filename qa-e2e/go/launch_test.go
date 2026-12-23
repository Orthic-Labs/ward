package journeys

import (
	"strings"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/appdriver"
	"github.com/bogusyogi/rightkit/qa/go/owner"
)

// J-002: the installed app launches hidden on the owner's real data under a snapshot and restore, passes the first-run
// agreement when it is shown, supervises its engine and answers the doctor call from the window.
func TestTheAppLaunchesSupervisesItsEngineAndAnswersTheDoctorCall(t *testing.T) {
	journey(t, "journey J-002", func(t *testing.T, sc *owner.Scenario) {
		app := launchApp(t, sc)
		defer app.QuitIfRunning()
		must(t, "the owner door reports health", app.AssertHealthy())
		must(t, "#root has rendered text", app.WaitText(root))
		must(t, "reach the main view", app.EnterMainView(legal, setupFinish, platformText))

		platform, err := app.TextOf(platformText)
		must(t, "read the platform", err)
		if strings.TrimSpace(platform) == "" {
			t.Fatal("the native platform is not rendered")
		}

		must(t, "run the engine doctor from the window", app.Press(runDoctor))
		must(t, "the supervised engine answered",
			appdriver.WaitUntil("the doctor output to name the engine", ui, func() (bool, error) {
				text, err := app.TextOf(doctorText)
				return err == nil && strings.Contains(text, "rightpass-engine"), nil
			}))

		must(t, "stop the app", app.StopChecked())
	})
}

const (
	receiptFile  = "legal-receipt.json"
	settingsFile = "settings.json"
)

// J-003: the first run records the legal acceptance in the native receipt, keeps the setup progress in the settings
// document, and is not shown again on relaunch. The owner door has no script, so the receipt and the settings are read
// from the app's data root (covered by the snapshot), not through the app's commands.
func TestTheFirstRunAgreementIsRecordedAndNotShownAgain(t *testing.T) {
	journey(t, "journey J-003", func(t *testing.T, sc *owner.Scenario) {
		app := launchApp(t, sc)
		defer app.QuitIfRunning()
		must(t, "the owner door reports health", app.AssertHealthy())
		must(t, "#root has rendered text", app.WaitText(root))

		gates, err := app.Count(legal.Gate)
		must(t, "read the legal gate", err)
		if gates > 0 {
			before, present, err := dataFile(t, receiptFile)
			must(t, "read the receipt before agreeing", err)
			if present && strings.Contains(before, "individual") {
				t.Fatal("a receipt with an eligibility basis exists before the user agreed")
			}
		}
		must(t, "reach the main view", app.EnterMainView(legal, setupFinish, platformText))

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
		must(t, "stop the app", app.StopChecked())

		again := launchApp(t, sc)
		defer again.QuitIfRunning()
		must(t, "the owner door reports health after the restart", again.AssertHealthy())
		must(t, "the main view is shown after the restart", again.WaitPresent(platformText))
		gates, err = again.Count(legal.Gate)
		must(t, "read the legal gate after the restart", err)
		if gates > 0 {
			t.Fatal("the accepted agreement is shown again on relaunch")
		}
		must(t, "stop the app again", again.StopChecked())
	})
}
