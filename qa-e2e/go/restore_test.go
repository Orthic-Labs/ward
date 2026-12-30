package journeys

import (
	"bytes"
	"io"
	"os"
	"path/filepath"
	"testing"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/testrun"
)

func (s syntheticSidecar) ok(t testing.TB, method string, params map[string]any) map[string]any {
	t.Helper()
	out, code := s.call(t, method, params)
	if code != "" {
		t.Fatalf("%s refused: %s", method, code)
	}
	return out
}

// createEngineVault makes a vault from a master password alone, under the made-up account id the engine needs.
func createEngineVault(t testing.TB, s syntheticSidecar, account, password string) {
	t.Helper()
	if got := s.ok(t, "vault.create", map[string]any{"account_id": account, "password": password}); got["account"] != account {
		t.Fatal("vault.create did not report the account it was given")
	}
}

func fixtureText(t testing.TB, body map[string]any, field string) string {
	t.Helper()
	value, _ := body[field].(string)
	if value == "" {
		t.Fatalf("the engine did not report %s", field)
	}
	return value
}

func fixtureObject(t testing.TB, value any, label string) map[string]any {
	t.Helper()
	got, ok := value.(map[string]any)
	if !ok {
		t.Fatalf("the engine did not report %s as a record", label)
	}
	return got
}

func TestASyntheticBackupRestoresIntoAFreshProfileWithAttachments(t *testing.T) {
	syntheticBackupRestore(t, "J-008", false)
}

func TestANativeRecordStoreBackupRestoresIntoANativeRecordStore(t *testing.T) {
	syntheticBackupRestore(t, "J-009", true)
}

// The older journey proves the portable backup behavior; the native journey additionally proves both
// fresh-profile writes used the intended backend, rather than accidentally testing a portable local file.
func syntheticBackupRestore(t *testing.T, journey string, requireNative bool) {
	t.Helper()
	needsJourneys(t)
	testrun.HoldLock(t, runLock, appID+":"+journey)
	engine := devEngine(t)
	source := testrun.ProveFolder(t, engine, testerProof(t, testrun.NewRun(t, runEnv)))
	producer := startSyntheticSidecarWithStore(t, engine, source, requireNative)
	if state := producer.ok(t, "vault.status", nil); state["exists"] != false || state["unlocked"] != false {
		t.Fatal("the backup fixture is not a fresh tester vault")
	}
	password := canary.New(canaryPrefix, "backup").Text()
	createEngineVault(t, producer, devIdentity, password)
	if requireNative {
		requireNativeRecordFile(t, source)
	}
	collections, _ := producer.ok(t, "vault.collections", nil)["collections"].([]any)
	if len(collections) == 0 {
		t.Fatal("the synthetic vault has no collection")
	}
	var collection string
	for _, entry := range collections {
		row := fixtureObject(t, entry, "collection")
		if row["name"] == "Personal" {
			collection = fixtureText(t, row, "id")
		}
	}
	if collection == "" {
		t.Fatal("the synthetic vault is missing its Personal collection")
	}
	const title = "Fresh restore QA witness"
	login := canary.New(canaryPrefix, "restored-login").Text()
	item := producer.ok(t, "vault.save", map[string]any{
		"collection": collection, "kind": "login", "title": title, "username": "ward-qa",
		"origins": []string{"https://restore.invalid"}, "secrets": map[string]any{"password": login},
	})
	itemID := fixtureText(t, item, "id")
	fixtures := t.TempDir()
	attachmentPath := filepath.Join(fixtures, "witness.bin")
	attachmentBytes := []byte{0, 1, 2, 0, 253, 254, 255}
	must(t, "write only the synthetic attachment", os.WriteFile(attachmentPath, attachmentBytes, 0o600))
	revision, ok := item["revision"].(float64)
	if !ok || revision < 1 {
		t.Fatal("the engine did not report revision")
	}
	added := producer.ok(t, "vault.attachment.add", map[string]any{
		"id": itemID, "path": attachmentPath, "expected_revision": revision,
	})
	attachmentID := fixtureText(t, fixtureObject(t, added["attachment"], "attachment"), "id")
	backupDir := filepath.Join(fixtures, "sealed-backup")
	must(t, "create a new backup folder", os.Mkdir(backupDir, 0o700))
	producer.ok(t, "vault.backup.configure", map[string]any{"folder": backupDir})
	backup := producer.ok(t, "vault.backup.run", nil)
	checkBackupCounts(t, backup)
	backupName := fixtureText(t, backup, "file")
	if filepath.Base(backupName) != backupName || filepath.Ext(backupName) != ".rkbackup" {
		t.Fatal("the engine did not return the backup's file name")
	}
	path := filepath.Join(backupDir, backupName)
	before, err := os.ReadFile(path)
	must(t, "read the sealed test backup", err)
	if bytes.Contains(before, []byte(password)) || bytes.Contains(before, []byte(login)) {
		t.Fatal("a synthetic secret was present in the sealed backup")
	}
	producer.end(t)

	target := testrun.ProveFolder(t, engine, testerProof(t, testrun.NewRun(t, runEnv)))
	if target == source {
		t.Fatal("restore target reused the source")
	}
	consumer := startSyntheticSidecarWithStore(t, engine, target, requireNative)
	wantEmpty := func() {
		t.Helper()
		if state := consumer.ok(t, "vault.status", nil); state["exists"] != false || state["unlocked"] != false {
			t.Fatal("a read check or refused restore left an existing or unlocked vault")
		}
	}
	wantEmpty()
	request := map[string]any{"path": path, "password": password}
	checkBackupCounts(t, consumer.ok(t, "vault.backup.drill", request))
	wantEmpty()
	// The backup document alone must not be mistaken for a complete backup containing the external sealed file.
	withoutAttachment := filepath.Join(fixtures, backupName)
	must(t, "copy the sealed document without its attachment directory", os.WriteFile(withoutAttachment, before, 0o600))
	request["path"] = withoutAttachment
	missing := consumer.ok(t, "vault.backup.drill", request)
	if missing["items"] != float64(1) || missing["attachments"] != float64(1) || missing["attachments_missing"] != float64(1) {
		t.Fatal("the drill did not report the missing sealed attachment")
	}
	wantEmpty()
	request["path"] = path
	request["password"] = canary.New(canaryPrefix, "wrong").Text()
	if _, code := consumer.call(t, "vault.backup.restore", request); code != "unlock_failed" {
		t.Fatalf("wrong password: expected unlock_failed, got %q", code)
	}
	wantEmpty()

	corrupt := filepath.Join(fixtures, "corrupt.rkbackup")
	must(t, "create a corrupt copy outside the backup", os.WriteFile(corrupt, append(bytes.Clone(before), 0xff), 0o600))
	request["path"], request["password"] = corrupt, password
	if _, code := consumer.call(t, "vault.backup.restore", request); code != "invalid" {
		t.Fatalf("corrupt archive: expected invalid, got %q", code)
	}
	wantEmpty()
	afterDrill, err := os.ReadFile(path)
	must(t, "read the backup after drill and refusals", err)
	if !bytes.Equal(before, afterDrill) {
		t.Fatal("the drill or refusals changed the sealed backup bytes")
	}
	request["path"] = path
	restored := consumer.ok(t, "vault.backup.restore", request)
	if restored["restored"] != true || restored["unlocked"] != false || restored["old_sync_state"] != nil {
		t.Fatal("a fresh restore did not leave a locked vault without any old sync state")
	}
	if _, code := consumer.call(t, "vault.backup.restore", request); code != "vault_exists" {
		t.Fatalf("restoring over the recovered vault: expected vault_exists, got %q", code)
	}
	consumer.end(t)
	if requireNative {
		requireNativeRecordFile(t, target)
	}

	again := startSyntheticSidecarWithStore(t, engine, target, requireNative)
	again.ok(t, "vault.unlock", map[string]any{"password": password})
	witness := again.ok(t, "vault.get", map[string]any{"id": itemID})
	if witness["title"] != title || again.ok(t, "vault.reveal", map[string]any{"id": itemID, "field": "password"})["value"] != login {
		t.Fatal("the restored item's metadata or credential differs from the synthetic source")
	}
	out := filepath.Join(fixtures, "restored-attachment.bin")
	again.ok(t, "vault.attachment.save", map[string]any{"id": itemID, "attachment": attachmentID, "path": out})
	got, err := os.ReadFile(out)
	must(t, "read only the restored synthetic attachment", err)
	if !bytes.Equal(got, attachmentBytes) {
		t.Fatal("the restored attachment differs from the synthetic source")
	}
	again.end(t)
}

// Only the fixed path inside the Gate-verified tester root is inspected. No fixture bytes are logged.
func requireNativeRecordFile(t testing.TB, root string) {
	t.Helper()
	const sqliteHeader = "SQLite format 3\x00"
	f, err := os.Open(filepath.Join(root, "vault", "vault.rkpv"))
	must(t, "open the synthetic local vault header", err)
	defer func() { _ = f.Close() }()
	header := make([]byte, len(sqliteHeader))
	_, err = io.ReadFull(f, header)
	must(t, "read the synthetic local vault header", err)
	if string(header) != sqliteHeader {
		t.Fatal("expected the synthetic profile's native record store, not a portable local vault")
	}
}

func checkBackupCounts(t testing.TB, report map[string]any) {
	t.Helper()
	if report["items"] != float64(1) || report["attachments"] != float64(1) || report["attachments_missing"] != float64(0) {
		t.Fatal("the backup did not verify one item and one present attachment")
	}
}
