package journeys

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/legalgate"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

// J-002: drive the candidate window and the actual engine it supervises through the isolated tester entry.
// This checks supervision and the window, not the signature or package of the installed release.
func TestTheAppLaunchesSupervisesItsEngineAndAnswersTheDoctorCall(t *testing.T) {
	needsJourneys(t)
	dev := startTester(t, "J-002")
	s := dev.open(t, "J-002")
	legalgate.EnterMainView(t, s, legal, setupFinish, platformText, ui)

	platform, err := vaultscreen.TextOf(s, platformText)
	must(t, "read the platform", err)
	if strings.TrimSpace(platform) == "" {
		t.Fatal("the native platform is not rendered")
	}

	s.Click(runDoctor)
	must(t, "the supervised engine answered",
		vaultscreen.WaitUntil("the doctor output to name the engine", ui, func() (bool, error) {
			text, err := vaultscreen.TextOf(s, doctorText)
			return strings.Contains(text, "ward-engine") && strings.Contains(text, devIdentity), err
		}))
	// A restarted tester must not retain an unlocked synthetic vault.
	dev.emptyVault(t, s)
	_, err = vault.CreateVault(s, canary.New(canaryPrefix, "restart").Text())
	must(t, "create the synthetic vault before restart", err)
	s.Wait(lockEnabled, "enabled", ui)
	s.Restart()
	s.Wait(unlockPassword, "present", ui)
	s.Wait(lockEnabled, "absent", ui)
	closed(t, s)
}

const (
	receiptFile  = "legal-receipt.json"
	settingsFile = "settings.json"
)

// J-003: exercise first run, the acceptance receipts, and relaunch in a new synthetic profile. An existing acceptance
// is not success; the agreement must be shown on the first run and absent on the second.
func TestTheFirstRunAgreementIsRecordedAndNotShownAgain(t *testing.T) {
	needsJourneys(t)
	dev := startTester(t, "J-003")
	s := dev.open(t, "J-003 first run")
	receiptPath := filepath.Join(dev.data, receiptFile)
	if _, err := os.Stat(receiptPath); !os.IsNotExist(err) {
		t.Fatalf("the new tester profile does not start without an agreement receipt: %v", err)
	}
	if !legalgate.EnterMainView(t, s, legal, setupFinish, platformText, ui) {
		t.Fatal("the agreement was not shown in a fresh synthetic profile")
	}
	receipt, err := os.ReadFile(receiptPath)
	must(t, "read the test agreement receipt", err)
	if !strings.Contains(string(receipt), "individual") {
		t.Fatalf("%s does not record the individual eligibility basis", receiptFile)
	}
	settings, err := os.ReadFile(filepath.Join(dev.data, settingsFile))
	must(t, "read the test profile settings", err)
	if !(strings.Contains(string(settings), "onboarding.state") && strings.Contains(string(settings), "legal")) {
		t.Fatalf("%s does not hold the onboarding progress with the legal step", settingsFile)
	}
	closed(t, s)

	again := dev.open(t, "J-003 restart")
	again.Wait(platformText, "present", ui)
	if len(again.Texts(legal.Screen)) != 0 {
		t.Fatal("the accepted agreement is shown again on relaunch")
	}
	closed(t, again)
}
