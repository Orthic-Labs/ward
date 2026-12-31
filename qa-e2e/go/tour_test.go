package journeys

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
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
		// A folder's id holds a colon, which no file name on Windows can.
		s.Screenshot(fmt.Sprintf("%02d-%s", taken, strings.ReplaceAll(name, ":", "-")))
	}
	if s.Appears(legalScreen, 5*time.Second) {
		shoot("first-run-agreement")
	}
	passGate(t, s)
	dev.emptyVault(t, s)
	shoot("create-vault")
	password := canary.New(canaryPrefix, "tour").Text()
	must(t, "create the vault", createVault(s, password))
	// A new vault leads to its two first steps, and each one goes where it says.
	s.Wait(`[data-testid="first-empty"]`, "present", ui)
	shoot("vault-empty")
	s.Click(`[data-testid="first-import"]`)
	s.Wait(`[data-testid="migration-view"]`, "present", ui)
	shoot("first-import")
	s.Click(navAll)

	s.Click(`[data-testid="first-add"]`)
	s.Wait(`[data-testid="item-form"]`, "present", ui)
	shoot("new-item")
	// What was typed is not thrown away by a click elsewhere without a question.
	s.TypeInto(`[data-testid="item-title"]`, "Not saved")
	s.Click(`button[data-nav-id="trash"]`)
	shoot("unsaved")
	s.ClickText("Keep editing")
	s.Wait(`[data-testid="item-form"]`, "present", ui)
	s.Click(`[data-testid="item-cancel"]`)
	s.ClickText("Discard")
	for _, item := range [][3]string{
		{"GitHub (work)", "ward-dev", "https://github.invalid"},
		{"Example mail", "pat@example.com", "https://mail.example.invalid"},
		{"Example bank", "pat", "https://bank.example.invalid"},
	} {
		must(t, "save "+item[0], vault.SaveLogin(s, item[0], item[1], item[2], canary.New(canaryPrefix, item[1]).Text()))
	}
	// A note keeps its line breaks: a one-line box once joined them.
	s.Click(newItem)
	pickOption(t, s, `[data-testid="item-template"]`, "Secure note")
	s.TypeInto(`[data-testid="item-title"]`, "Made-up note")
	const lines = "first line\nsecond line"
	// The break is a key press, as a person makes it: typed text on Windows arrives without its line breaks.
	s.Click(`textarea[data-testid="secret-input-note"]`)
	s.Write("first line")
	must(t, "break the line", vaultscreen.Press(s, "return"))
	s.Write("second line")
	shoot("new-note")
	s.Click(`[data-testid="item-save"]`)
	s.Wait(`[data-testid="secret-row-note"]`, "present", ui)
	s.Click(`[data-testid="reveal-note"]`)
	s.Wait(`[data-testid="secret-note"][data-state="revealed"]`, "present", ui)
	if got := s.Texts(`[data-testid="secret-note"]`); len(got) != 1 || strings.TrimSpace(got[0]) != lines {
		t.Fatalf("the note came back as %q, expected %q", got, lines)
	}
	shoot("note")
	s.Click(navAll)
	shoot("vault")
	s.ClickShown(itemRow, "the GitHub row", func(text string) bool { return strings.Contains(text, "GitHub") })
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
