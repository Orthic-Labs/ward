// J-004 (P45): a secret never reaches the window (text, every element's attributes and values), the accessibility tree,
// the clipboard, the app's log, the disposable data folder or the run folder, once the app has stopped. The canaries are
// made at run time, are never printed, and are never written to a report. Driven through the owner door only, in the
// app's window: the vault is created there, the login is saved there, and the vault is locked there.
//
// The journey runs only on a disposable target. The test creates a fresh data folder itself and passes its path to the
// app through one environment key. disposable.Prove checks the engine's own report (the tester identity, and a data root
// inside that folder) before anything is typed or written. Until the tester build honours the folder key, the journey
// stops with BLOCKED at that check.
//
// The canaries are: the typed secret of a wrong unlock, the vault password typed into the create form, the Emergency Kit
// Secret Key the window shows, and the password of the login saved in the window. Every on-window surface (window text,
// element attributes and values, the accessibility tree) is searched for all four, and so is the clipboard after the
// copy chord. The login's user name is not a canary: the window shows it by design. The app log, the disposable folder
// (the vault file, the app's logs and its crash folder) and the run folder are searched for all four once the app has
// stopped. The app's stdout and stderr go to its log in the run folder, which is searched. The engine is started by the
// app, so the engine's stderr is searched only if the app's supervisor sends it to that log; this journey has no separate
// capture of it, and that is not verified here. Not covered here: export files, agent answers, the rp command line, the
// browser native messaging host, the FFI boundary and the IPC boundary. Each needs its own surface.
//
// The owner's pasteboard is read before the journey and put back as text afterwards. Non-text contents are not kept. A
// probe is written and read back first; without that round trip an empty read could not be told from a failed one, and
// the clipboard check would pass unproved.
package journeys

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/appdriver"
	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/clipboard"
	"github.com/bogusyogi/rightkit/qa/go/disposable"
	"github.com/bogusyogi/rightkit/qa/go/owner"
)

// clipboardProbe is a fixed text with no secret in it. The pasteboard holds it before the copy chord, so the read must
// return it.
const clipboardProbe = "rightpass-qa clipboard probe"

// typedSecretAtUnlock: on the locked window, a wrong unlock typed into the form, the copy chord on that field, the
// submit, and then the window and the clipboard searched for every canary. before is the pasteboard text the copy chord
// starts from.
func typedSecretAtUnlock(t *testing.T, app *appdriver.Driver, typed *canary.Canary, canaries []*canary.Canary, before string) {
	t.Helper()
	must(t, "focus the password field", app.Press(unlockPassword))
	must(t, "type the canary into the password field", app.TypeText(typed.Text(), ""))
	// The copy path: select and copy the typed field, so a leak by copy shows on the pasteboard. A password input may
	// refuse the copy; whether the copy changed the pasteboard is reported below, not assumed.
	must(t, "select the field's text", app.Key("cmd+a", ""))
	must(t, "copy the field's text", app.Key("cmd+c", ""))
	pasted, err := clipboard.Read()
	must(t, "read the clipboard", err)
	fmt.Fprintf(os.Stderr, "J-004 copy: the copy chord changed the pasteboard: %t\n", pasted != before)
	must(t, "submit the unlock form", app.Press(unlockSubmit))
	must(t, "the unlock attempt to finish",
		appdriver.WaitUntil("the unlock form to answer", ui, func() (bool, error) {
			locked, err := app.Count(unlockPassword)
			if err != nil {
				return false, err
			}
			refused, err := app.Count(unlockError)
			if err != nil {
				return false, err
			}
			return locked == 0 || refused > 0, nil
		}))

	must(t, "the window after the typed secret", canary.WindowClean(app, canaries))
	if canary.AnyIn(canaries, pasted) {
		t.Fatal("a secret is on the clipboard")
	}
}

// canaryJourney creates the vault in the window, saves the login that holds the canary values, locks the vault, runs the
// typed-secret steps, stops the app and searches the surfaces that outlive it.
func canaryJourney(t *testing.T, sc *owner.Scenario, fresh *disposable.Disposable, before string) {
	t.Helper()
	app := launchDevApp(t, sc, fresh)
	defer app.QuitIfRunning()
	must(t, "the owner door reports health", app.AssertHealthy())
	must(t, "#root has rendered text", app.WaitText(root))
	must(t, "the first-run legal gate, when the folder has none", app.AcceptLegalGateIfShown(legal, setupFinish))

	// The vault password is typed into the create form; the Emergency Kit Secret Key is read from the window's kit step.
	password := canary.New(canaryPrefix, "vault")
	kit, err := vault.CreateVault(app, password.Text())
	must(t, "create the vault in the window", err)
	if strings.TrimSpace(kit) == "" {
		t.Fatal("the window showed an empty Secret Key, so it cannot be searched for")
	}
	kitCanary := canary.FromText(kit)

	// The login holds the canary values: its password is the canary. Its user name is shown by design, so it is no canary.
	user := canary.New(canaryPrefix, "user")
	login := canary.New(canaryPrefix, "login")
	must(t, "save the login that holds the canary values",
		vault.SaveLogin(app, "Canary login", user.Text(), "https://canary.invalid", login.Text()))
	typed := canary.New(canaryPrefix, "unlock")
	canaries := []*canary.Canary{typed, password, kitCanary, login}

	// The unlocked window, with the saved login on it, holds no canary.
	must(t, "the unlocked window holds no canary after the save", canary.WindowClean(app, canaries))
	must(t, "lock the vault", vault.LockVault(app))
	typedSecretAtUnlock(t, app, typed, canaries, before)

	logPath := app.LogPath()
	runDir := app.Spec().RunDir
	must(t, "stop the app", app.StopChecked())

	// The run folder holds the app's log (its stdout and stderr). The disposable folder holds the vault, the app's logs
	// and its crash folder.
	must(t, "the app log", canary.ScanSurface("app log", logPath, canaries))
	must(t, "the disposable data folder", canary.ScanSurface("disposable data folder", fresh.Root(), canaries))
	must(t, "the run folder", canary.ScanSurface("run folder", runDir, canaries))
}

func TestATypedSecretNeverReachesTheWindowTheAccessibilityTreeTheClipboardTheLogOrTheData(t *testing.T) {
	journey(t, "journey J-004", func(t *testing.T, sc *owner.Scenario) {
		// The owner's text is read before anything writes the pasteboard, and is put back whatever the outcome: a journey
		// that ends by t.Fatal or a panic still runs the restore, which Preserving defers.
		must(t, "the clipboard", clipboard.Preserving(func() error {
			// The safety check comes first: nothing is typed, saved or written before the folder is proved.
			fresh := openFresh(t, sc, "canary")
			if err := clipboard.RoundTrip(clipboardProbe); err != nil {
				return err
			}
			canaryJourney(t, sc, fresh, clipboardProbe)
			return nil
		}))
	})
}

// refused is nil only when err is the refusal that says reason: another error would prove nothing.
func refused(what, reason string, err error) error {
	if err == nil {
		return errors.New(what + ": accepted")
	}
	if said := err.Error(); !strings.HasPrefix(said, "BLOCKED") || !strings.Contains(said, reason) {
		return fmt.Errorf("%s: refused for another reason: %s", what, said)
	}
	return nil
}

// J-006: the start of a writing journey refuses what is not the tester's: the installed app named as the tester build,
// and a scratch folder the tester engine does not serve. Only doctor runs, which opens no user data; no app is launched
// and no vault is opened, whatever the answers are.
func TestAWritingJourneyRefusesTheInstalledAppAndAFolderTheTesterDoesNotServe(t *testing.T) {
	journey(t, "journey J-006", func(t *testing.T, sc *owner.Scenario) {
		config := qaConfig(t)
		installed, err := owner.InstalledBinary(config)
		must(t, "resolve the installed app", err)
		_, err = owner.TesterBinary(config, "the tester build", installed)
		must(t, "refuse the installed app",
			refused("the installed app as the tester build", "the named binary is the installed app", err))

		engine := devEngine(t)
		unserved, err := disposable.Create(sc.Scratch("disposable"), "unserved")
		must(t, "create the disposable folder", err)
		// No program reads a folder from this key, so the engine reports its own.
		proof := proofFor(t, "RIGHTPASS_QA_NOT_A_DATA_ROOT")
		must(t, "refuse an unserved folder",
			refused("a folder the tester engine does not serve", "the engine's data root is not the disposable folder",
				disposable.Prove(t, engine, unserved, proof)))
	})
}
