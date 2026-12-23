// P46 (C71): 10,000 synthetic logins, written to a CSV in the run's scratch folder and imported through the app's Import
// and export screen into a disposable vault. Then the search, the keyboard and the accessible names of the main view on
// that set, all in the window. The figures for the import and the search are printed as measurements. C71 defines no
// thresholds, so this file sets no pass or fail on speed or memory. The app's process id is printed with the figures so
// that a memory reader can use it; the engine is a child of the app and is not measured on its own.
//
// Every step runs in the app's window on a folder the test created and disposable.Prove checked against the engine's own
// report. The journey stops with BLOCKED before anything is typed or written if that check fails. The CSV holds every
// synthetic password in plain text, so it is deleted as soon as the import has answered, on failure too. J-005 is the
// same kind of run: it creates and locks a disposable vault in the window and reads the unlock form, never the installed
// app's data.
package journeys

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/appdriver"
	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/owner"
	"github.com/bogusyogi/rightkit/qa/go/synthetic"
)

const (
	// scaleCount is the size of the synthetic set the main view is measured on.
	scaleCount = 10_000
	// unlockKeyboardStops are the Tab presses from the password field until the submit button holds focus. The unlock form
	// has two controls.
	unlockKeyboardStops = 12
	// mainKeyboardStops are the Tab presses from the top of the window to the search field, and then to its result. The
	// sidebar has about twenty buttons before the main view, so this is generous.
	mainKeyboardStops = 60
	// searchText: only synthetic item 5000 carries these words.
	searchText  = "synthetic site 05000"
	searchTitle = "Synthetic site 05000"
	// broadText: every synthetic item carries this word.
	broadText = "synthetic"
	// importFile is the CSV the import reads. It lives in its own scratch folder of the run and is deleted after the import.
	importFile = "synthetic-logins.csv"
)

// waitForWholeSet waits until the main view's item count reads 10,000 (the whole set, as the window words it).
func waitForWholeSet(app *appdriver.Driver, what string) error {
	return appdriver.WaitUntil(what, ui, func() (bool, error) {
		text, err := app.TextOf(itemCount)
		return strings.Contains(text, "10,000"), err
	})
}

// waitForOneRow waits until exactly one result row is on the page.
func waitForOneRow(app *appdriver.Driver) error {
	return appdriver.WaitUntil("one result row", ui, func() (bool, error) {
		rows, err := app.Count(itemRow)
		return rows == 1, err
	})
}

// importSet writes the synthetic set and imports it. The CSV is removed whatever the import answers, a panic included;
// the import's error wins over the removal's.
func importSet(app *appdriver.Driver, csv string) (elapsed time.Duration, err error) {
	defer func() {
		if removed := synthetic.RemoveIfPresent(csv); removed != nil {
			err = errors.Join(err, removed)
		}
	}()
	if err := synthetic.WriteChromeCSV(csv, synthetic.Logins(scaleCount, synthetic.FreshSeed())); err != nil {
		return 0, err
	}
	return vault.ImportFile(app, csv, scaleCount)
}

// Creates the vault in the window, imports the synthetic set through the Import and export screen, then searches,
// reaches the one result from the keyboard, names every control, and prints the measurements.
func TestTenThousandItemsImportSearchAndStayKeyboardReachableWithNamedControls(t *testing.T) {
	journey(t, "journey P46", func(t *testing.T, sc *owner.Scenario) {
		fresh := openFresh(t, sc, "scale")
		app := launchDevApp(t, sc, fresh)
		defer app.QuitIfRunning()
		must(t, "the owner door reports health", app.AssertHealthy())
		must(t, "#root has rendered text", app.WaitText(root))
		must(t, "the first-run legal gate, when the folder has none", app.AcceptLegalGateIfShown(legal, setupFinish))

		master := canary.New(canaryPrefix, "scale")
		_, err := vault.CreateVault(app, master.Text())
		must(t, "create the vault in the window", err)

		// The CSV is written after the proof.
		csv := filepath.Join(sc.Scratch("import"), importFile)
		imported, err := importSet(app, csv)
		must(t, "import the synthetic set", err)

		must(t, "show every item", app.GoTo(navAll, vaultSearch))
		must(t, "the item count to report 10,000", waitForWholeSet(app, "the item count to report 10,000"))

		must(t, "keyboard focus reaches the search field", app.TabTo(vaultSearch, mainKeyboardStops, ""))
		typing := time.Now()
		must(t, "type the search", app.TypeText(searchText, ""))
		must(t, "the search to show one result", waitForOneRow(app))
		searchMS := time.Since(typing).Milliseconds()
		title, err := app.TextOf(itemRow)
		must(t, "read the result row", err)
		if !strings.Contains(title, searchTitle) {
			t.Fatal("the search found an item other than synthetic item 05000")
		}

		must(t, "select the search text", app.Key("cmd+a", ""))
		broadStart := time.Now()
		must(t, "type the broad search", app.TypeText(broadText, ""))
		must(t, "the broad search to show the whole set", waitForWholeSet(app, "the broad search to show the whole set"))
		broadMS := time.Since(broadStart).Milliseconds()

		must(t, "select the search text", app.Key("cmd+a", ""))
		must(t, "type the search again", app.TypeText(searchText, ""))
		must(t, "the search to show one result again", waitForOneRow(app))
		must(t, "keyboard focus reaches the result row", app.TabTo(itemRow, mainKeyboardStops, ""))

		must(t, "every control has a name", app.AssertControlsNamed("the main view"))
		// Measurements only: C71 sets no threshold, so no pass or fail follows from these figures.
		fmt.Fprintf(os.Stderr, "P46 measurements (no threshold set): items=%d import_ms=%d ui_search_ms=%d ui_broad_ms=%d app_pid=%d\n",
			scaleCount, imported.Milliseconds(), searchMS, broadMS, app.Pid())

		must(t, "stop the app", app.StopChecked())
	})
}

// J-005 on a disposable vault: the vault is created and locked in the window, then Tab reaches the unlock form's
// controls and every control is named. No secret is typed after the create form; the vault's password is made at run
// time and is never printed.
func TestTheUnlockFormIsReachableByKeyboardAndEveryControlIsNamed(t *testing.T) {
	journey(t, "journey J-005", func(t *testing.T, sc *owner.Scenario) {
		fresh := openFresh(t, sc, "keyboard")
		app := launchDevApp(t, sc, fresh)
		defer app.QuitIfRunning()
		must(t, "the owner door reports health", app.AssertHealthy())
		must(t, "#root has rendered text", app.WaitText(root))
		must(t, "the first-run legal gate, when the folder has none", app.AcceptLegalGateIfShown(legal, setupFinish))

		password := canary.New(canaryPrefix, "keyboard")
		_, err := vault.CreateVault(app, password.Text())
		must(t, "create the vault in the window", err)
		must(t, "lock the vault", vault.LockVault(app))

		must(t, "focus the password field", app.Press(unlockPassword))
		must(t, "keyboard focus reaches the unlock button", app.TabTo(unlockSubmit, unlockKeyboardStops, ""))

		must(t, "every control has a name", app.AssertControlsNamed("the window"))

		must(t, "stop the app", app.StopChecked())
	})
}
