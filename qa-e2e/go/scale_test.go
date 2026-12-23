// P46 (C71): 10,000 synthetic logins, written to a CSV in the test's scratch folder and imported through the app's Import
// and export screen into the dev entry's vault. Then the search, the keyboard and the accessible names of the main view on
// that set, all in the window. The figures for the import and the search are printed as measurements. C71 defines no
// thresholds, so this file sets no pass or fail on speed or memory. The app's process id is read from the session record
// right-ctl keeps, and printed with the figures so that a memory reader can use it.
//
// Every step runs in a tester's session, on a new data folder disposable.ProveTester checked against the engine's own
// report.
// The journey stops with BLOCKED before anything is typed or written if that check fails, or if the folder already holds a
// vault. The CSV holds every synthetic password in plain text, so it is deleted as soon as the import has answered, on
// failure too. J-005 is the same kind of run: it creates and locks a vault in the window and reads the unlock form, never
// the installed app's data.
package journeys

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/rightctl"
	"github.com/bogusyogi/rightkit/qa/go/synthetic"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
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
	// importFile is the CSV the import reads. It lives in its own scratch folder and is deleted after the import.
	importFile = "synthetic-logins.csv"
)

// waitForWholeSet waits until the main view's item count reads 10,000 (the whole set, as the window words it).
func waitForWholeSet(s *rightctl.Session, what string) error {
	return vaultscreen.WaitUntil(what, ui, func() (bool, error) {
		text, err := vaultscreen.TextOf(s, itemCount)
		return strings.Contains(text, "10,000"), err
	})
}

// waitForOneRow waits until exactly one result row is on the page.
func waitForOneRow(s *rightctl.Session) error {
	return vaultscreen.WaitUntil("one result row", ui, func() (bool, error) {
		rows, err := vaultscreen.Count(s, itemRow)
		return rows == 1, err
	})
}

// importSet writes the synthetic set and imports it. The CSV is removed whatever the import answers, a failed step of the
// session included; a removal that fails is reported on the test.
func importSet(t testing.TB, s *rightctl.Session, csv string) (time.Duration, error) {
	t.Helper()
	defer func() {
		if err := synthetic.RemoveIfPresent(csv); err != nil {
			t.Errorf("%v", err)
		}
	}()
	if err := synthetic.WriteChromeCSV(csv, synthetic.Logins(scaleCount, synthetic.FreshSeed())); err != nil {
		return 0, err
	}
	return vault.ImportFile(s, csv, scaleCount)
}

// Creates the vault in the window, imports the synthetic set through the Import and export screen, then searches,
// reaches the one result from the keyboard, names every control, and prints the measurements.
func TestTenThousandItemsImportSearchAndStayKeyboardReachableWithNamedControls(t *testing.T) {
	needsJourneys(t)
	dev := startTester(t, "P46")
	s := dev.open(t, "P46")
	passGate(t, s)
	dev.emptyVault(t, s)

	master := canary.New(canaryPrefix, "scale")
	// The Emergency Kit key is not searched for here.
	_, err := vault.CreateVault(s, master.Text())
	must(t, "create the vault in the window", err)

	// The CSV is written after the proof.
	csv := filepath.Join(t.TempDir(), importFile)
	imported, err := importSet(t, s, csv)
	must(t, "import the synthetic set", err)

	s.Click(navAll)
	s.Wait(vaultSearch, "present", ui)
	must(t, "the item count to report 10,000", waitForWholeSet(s, "the item count to report 10,000"))

	must(t, "keyboard focus reaches the search field", vaultscreen.TabTo(s, vaultSearch, mainKeyboardStops))
	typing := time.Now()
	typeInFocus(t, s, "type the search", searchText)
	must(t, "the search to show one result", waitForOneRow(s))
	searchMS := time.Since(typing).Milliseconds()
	title, err := vaultscreen.TextOf(s, itemRow)
	must(t, "read the result row", err)
	if !strings.Contains(title, searchTitle) {
		t.Fatal("the search found an item other than synthetic item 05000")
	}

	must(t, "select the search text", vaultscreen.Press(s, "cmd+a"))
	broadStart := time.Now()
	typeInFocus(t, s, "type the broad search", broadText)
	must(t, "the broad search to show the whole set", waitForWholeSet(s, "the broad search to show the whole set"))
	broadMS := time.Since(broadStart).Milliseconds()

	must(t, "select the search text", vaultscreen.Press(s, "cmd+a"))
	typeInFocus(t, s, "type the search again", searchText)
	must(t, "the search to show one result again", waitForOneRow(s))
	must(t, "keyboard focus reaches the result row", vaultscreen.TabTo(s, itemRow, mainKeyboardStops))

	must(t, "every control has a name", vaultscreen.AssertControlsNamed(s, "the main view"))
	// Measurements only: C71 sets no threshold, so no pass or fail follows from these figures.
	fmt.Fprintf(os.Stderr, "P46 measurements (no threshold set): items=%d import_ms=%d ui_search_ms=%d ui_broad_ms=%d app_pid=%s\n",
		scaleCount, imported.Milliseconds(), searchMS, broadMS, appPid(t))

	closed(t, s)
}

// appPid is the open session's app process id, or the reason it is unknown. The record also holds the session's token,
// which is not read.
func appPid(t testing.TB) string {
	t.Helper()
	text, err := os.ReadFile(filepath.Join(sessionFolder(t), "session.json"))
	if err != nil {
		return fmt.Sprintf("unavailable (right-ctl's session record cannot be read: %v)", err)
	}
	var record struct {
		Pid uint32 `json:"pid"`
	}
	if err := json.Unmarshal(text, &record); err != nil || record.Pid == 0 {
		return "unavailable (right-ctl's session record names no pid)"
	}
	return strconv.FormatUint(uint64(record.Pid), 10)
}

// typeInFocus types into whatever holds focus, with no click that would move it.
func typeInFocus(t testing.TB, s *rightctl.Session, what, text string) {
	t.Helper()
	_, err := s.Do("type", map[string]any{"text": text})
	must(t, what, err)
}

// J-005 on the dev entry's vault: the vault is created and locked in the window, then Tab reaches the unlock form's
// controls and every control is named. The unlock button is disabled, and so out of Tab's reach, until a password is
// typed; the one typed there is made at run time, is not the vault's and is never submitted. Neither is printed.
func TestTheUnlockFormIsReachableByKeyboardAndEveryControlIsNamed(t *testing.T) {
	needsJourneys(t)
	dev := startTester(t, "J-005")
	s := dev.open(t, "J-005")
	passGate(t, s)
	dev.emptyVault(t, s)

	password := canary.New(canaryPrefix, "keyboard")
	// The Emergency Kit key is not searched for here.
	_, err := vault.CreateVault(s, password.Text())
	must(t, "create the vault in the window", err)
	vault.LockVault(s)

	// TypeSecret clicks the field first, so it holds focus afterwards.
	typed := canary.New(canaryPrefix, "keyboard-unlock")
	must(t, "type a password on the unlock form", vaultscreen.TypeSecret(s, unlockPassword, typed.Text()))
	s.Wait(unlockSubmit, "enabled", ui)
	must(t, "keyboard focus reaches the unlock button", vaultscreen.TabTo(s, unlockSubmit, unlockKeyboardStops))

	must(t, "every control has a name", vaultscreen.AssertControlsNamed(s, "the window"))

	closed(t, s)
}
