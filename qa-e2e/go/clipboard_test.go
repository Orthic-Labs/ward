// J-004 (P45): a secret never reaches the window (text, every element's attributes and values), the accessibility tree,
// the clipboard, the app's log, the tester's data folder or the session folder, once the app has stopped. The canaries
// are made at run time, are never printed, and are never written to a report. A tester's session on the dev entry: the
// vault is created in the window, the login is saved there, and the vault is locked there.
//
// The journey writes only into a new data folder of the dev entry. disposable.ProveTester checks the engine's own report
// (the tester identity, that folder, and apart from the owner's) before anything is typed, and the journey ends BLOCKED
// when the folder already holds a vault.
//
// The canaries are: the typed secret of a wrong unlock, the vault password typed into the create form, the Emergency Kit
// Secret Key the window shows, and the password of the login saved in the window. Every on-window surface (window text,
// element attributes and values, the accessibility tree) is searched for all four, and so is the clipboard after the
// copy chord. The login's user name is not a canary: the window shows it by design.
//
// The window read cannot see what the page probe masks: the text and value of password fields, one-time-code fields and
// anything under data-rk-secret. So it does not prove that a password field was emptied. The number masked is logged.
//
// The app log (the dev app's stdout and stderr, as right-ctl keeps them), the whole folder of the tester's run (the vault
// file, the app's logs and its crash folder) and the session folder are searched for all four after the session closed; closing
// removes none of them. The engine is started by the app, so the engine's stderr is searched only if the app's supervisor
// sends it to one of these. Not covered here: export files, agent answers, the rp command line, the browser native messaging host,
// the FFI boundary and the IPC boundary. Each needs its own surface.
//
// The owner's clipboard is read before the journey and put back as text afterwards; a picture or a file on it ends the
// journey BLOCKED with nothing changed. A probe is written and read back first; without that round trip an empty read
// could not be told from a failed one, and the clipboard check would pass unproved.
package journeys

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/clipboard"
	"github.com/bogusyogi/rightkit/qa/go/disposable"
	"github.com/bogusyogi/rightkit/qa/go/owner"
	"github.com/bogusyogi/rightkit/qa/go/rightctl"
	"github.com/bogusyogi/rightkit/qa/go/testrun"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

// clipboardProbe is a fixed text with no secret in it. The pasteboard holds it before the copy chord, so the read must
// return it.
const clipboardProbe = "ward-qa clipboard probe"

// windowClean searches the window and says how many fields the read could not see.
func windowClean(t testing.TB, s *rightctl.Session, what string, canaries []*canary.Canary) {
	t.Helper()
	masked, err := canary.WindowClean(s, canaries)
	must(t, what, err)
	t.Logf("%s: %d masked fields were not searched", what, masked)
}

// typedSecretAtUnlock: on the locked window, a wrong unlock typed into the form, the copy chord on that field, the
// submit, and then the window and the clipboard searched for every canary. before is the pasteboard text the copy chord
// starts from.
func typedSecretAtUnlock(t *testing.T, s *rightctl.Session, typed *canary.Canary, canaries []*canary.Canary, before string) {
	t.Helper()
	must(t, "type the canary into the password field", vaultscreen.TypeSecret(s, unlockPassword, typed.Text()))
	// The button enables on the first character, so this shows only that typing began; the rest of the keys and the chords
	// below are queued in order.
	s.Wait(unlockSubmit, "enabled", ui)
	// The copy path: select and copy the typed field, so a leak by copy shows on the pasteboard. A password input may
	// refuse the copy; whether the copy changed the pasteboard is reported below, not assumed.
	must(t, "select the field's text", vaultscreen.Press(s, "cmd+a"))
	must(t, "copy the field's text", vaultscreen.Press(s, "cmd+c"))
	pasted, err := clipboard.Read()
	must(t, "read the clipboard", err)
	s.Click(unlockSubmit)
	must(t, "the unlock attempt to finish",
		vaultscreen.WaitUntil("the unlock form to answer", ui, func() (bool, error) {
			locked, err := vaultscreen.Count(s, unlockPassword)
			if err != nil {
				return false, err
			}
			refused, err := vaultscreen.Count(s, unlockError)
			if err != nil {
				return false, err
			}
			return locked == 0 || refused > 0, nil
		}))
	// The wrong password must not have opened the vault.
	form, err := vaultscreen.Count(s, unlockPassword)
	must(t, "read the unlock form after the wrong password", err)
	opened, err := vaultscreen.Count(s, lockEnabled)
	must(t, "read the lock button after the wrong password", err)
	if form == 0 || opened != 0 {
		t.Fatal("the vault is not locked after a wrong password")
	}
	// Read again once the window has answered: the chord is surely handled by now.
	later, err := clipboard.Read()
	must(t, "read the clipboard again", err)
	fmt.Fprintf(os.Stderr, "J-004 copy: the copy chord changed the pasteboard: %t\n", pasted != before || later != before)

	windowClean(t, s, "the window after the typed secret", canaries)
	if canary.AnyIn(canaries, pasted) || canary.AnyIn(canaries, later) {
		t.Fatal("a secret is on the clipboard")
	}
}

// canaryJourney creates the vault in the window, saves the login that holds the canary values, locks the vault, runs the
// typed-secret steps, stops the app and searches the surfaces that outlive it.
func canaryJourney(t *testing.T, dev tester, before string) {
	t.Helper()
	s := dev.open(t, "J-004")
	passGate(t, s)
	dev.emptyVault(t, s)
	logPath := filepath.Join(rightctl.SessionFolder(t, appID), "app.log")
	_, err := os.Stat(logPath)
	must(t, "find the app log before anything is typed", err)

	// The vault password is typed into the create form; the Emergency Kit Secret Key is read from the window's kit step.
	password := canary.New(canaryPrefix, "vault")
	kit, err := vault.CreateVault(s, password.Text())
	must(t, "create the vault in the window", err)
	if strings.TrimSpace(kit) == "" {
		t.Fatal("the window showed an empty Secret Key, so it cannot be searched for")
	}
	kitCanary := canary.FromText(kit)

	// The login holds the canary values: its password is the canary. Its user name is shown by design, so it is no canary.
	user := canary.New(canaryPrefix, "user")
	login := canary.New(canaryPrefix, "login")
	must(t, "save the login that holds the canary values",
		vault.SaveLogin(s, "Canary login", user.Text(), "https://canary.invalid", login.Text()))
	typed := canary.New(canaryPrefix, "unlock")
	canaries := []*canary.Canary{typed, password, kitCanary, login}

	// The unlocked window, with the saved login on it, holds no canary.
	windowClean(t, s, "the unlocked window holds no canary after the save", canaries)
	vault.LockVault(s)
	typedSecretAtUnlock(t, s, typed, canaries, before)

	closed(t, s)

	must(t, "the app log", canary.ScanSurface("app log", logPath, canaries))
	// A scan of a folder without the vault would prove nothing.
	saved, err := os.Stat(filepath.Join(dev.data, "vault", "vault.rkpv"))
	must(t, "find the saved vault in the tester's data folder", err)
	if saved.Size() == 0 {
		t.Fatal("the saved vault is empty")
	}
	must(t, "the tester's data folder", canary.ScanSurface("tester data folder", filepath.Dir(dev.data), canaries))
	must(t, "the session folder", canary.ScanSurface("session folder", filepath.Dir(logPath), canaries))
}

func TestATypedSecretNeverReachesTheWindowTheAccessibilityTreeTheClipboardTheLogOrTheData(t *testing.T) {
	needsJourneys(t)
	// The safety check comes first: nothing is typed, saved or written before the folder is proved.
	dev := startTester(t, "J-004")
	// The owner's text is read before anything writes the pasteboard, and is put back whatever the outcome. A cleanup, so
	// that a restore that fails is reported even when the journey has already failed.
	prior, err := clipboard.Save()
	must(t, "save the clipboard", err)
	t.Cleanup(func() {
		if err := clipboard.Write(prior); err != nil {
			t.Errorf("put the clipboard's earlier text back: %v", err)
		}
	})
	must(t, "the clipboard answers", clipboard.RoundTrip(clipboardProbe))
	canaryJourney(t, dev, clipboardProbe)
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

// refusedInstalled is nil only when err is an installed-location refusal from owner.RefuseInstalled.
func refusedInstalled(what, reason string, err error) error {
	if err == nil {
		return errors.New(what + ": accepted")
	}
	if said := err.Error(); !strings.Contains(said, "QA refuses") || !strings.Contains(said, reason) {
		return fmt.Errorf("%s: refused for another reason: %s", what, said)
	}
	return nil
}

// isAbsentInstall reports whether InstalledBinary failed solely because the release package is not installed on this
// machine (or, on Windows, rightkit-qa.toml omits a platform binary entry for an uninstalled dev host).
func isAbsentInstall(err error) bool {
	if err == nil {
		return false
	}
	said := err.Error()
	if strings.Contains(said, "no installed copy of ") {
		return true
	}
	return runtime.GOOS == "windows" && strings.Contains(said, "names no [ui] binaries entry for this platform")
}

// verifyInstalledBinaryRefusal proves that a writing journey refuses an installed release binary without touching or
// installing over a daily profile. When the release app is absent on a dev machine, it verifies the same refusal
// invariants against synthetic staged targets in an isolated temp root.
func verifyInstalledBinaryRefusal(t *testing.T, config owner.QaConfig, engine string) {
	t.Helper()
	productDirs := config.InstalledProductDirs()
	installed, err := owner.InstalledBinary(config)
	if err == nil {
		_, err = owner.TesterBinary(config, "the tester build", installed)
		must(t, "refuse the installed app",
			refused("the installed app as the tester build", "the named binary is the installed app", err))
		t.Run("installed-location-refusal", func(t *testing.T) {
			t.Setenv(owner.StageEnv, "")
			must(t, "refuse the installed app location",
				refusedInstalled("the installed app path", "inside the installed-apps location",
					owner.RefuseInstalled(installed, "the tester build", productDirs)))
			must(t, "accept the Gate-verified tester binary",
				owner.RefuseInstalled(engine, "the tester build", productDirs))
		})
		return
	}
	if !isAbsentInstall(err) {
		must(t, "resolve the installed app", err)
	}

	t.Logf("installed release app is absent (%v); verifying refusal against synthetic staged targets", err)
	_, err = owner.TesterBinary(config, "the tester build", "")
	must(t, "refuse an empty tester binary", refused("an empty tester binary", "set the tester build", err))
	if _, err := owner.TesterBinary(config, "the tester build", engine); err == nil {
		t.Fatal("TesterBinary must fail closed when the installed app cannot be resolved")
	}

	productDir := "Ward"
	if len(productDirs) > 0 && strings.TrimSpace(productDirs[0]) != "" {
		productDir = strings.TrimSpace(productDirs[0])
	}
	// Run inside a subtest so t.Setenv restores HOME, LOCALAPPDATA and RIGHT_RELEASE_QA_STAGE before realDataRoot runs.
	t.Run("staged-installed-refusal", func(t *testing.T) {
		t.Setenv(owner.StageEnv, "")
		switch runtime.GOOS {
		case "darwin":
			canonical := filepath.Join("/Applications", productDir+".app", "Contents", "MacOS", "ward")
			must(t, "refuse canonical /Applications target",
				refusedInstalled("canonical /Applications target", "inside the installed-apps location",
					owner.RefuseInstalled(canonical, "the tester build", productDirs)))

			stagedHome := t.TempDir()
			stagedExe := filepath.Join(stagedHome, "Applications", productDir+".app", "Contents", "MacOS", "ward")
			must(t, "create synthetic ~/Applications bundle dir", os.MkdirAll(filepath.Dir(stagedExe), 0o700))
			must(t, "write synthetic staged binary", os.WriteFile(stagedExe, []byte("#!/bin/sh\n"), 0o600))
			t.Setenv("HOME", stagedHome)
			must(t, "refuse staged ~/Applications binary",
				refusedInstalled("staged ~/Applications binary", "inside the installed-apps location",
					owner.RefuseInstalled(stagedExe, "the tester build", productDirs)))
		case "windows":
			stagedLocal := t.TempDir()
			stagedExe := filepath.Join(stagedLocal, productDir, "ward.exe")
			must(t, "create synthetic LOCALAPPDATA product dir", os.MkdirAll(filepath.Dir(stagedExe), 0o700))
			must(t, "write synthetic staged binary", os.WriteFile(stagedExe, []byte("synthetic"), 0o600))
			t.Setenv("LOCALAPPDATA", stagedLocal)

			stagedCfg := config
			stagedCfg.UIBinaries = make(map[string]string, len(config.UIBinaries)+1)
			for k, v := range config.UIBinaries {
				stagedCfg.UIBinaries[k] = v
			}
			if stagedCfg.UIBinaries["windows"] == "" {
				stagedCfg.UIBinaries["windows"] = "ward.exe"
			}
			found, err := owner.InstalledBinary(stagedCfg)
			must(t, "resolve synthetic staged Windows binary", err)
			_, err = owner.TesterBinary(stagedCfg, "the tester build", found)
			must(t, "refuse synthetic staged Windows installed binary",
				refused("the staged installed app as the tester build", "the named binary is the installed app", err))
			must(t, "refuse staged LOCALAPPDATA binary location",
				refusedInstalled("staged LOCALAPPDATA binary", "inside the installed-apps location",
					owner.RefuseInstalled(found, "the tester build", productDirs)))
		default:
			t.Fatalf("BLOCKED: J-006 installed-binary refusal applies on darwin and windows, not %s", runtime.GOOS)
		}
		must(t, "accept the Gate-verified tester binary",
			owner.RefuseInstalled(engine, "the tester build", productDirs))
	})
}

// J-006: the start of a writing journey refuses what is not the tester's: the installed app named as the tester build
// (or a synthetic staged target when the release app is absent on a dev machine), a scratch folder the tester engine
// does not serve, and every answer ProveTester, the check the journeys rely on, must not take. Only doctor and version
// run, which open no user data; no app is launched and no vault is opened, whatever the answers are.
// rk-test: contract
func TestAWritingJourneyRefusesTheInstalledAppAndAFolderTheTesterDoesNotServe(t *testing.T) {
	needsJourneys(t)
	testrun.HoldLock(t, runLock, appID+":J-006")
	config := qaConfig(t)
	engine := devEngine(t)
	verifyInstalledBinaryRefusal(t, config, engine)
	unserved, err := disposable.Create(t.TempDir(), "unserved")
	must(t, "create the disposable folder", err)
	// No program reads a folder from this key, so the engine reports its own.
	proof := disposable.IdentityProof{
		EnvKey:       "WARD_QA_NOT_A_DATA_ROOT",
		Identity:     devIdentity,
		DoctorArgs:   doctor,
		RealDataRoot: realDataRoot(t),
		Timeout:      doctorTimeout,
	}
	must(t, "refuse an unserved folder",
		refused("a folder the tester engine does not serve", "the engine's data root is not the disposable folder",
			disposable.Prove(t, engine, unserved, proof)))

	// The proof the journeys use passes for this run's folder, so each refusal below is for its own reason.
	run := testrun.NewRun(t, runEnv)
	data := testrun.ProveFolder(t, engine, testerProof(t, run))
	const overlaps = "overlaps the owner's real data"
	for _, c := range []struct {
		what, reason string
		change       func(p *disposable.TesterProof)
	}{
		{"another identity", "reports no tester identity", func(p *disposable.TesterProof) { p.Identity = appID }},
		{"another folder name", "not the tester's own", func(p *disposable.TesterProof) { p.Folder = run + "-other" }},
		{"the real data being the tester's folder", overlaps, func(p *disposable.TesterProof) { p.RealDataRoot = data }},
		{"the real data holding the tester's folder", overlaps, func(p *disposable.TesterProof) {
			p.RealDataRoot = filepath.Dir(data)
		}},
		{"the real data inside the tester's folder", overlaps, func(p *disposable.TesterProof) {
			p.RealDataRoot = filepath.Join(data, "inside")
		}},
		{"a missing answer", "reports no tester identity", func(p *disposable.TesterProof) {
			p.DoctorArgs = []string{"--engine", "--version"}
		}},
	} {
		changed := testerProof(t, run)
		c.change(&changed)
		_, err := disposable.ProveTester(t, engine, changed)
		must(t, "refuse "+c.what, refused(c.what, c.reason, err))
	}
}
