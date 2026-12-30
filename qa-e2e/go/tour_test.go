package journeys

import (
	"fmt"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/canary"
)

// J-018: a picture of every desktop screen, in the order a person meets them, for whoever judges how it looks and reads.
// rk-test: contract
func TestEveryDesktopScreenHasAPicture(t *testing.T) {
	needsJourneys(t)
	dev := startTester(t, "J-018")
	s := dev.open(t, "J-018")
	taken := 0
	shoot := func(name string) {
		time.Sleep(400 * time.Millisecond)
		taken++
		s.Screenshot(fmt.Sprintf("%02d-%s", taken, name))
	}
	if s.Appears(legalScreen, 5*time.Second) {
		shoot("first-run-agreement")
	}
	passGate(t, s)
	dev.emptyVault(t, s)
	shoot("create-vault")
	must(t, "type a master password", typeSecret(s, unlockPassword, "made up words one"))
	must(t, "type another", typeSecret(s, unlockConfirm, "made up words two"))
	s.Click(unlockSubmit)
	s.Wait(unlockError, "present", ui)
	shoot("create-vault-mismatch")
	// What was typed stays in the fields after a refusal.
	s.Restart()
	s.Wait(unlockPassword, "present", ui)
	password := canary.New(canaryPrefix, "tour").Text()
	must(t, "create the vault", createVault(s, password))
	shoot("vault-empty")

	s.Click(newItem)
	s.Wait(`[data-testid="item-form"]`, "present", ui)
	shoot("new-item")
	s.Click(`[data-testid="item-cancel"]`)
	for _, item := range [][3]string{
		{"GitHub (work)", "ward-dev", "https://github.invalid"},
		{"Example mail", "pat@example.com", "https://mail.example.invalid"},
		{"Example bank", "pat", "https://bank.example.invalid"},
	} {
		must(t, "save "+item[0], vault.SaveLogin(s, item[0], item[1], item[2], canary.New(canaryPrefix, item[1]).Text()))
	}
	s.Click(navAll)
	shoot("vault")
	s.Click(itemRow)
	s.Wait(`[data-testid="item-detail"]`, "present", ui)
	shoot("item")
	s.Click(`[data-testid="item-edit"]`)
	shoot("item-edit")
	s.Click(`[data-testid="item-cancel"]`)

	for _, nav := range s.Attrs(`button[data-nav-id]`, "data-nav-id") {
		if nav == "all" || nav == "settings" {
			continue
		}
		s.Click(`button[data-nav-id="` + nav + `"]`)
		shoot("nav-" + nav)
		if s.Count(`[data-testid="generator-close"]`) > 0 {
			s.Click(`[data-testid="generator-close"]`)
		}
		if nav != "approvals" {
			continue
		}
		for _, tab := range s.Attrs(`[data-testid="agent-tabs"] button`, "data-testid") {
			s.Click(`[data-testid="` + tab + `"]`)
			shoot("agents-" + tab)
		}
	}
	openSettings(s, "")
	for _, section := range s.Attrs(`button[data-section-id]`, "data-section-id") {
		s.Click(settingsSection(section))
		shoot("settings-" + section)
	}
	s.Click(navAll)
	vault.LockVault(s)
	shoot("locked")
	must(t, "type a wrong master password", typeSecret(s, unlockPassword, "not the password at all"))
	s.Click(unlockSubmit)
	s.Wait(unlockError, "present", ui)
	shoot("locked-wrong-password")
	t.Logf("%d pictures", taken)
	closed(t, s)
}
