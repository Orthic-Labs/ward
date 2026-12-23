package journeys

import (
	"errors"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/clipboard"
	"github.com/bogusyogi/rightkit/qa/go/rightctl"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

const (
	copyPassword = `[data-testid="copy-password"]`
	// clearAfter is how long a copied secret stays; clearSlack is what a hidden window's timer may be late.
	clearAfter = 30 * time.Second
	clearSlack = 15 * time.Second
	// personText is what the person copies after the secret. It holds no secret.
	personText = "rightpass-qa the person's own text"
)

// copySecretInWindow presses the item's Copy and returns when it was pressed, once the clipboard holds secret.
func copySecretInWindow(t testing.TB, s *rightctl.Session, secret string) time.Time {
	t.Helper()
	pressed := time.Now()
	s.Click(copyPassword)
	must(t, "the copied password to be on the clipboard",
		vaultscreen.WaitUntil("the clipboard to hold the copied password", ui, func() (bool, error) {
			held, err := clipboard.Read()
			return held == secret, err
		}))
	return pressed
}

// J-007: a password copied in the window stays on the clipboard for 30 seconds and is then cleared, and what the person
// copied meanwhile is left alone. The real clipboard and the real timer, on the dev entry's vault; the password is made at
// run time and is never printed.
func TestACopiedPasswordIsClearedAfterThirtySecondsAndOnlyWhenItIsStillOurs(t *testing.T) {
	needsJourneys(t)
	dev := startTester(t, "J-007")
	prior, err := clipboard.Save()
	must(t, "save the clipboard", err)
	t.Cleanup(func() {
		if err := clipboard.Write(prior); err != nil {
			t.Errorf("put the clipboard's earlier text back: %v", err)
		}
	})
	must(t, "the clipboard answers", clipboard.RoundTrip(clipboardProbe))

	s := dev.open(t, "J-007")
	passGate(t, s)
	dev.emptyVault(t, s)
	_, err = vault.CreateVault(s, canary.New(canaryPrefix, "vault").Text())
	must(t, "create the vault in the window", err)
	login := canary.New(canaryPrefix, "login")
	must(t, "save the login",
		vault.SaveLogin(s, "Copied login", canary.New(canaryPrefix, "user").Text(), "https://canary.invalid", login.Text()))
	s.Click(itemRow)
	s.Wait(copyPassword, "present", ui)

	pressed := copySecretInWindow(t, s, login.Text())
	for time.Since(pressed) < clearAfter-2*time.Second {
		held, err := clipboard.Read()
		must(t, "read the clipboard before the timeout", err)
		// A read that ended after the timeout says nothing.
		if held != login.Text() && time.Since(pressed) < clearAfter {
			t.Fatalf("the copied password was gone after %v", time.Since(pressed))
		}
		time.Sleep(time.Second)
	}
	must(t, "the copied password to be cleared",
		vaultscreen.WaitUntil("an empty clipboard", clearSlack, func() (bool, error) {
			held, err := clipboard.Read()
			if err == nil && held != "" && held != login.Text() {
				err = errors.New("the clipboard holds another text")
			}
			return held == "", err
		}))

	pressed = copySecretInWindow(t, s, login.Text())
	must(t, "copy the person's own text", clipboard.Write(personText))
	if time.Since(pressed) >= clearAfter {
		t.Fatal("the person's text came after the timeout, so it proves nothing")
	}
	time.Sleep(time.Until(pressed.Add(clearAfter + clearSlack)))
	held, err := clipboard.Read()
	must(t, "read the clipboard after the timeout", err)
	if held != personText {
		t.Fatal("the clear took the person's own text")
	}
	closed(t, s)
}
