// Daily use, removable multi-format batch import (zero plaintext temp files authored by Ward), GUI sealed backup &
// restore, and cross-screen keyboard reachability + accessible control names on the Gate-verified `ward-dev` tester.
package journeys

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/synthetic"
	"github.com/bogusyogi/rightkit/qa/go/testrun"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

// J-012: daily use across collections, generators, logins, TOTP, notes, cards, identities, tags, search, revisioned
// edits, version history, attachments, trash & restore, and lock-on-demand refusal of privileged calls.
// rk-test: contract
func TestDailyUseItemsGeneratorTotpHistoryTrashAndAttachments(t *testing.T) {
	needsJourneys(t)
	testrun.HoldLock(t, runLock, appID+":J-012")
	engine := devEngine(t)
	root := testrun.ProveFolder(t, engine, testerProof(t, testrun.NewRun(t, runEnv)))
	s := startSyntheticSidecar(t, engine, root)
	defer s.end(t)

	password := canary.New(canaryPrefix, "daily").Text()
	createEngineVault(t, s, devIdentity, password)
	personal := personalCollectionID(t, s)

	// Add a second collection.
	addedCol := s.ok(t, "vault.collection.add", map[string]any{"name": "Work QA"})
	workCollection := fixtureText(t, addedCol, "id")
	if workCollection == personal {
		t.Fatal("new collection reused Personal collection id")
	}

	// Generators: password, passphrase, username.
	genPw := fixtureText(t, s.ok(t, "vault.generate", map[string]any{"length": 24, "symbols": true}), "value")
	if len(genPw) != 24 {
		t.Fatalf("expected generated password of length 24, got %d", len(genPw))
	}
	genPhrase := fixtureText(t, s.ok(t, "vault.generate.passphrase", map[string]any{"words": 5}), "value")
	if len(strings.Split(genPhrase, "-")) < 5 && len(strings.Fields(genPhrase)) < 5 {
		t.Fatal("generated passphrase did not contain the requested word count")
	}
	_ = fixtureText(t, s.ok(t, "vault.generate.username", map[string]any{"style": "words"}), "value")

	// Save a login with TOTP seed, tags, folder, and favorite flag.
	loginSecret := canary.New(canaryPrefix, "daily-login").Text()
	loginItem := s.ok(t, "vault.save", map[string]any{
		"collection": personal,
		"kind":       "login",
		"title":      "Daily Portal Login",
		"username":   "daily-tester",
		"origins":    []string{"https://daily-portal.invalid"},
		"secrets":    map[string]any{"password": loginSecret, "totp": "JBSWY3DPEHPK3PXP"},
		"meta": map[string]any{
			"favorite": true,
			"folder":   "Work/Portals",
			"tags":     []string{"daily", "mfa"},
		},
	})
	loginID := fixtureText(t, loginItem, "id")
	loginRev, _ := loginItem["revision"].(float64)

	// Verify live TOTP generation without revealing the TOTP seed directly.
	totp := s.ok(t, "vault.totp", map[string]any{"id": loginID})
	totpCode := fixtureText(t, totp, "code")
	if len(totpCode) != 6 {
		t.Fatalf("expected 6-digit TOTP code, got length %d", len(totpCode))
	}
	if _, code := s.call(t, "vault.reveal", map[string]any{"id": loginID, "field": "totp"}); code == "" {
		t.Fatal("vault.reveal must refuse direct reveal of a TOTP seed")
	}

	// Save secure note, card, and identity items.
	noteSecret := canary.New(canaryPrefix, "daily-note").Text()
	s.ok(t, "vault.save", map[string]any{
		"collection": workCollection,
		"kind":       "note",
		"title":      "Quarterly Runbook Note",
		"secrets":    map[string]any{"note": noteSecret},
		"meta":       map[string]any{"tags": []string{"daily", "runbook"}},
	})
	cardSecret := canary.New(canaryPrefix, "daily-card").Text()
	s.ok(t, "vault.save", map[string]any{
		"collection": personal,
		"kind":       "card",
		"title":      "Synthetic Test Card",
		"fields":     map[string]any{"cardholder": "Ada Tester", "expiry": "12/2030"},
		"secrets":    map[string]any{"number": cardSecret, "cvc": "999"},
		"meta":       map[string]any{"tags": []string{"daily"}},
	})
	s.ok(t, "vault.save", map[string]any{
		"collection": personal,
		"kind":       "identity",
		"title":      "Synthetic Test Identity",
		"fields":     map[string]any{"full_name": "Ada Tester", "email": "ada@identity.invalid"},
		"meta":       map[string]any{"tags": []string{"daily"}},
	})

	// Search by text, tag, kind, and favorites_only.
	favHits, _ := s.ok(t, "vault.search", map[string]any{
		"query": map[string]any{"favorites_only": true, "tags": []string{"mfa"}, "kinds": []string{"login"}},
	})["items"].([]any)
	if len(favHits) != 1 || fixtureObject(t, favHits[0], "favorite hit")["id"] != loginID {
		t.Fatalf("expected 1 favorite login hit for daily portal, got %d", len(favHits))
	}
	tagHits, _ := s.ok(t, "vault.search", map[string]any{
		"query": map[string]any{"tags": []string{"daily"}},
	})["items"].([]any)
	if len(tagHits) != 4 {
		t.Fatalf("expected 4 items tagged 'daily', got %d", len(tagHits))
	}

	// Edit with stale revision refusal, then valid edit and version history + restore.
	if _, code := s.call(t, "vault.edit", map[string]any{
		"id":                loginID,
		"expected_revision": loginRev + 99,
		"title":             "Stale Revision Should Fail",
	}); code != "conflict" {
		t.Fatalf("expected conflict on stale expected_revision, got %q", code)
	}
	updatedSecret := canary.New(canaryPrefix, "daily-login-v2").Text()
	edited := s.ok(t, "vault.edit", map[string]any{
		"id":                loginID,
		"expected_revision": loginRev,
		"title":             "Daily Portal Login v2",
		"set_secrets":       map[string]any{"password": updatedSecret},
	})
	editedRev, _ := edited["revision"].(float64)
	if editedRev <= loginRev {
		t.Fatalf("expected revision to advance on edit: before=%v after=%v", loginRev, editedRev)
	}

	versions, _ := s.ok(t, "vault.versions", map[string]any{"id": loginID})["versions"].([]any)
	if len(versions) < 1 {
		t.Fatal("expected at least 1 historical version after editing login")
	}
	prevVer := fixtureObject(t, versions[0], "previous version")
	prevRev := fixtureText(t, prevVer, "revision")
	if prevPw := s.ok(t, "vault.version.reveal", map[string]any{"id": loginID, "revision": prevRev, "field": "password"})["value"]; prevPw != loginSecret {
		t.Fatal("historical version reveal did not return the original password")
	}
	restoredVer := s.ok(t, "vault.version.restore", map[string]any{"id": loginID, "revision": prevRev})
	if restoredVer["title"] != "Daily Portal Login" {
		t.Fatalf("version restore did not restore original title, got %v", restoredVer["title"])
	}
	if got := s.ok(t, "vault.reveal", map[string]any{"id": loginID, "field": "password"})["value"]; got != loginSecret {
		t.Fatal("version restore did not restore the original password")
	}

	// Attachments: add, list, save exact bytes, remove.
	fixtures := t.TempDir()
	attIn := filepath.Join(fixtures, "daily.bin")
	attBytes := []byte{0xde, 0xad, 0xbe, 0xef, 0x00, 0x01, 0xfe, 0xff}
	must(t, "write synthetic attachment", os.WriteFile(attIn, attBytes, 0o600))
	curRev, _ := restoredVer["revision"].(float64)
	addedAtt := s.ok(t, "vault.attachment.add", map[string]any{
		"id":                loginID,
		"path":              attIn,
		"expected_revision": curRev,
	})
	attID := fixtureText(t, fixtureObject(t, addedAtt["attachment"], "attachment"), "id")
	attList, _ := s.ok(t, "vault.attachments", map[string]any{"id": loginID})["attachments"].([]any)
	if len(attList) != 1 {
		t.Fatalf("expected 1 attachment, got %d", len(attList))
	}
	attOut := filepath.Join(fixtures, "daily-out.bin")
	s.ok(t, "vault.attachment.save", map[string]any{"id": loginID, "attachment": attID, "path": attOut})
	gotBytes, err := os.ReadFile(attOut)
	must(t, "read saved attachment", err)
	if !bytes.Equal(gotBytes, attBytes) {
		t.Fatal("saved attachment bytes differed from uploaded fixture")
	}
	attRev, _ := fixtureObject(t, addedAtt["item"], "item after attachment")["revision"].(float64)
	s.ok(t, "vault.attachment.remove", map[string]any{
		"id":                loginID,
		"attachment":        attID,
		"expected_revision": attRev,
	})

	// Trash and undo/restore.
	s.ok(t, "vault.trash", map[string]any{"id": loginID})
	trashed, _ := s.ok(t, "vault.trash.list", nil)["items"].([]any)
	if len(trashed) != 1 {
		t.Fatalf("expected 1 trashed item, got %d", len(trashed))
	}
	s.ok(t, "vault.trash.restore", map[string]any{"id": loginID})
	afterRestore, _ := s.ok(t, "vault.search", map[string]any{
		"query": map[string]any{"text": "Daily Portal"},
	})["items"].([]any)
	if len(afterRestore) != 1 {
		t.Fatalf("restored item not found in active search, got %d hits", len(afterRestore))
	}

	// Lock on demand must refuse privileged calls until re-unlocked.
	s.ok(t, "vault.lock", nil)
	for _, method := range []string{"vault.list", "vault.collections"} {
		if _, code := s.call(t, method, nil); code != "locked" {
			t.Fatalf("expected %s to fail with locked while vault is locked, got %q", method, code)
		}
	}
	s.ok(t, "vault.unlock", map[string]any{"password": password})
	if st := s.ok(t, "vault.status", nil); st["unlocked"] != true {
		t.Fatal("vault did not re-unlock after lock on demand")
	}
}

// J-013: import synthetic fixtures from 1Password CSV, Bitwarden CSV, NordPass CSV, KeePass XML, and Chrome browser
// CSV as attributable removable batches with reconciled counts, remove each batch without affecting unrelated native
// edits, and verify zero plaintext temp files or secrets were authored by Ward anywhere under the tester root.
// rk-test: contract
func TestRemovableBatchImportAcrossManagerFormatsWithZeroPlaintextTempFiles(t *testing.T) {
	needsJourneys(t)
	testrun.HoldLock(t, runLock, appID+":J-013")
	engine := devEngine(t)
	root := testrun.ProveFolder(t, engine, testerProof(t, testrun.NewRun(t, runEnv)))
	s := startSyntheticSidecar(t, engine, root)

	master := canary.New(canaryPrefix, "import-vault")
	createEngineVault(t, s, devIdentity, master.Text())
	personal := personalCollectionID(t, s)

	// Save one unrelated native item before any import to confirm batch removal leaves it untouched.
	nativeSecret := canary.New(canaryPrefix, "native-keep")
	nativeItem := s.ok(t, "vault.save", map[string]any{
		"collection": personal,
		"kind":       "login",
		"title":      "Unrelated Native Login",
		"username":   "native-owner",
		"origins":    []string{"https://native-keep.invalid"},
		"secrets":    map[string]any{"password": nativeSecret.Text()},
	})
	nativeID := fixtureText(t, nativeItem, "id")

	pw1p := canary.New(canaryPrefix, "1p")
	pwBw := canary.New(canaryPrefix, "bw")
	pwNp := canary.New(canaryPrefix, "np")
	pwKp := canary.New(canaryPrefix, "kp")
	pwBr := canary.New(canaryPrefix, "chrome")
	canaries := []*canary.Canary{master, nativeSecret, pw1p, pwBw, pwNp, pwKp, pwBr}

	type importFixture struct {
		format   string
		filename string
		body     string
		count    int
	}
	fixtures := []importFixture{
		{
			format:   "1password_csv",
			filename: "onepassword.csv",
			body: fmt.Sprintf("Title,Url,Username,Password,Notes,Tags\n"+
				"1P Synthetic Portal,https://onep.invalid,user-1p,%s,imported-note,work\n", pw1p.Text()),
			count: 1,
		},
		{
			format:   "bitwarden_csv",
			filename: "bitwarden.csv",
			body: fmt.Sprintf("folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n"+
				"Team,0,login,BW Synthetic Portal,,,0,https://bitwarden.invalid,user-bw,%s,\n", pwBw.Text()),
			count: 1,
		},
		{
			format:   "nordpass_csv",
			filename: "nordpass.csv",
			body: fmt.Sprintf("name,url,username,password,note,cardholdername,cardnumber,cvc,expirydate,zipcode,folder,type\n"+
				"NP Synthetic Portal,https://nordpass.invalid,user-np,%s,,,,,,,Personal,password\n", pwNp.Text()),
			count: 1,
		},
		{
			format:   "keepass_xml",
			filename: "keepass.xml",
			body: fmt.Sprintf("<KeePassFile><Root><Group><Name>Imported</Name><Entry>"+
				"<String><Key>Title</Key><Value>KP Synthetic Portal</Value></String>"+
				"<String><Key>UserName</Key><Value>user-kp</Value></String>"+
				"<String><Key>Password</Key><Value ProtectInMemory=\"True\">%s</Value></String>"+
				"<String><Key>URL</Key><Value>https://keepass.invalid</Value></String>"+
				"</Entry></Group></Root></KeePassFile>", pwKp.Text()),
			count: 1,
		},
		{
			format:   "chrome_csv",
			filename: "chrome.csv",
			body: fmt.Sprintf("name,url,username,password,note\n"+
				"Chrome Synthetic Portal,https://chrome-import.invalid,user-chrome,%s,\n", pwBr.Text()),
			count: 1,
		},
	}

	scratch := t.TempDir()
	for _, fx := range fixtures {
		batchTag := "import-batch-" + fx.format
		path := filepath.Join(scratch, fx.filename)
		must(t, "write synthetic fixture "+fx.format, os.WriteFile(path, []byte(fx.body), 0o600))
		func() {
			defer func() {
				if err := synthetic.RemoveIfPresent(path); err != nil {
					t.Errorf("remove synthetic fixture %s: %v", fx.format, err)
				}
			}()

			// Preview must reconcile counts without mutating the vault.
			preview := s.ok(t, "vault.import.preview", map[string]any{
				"format":     fx.format,
				"path":       path,
				"collection": personal,
				"tag":        batchTag,
			})
			plan := fixtureObject(t, preview["plan"], fx.format+" plan")
			report := fixtureObject(t, preview["report"], fx.format+" preview report")
			if plan["to_save"] != float64(fx.count) || report["totals_reconcile"] != true {
				t.Fatalf("%s preview did not reconcile %d items: to_save=%v reconcile=%v",
					fx.format, fx.count, plan["to_save"], report["totals_reconcile"])
			}

			// Commit the attributable batch.
			commit := s.ok(t, "vault.import.commit", map[string]any{
				"format":     fx.format,
				"path":       path,
				"collection": personal,
				"tag":        batchTag,
			})
			commitReport := fixtureObject(t, commit["report"], fx.format+" commit report")
			failed, _ := commit["failed"].([]any)
			if commit["saved"] != float64(fx.count) || len(failed) != 0 || commitReport["totals_reconcile"] != true {
				t.Fatalf("%s commit mismatch: saved=%v failed=%d reconcile=%v",
					fx.format, commit["saved"], len(failed), commitReport["totals_reconcile"])
			}
		}()

		// Verify every item in this batch is attributable by batchTag and remove the batch selectively.
		batchItems, _ := s.ok(t, "vault.search", map[string]any{
			"query": map[string]any{"tags": []string{batchTag}},
		})["items"].([]any)
		if len(batchItems) != fx.count {
			t.Fatalf("%s: expected %d items under batch tag %q, got %d", fx.format, fx.count, batchTag, len(batchItems))
		}
		for _, raw := range batchItems {
			row := fixtureObject(t, raw, "batch item")
			s.ok(t, "vault.trash", map[string]any{"id": fixtureText(t, row, "id")})
		}
		remaining, _ := s.ok(t, "vault.search", map[string]any{
			"query": map[string]any{"tags": []string{batchTag}},
		})["items"].([]any)
		if len(remaining) != 0 {
			t.Fatalf("%s: batch removal left %d active items", fx.format, len(remaining))
		}
	}

	// Unrelated native item must survive all five batch imports and removals untouched.
	kept := s.ok(t, "vault.get", map[string]any{"id": nativeID})
	if kept["title"] != "Unrelated Native Login" {
		t.Fatal("unrelated native item was altered by batch import removal")
	}
	if got := s.ok(t, "vault.reveal", map[string]any{"id": nativeID, "field": "password"})["value"]; got != nativeSecret.Text() {
		t.Fatal("unrelated native secret was altered by batch import removal")
	}
	s.end(t)

	// Zero plaintext temp files or secrets authored by Ward anywhere under the tester root.
	must(t, "tester data root holds zero plaintext import secrets",
		canary.ScanSurface("tester data root after multi-format import", filepath.Dir(root), canaries))
}

// J-014: configure, run, and drill a sealed backup in the desktop GUI, then restore it through RestoreForm into a
// second fresh synthetic `ward-dev` profile and unlock the recovered vault in the window.
// rk-test: contract
func TestGuiSealedBackupAndRestoreIntoFreshProfile(t *testing.T) {
	needsJourneys(t)
	dev1 := startTester(t, "J-014-export")
	s1 := dev1.open(t, "J-014-export")
	passGate(t, s1)
	dev1.emptyVault(t, s1)

	password := canary.New(canaryPrefix, "gui-backup").Text()
	must(t, "create vault in source GUI window", createVault(s1, password))

	loginSecret := canary.New(canaryPrefix, "gui-backup-login").Text()
	const witnessTitle = "GUI Sealed Backup Witness"
	must(t, "save login witness in source GUI window",
		vault.SaveLogin(s1, witnessTitle, "gui-backup-user", "https://gui-backup.invalid", loginSecret))

	// Open Recovery & backup screen, configure folder, run sealed backup, and drill it in-GUI.
	backupDir := t.TempDir()
	openSettings(s1, "recovery")
	s1.Wait(`[data-testid="recovery-view"]`, "present", ui)
	s1.Wait(`[data-testid="backup-panel"]`, "present", ui)
	s1.TypeInto(`[data-testid="backup-folder"]`, backupDir)
	s1.Click(`[data-testid="backup-save"]`)
	s1.Wait(`[data-testid="backup-run"]:not([disabled])`, "present", ui)
	s1.Click(`[data-testid="backup-run"]`)
	s1.WaitFor(map[string]any{"selector": `[data-testid="backup-ran"]`, "state": "text", "nonEmpty": true}, ui)

	backupName, err := vaultscreen.TextOf(s1, `[data-testid="backup-ran"]`)
	must(t, "read created backup filename", err)
	backupName = strings.TrimSpace(backupName)
	if !strings.HasSuffix(backupName, ".rkbackup") {
		t.Fatalf("unexpected backup file reported by GUI: %q", backupName)
	}
	backupPath := filepath.Join(backupDir, backupName)

	// Drill the backup inside the GUI without mutating anything.
	s1.TypeInto(`[data-testid="backup-drill-path"]`, backupPath)
	must(t, "type drill password", typeSecret(s1, `[data-testid="backup-drill-password"]`, password))
	s1.Wait(`[data-testid="backup-drill-run"]:not([disabled])`, "present", ui)
	s1.Click(`[data-testid="backup-drill-run"]`)
	s1.WaitFor(map[string]any{"selector": `[data-testid="backup-drill-result"]`, "state": "text", "nonEmpty": true}, ui)

	// Restore into a fresh second synthetic profile through UnlockView -> RestoreForm. The batch has one session, so
	// the app is started again on the new folder.
	dev2 := newRunFolder(t)
	if dev2.data == dev1.data {
		t.Fatal("restore GUI profile reused source data folder")
	}
	s2 := s1
	restart(t, s2)
	passGate(t, s2)
	dev2.emptyVault(t, s2)

	s2.Wait(`[data-testid="restore-link"]`, "present", ui)
	s2.Click(`[data-testid="restore-link"]`)
	s2.Wait(`[data-testid="restore-form"]`, "present", ui)
	s2.TypeInto(`[data-testid="restore-path"]`, backupPath)
	must(t, "type restore password", typeSecret(s2, `[data-testid="restore-password"]`, password))
	s2.Wait(`[data-testid="restore-run"]:not([disabled])`, "present", ui)
	s2.Click(`[data-testid="restore-run"]`)
	s2.Wait(`[data-testid="restore-done"]`, "present", ui)
	s2.Click(`[data-testid="restore-back"]`)

	// Unlock the restored vault in the window and verify the witness login is listed.
	s2.Wait(unlockPassword, "present", ui)
	must(t, "type restored vault password", typeSecret(s2, unlockPassword, password))
	s2.Wait(unlockSubmit, "enabled", ui)
	s2.Click(unlockSubmit)
	s2.Wait(vaultSearch, "present", ui)
	must(t, "restored login witness to appear in window",
		vaultscreen.WaitUntil("restored login row", ui, func() (bool, error) {
			text, err := vaultscreen.TextOf(s2, itemRow)
			return strings.Contains(text, witnessTitle), err
		}))
	closed(t, s2)
}

// J-015: verify keyboard reachability and accessible names of every control across all active desktop screens
// (All Items, Sync, Devices, Recovery & backup, Health, Migration, Trash, and Unlock).
// rk-test: contract
func TestDesktopScreensStayKeyboardReachableWithNamedControls(t *testing.T) {
	needsJourneys(t)
	dev := startTester(t, "J-015")
	s := dev.open(t, "J-015")
	passGate(t, s)
	dev.emptyVault(t, s)

	password := canary.New(canaryPrefix, "a11y").Text()
	must(t, "create vault for accessibility pass", createVault(s, password))
	must(t, "save login for accessibility pass",
		vault.SaveLogin(s, "Accessible Witness", "a11y-user", "https://a11y.invalid", canary.New(canaryPrefix, "a11y-pw").Text()))

	// The button that empties the trash is there only while something is in it.
	must(t, "save a login for the trash",
		vault.SaveLogin(s, "Thrown away", "a11y-trash", "https://trash.invalid", canary.New(canaryPrefix, "a11y-trash").Text()))
	s.ClickShown(itemRow, "the login for the trash", func(text string) bool { return strings.Contains(text, "Thrown away") })
	s.Click(`[data-testid="item-edit"]`)
	s.Click(`[data-testid="item-delete"]`)
	s.Click(`.rk-modal__actions button:last-child`)

	// Sync and Devices are tabs of "Agents and devices"; Recovery and backup, and Import and export, are in Settings.
	click := func(selectors ...string) func() {
		return func() {
			for _, selector := range selectors {
				s.Click(selector)
			}
		}
	}
	agents := `button[data-nav-id="approvals"]`
	screens := []struct {
		name     string
		open     func()
		root     string
		focusCSS string
	}{
		{name: "All items", open: click(navAll), root: `[data-testid="vault-view"]`, focusCSS: vaultSearch},
		{name: "Sync status", open: click(agents, `[data-testid="tab-sync"]`), root: `[data-testid="sync-sync"]`, focusCSS: `[data-testid="sync-settings-open"] > summary`},
		{name: "Devices", open: click(agents, `[data-testid="tab-devices"]`), root: `[data-testid="sync-devices"]`, focusCSS: `[data-testid="pair-request"]`},
		{name: "Recovery and backup", open: func() { openSettings(s, "recovery") }, root: `[data-testid="recovery-view"]`, focusCSS: `[data-testid="backup-folder"]`},
		{name: "Password health", open: click(`button[data-nav-id="health"]`), root: `[data-testid="health-view"]`, focusCSS: `[data-testid="health-refresh"]`},
		{name: "Import and export", open: func() { openSettings(s, "migration") }, root: `[data-testid="migration-view"]`, focusCSS: `[data-testid="import-path"]`},
		{name: "Trash", open: click(`button[data-nav-id="trash"]`), root: `[data-testid="trash-view"]`, focusCSS: `[data-testid="trash-purge"]`},
	}

	for _, sc := range screens {
		sc.open()
		s.Wait(sc.root, "present", ui)
		// A control that is still loading is disabled, and so out of Tab's reach.
		s.Wait(sc.focusCSS+":not([disabled])", "present", ui)
		must(t, "every control named on "+sc.name, vaultscreen.AssertControlsNamed(s, sc.name))
		must(t, "keyboard reaches "+sc.focusCSS+" on "+sc.name, vaultscreen.TabTo(s, sc.focusCSS, mainKeyboardStops))
	}

	vault.LockVault(s)
	must(t, "every control named on locked UnlockView", vaultscreen.AssertControlsNamed(s, "UnlockView"))
	closed(t, s)
}
