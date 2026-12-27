// Sync journeys against a local self-host server (`packages/sync-worker` selfhost fronted with locally trusted TLS on
// a `.localhost` hostname such as `api.ward.localhost`) or a test Cloudflare deployment.
//
// `rightkit-vault-sync` accepts bare DNS hostnames only and connects strictly over `https://<host>`.
// Configure the target with:
//
//	WARD_QA_SYNC_HOST        - bare hostname (e.g. api.ward.localhost)
//	WARD_QA_SYNC_JWT_SECRET  - HS256 signing secret matching the server's SYNC_JWT_SECRET (min 32 chars), OR
//	WARD_QA_SYNC_TOKEN       - pre-minted bearer sync token (when the server uses an external token issuer)
//	WARD_QA_SYNC_APP         - optional app claim (default "ward")
//
// Every journey runs exclusively on Gate-verified `ward-dev` synthetic profiles, never touching a daily profile or vault.
// Note on single-host two-device pairing: `crates/dev` currently shares one `com.orthiclabs.ward-dev` keychain namespace
// across runs on the same machine, so both instances keep their in-memory device keys while running concurrently; any
// restart persistence across two local peers requires per-run keychain namespace isolation in `crates/dev` (Lane F).
package journeys

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/canary"
	"github.com/bogusyogi/rightkit/qa/go/installed"
	"github.com/bogusyogi/rightkit/qa/go/proc"
	"github.com/bogusyogi/rightkit/qa/go/testrun"
	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

const (
	syncHostEnv      = "WARD_QA_SYNC_HOST"
	syncJwtSecretEnv = "WARD_QA_SYNC_JWT_SECRET"
	syncTokenEnv     = "WARD_QA_SYNC_TOKEN"
	syncAppEnv       = "WARD_QA_SYNC_APP"
	syncPollTimeout  = 45 * time.Second
)

type syncServerConfig struct {
	host      string
	jwtSecret string
	token     string
	app       string
}

func requireSyncServer(t testing.TB) syncServerConfig {
	t.Helper()
	host := strings.TrimSpace(os.Getenv(syncHostEnv))
	if host == "" {
		t.Fatalf("BLOCKED: set %s to the locally TLS-fronted selfhost (or test deployment) bare hostname (e.g. api.ward.localhost)", syncHostEnv)
	}
	jwtSecret := strings.TrimSpace(os.Getenv(syncJwtSecretEnv))
	token := strings.TrimSpace(os.Getenv(syncTokenEnv))
	if jwtSecret == "" && token == "" {
		t.Fatalf("BLOCKED: set %s (min 32 chars matching selfhost SYNC_JWT_SECRET) or %s", syncJwtSecretEnv, syncTokenEnv)
	}
	if jwtSecret != "" && len(jwtSecret) < 32 {
		t.Fatalf("BLOCKED: %s must be at least 32 characters", syncJwtSecretEnv)
	}
	app := strings.TrimSpace(os.Getenv(syncAppEnv))
	if app == "" {
		app = appID
	}
	return syncServerConfig{host: host, jwtSecret: jwtSecret, token: token, app: app}
}

// bearerFor mints an HS256 sync token matching packages/sync-worker/src/auth.ts when a signing secret is configured, or
// returns the operator-supplied test token. Never printed.
func (c syncServerConfig) bearerFor(t testing.TB, accountID string) string {
	t.Helper()
	if c.jwtSecret == "" {
		return c.token
	}
	now := time.Now().Unix()
	head, err := json.Marshal(map[string]any{"alg": "HS256", "typ": "JWT"})
	must(t, "encode sync JWT header", err)
	claims, err := json.Marshal(map[string]any{
		"sub": accountID,
		"app": c.app,
		"aud": "rightkit-sync",
		"scp": "sync",
		"iat": now,
		"exp": now + 300,
	})
	must(t, "encode sync JWT claims", err)
	h := base64.RawURLEncoding.EncodeToString(head)
	p := base64.RawURLEncoding.EncodeToString(claims)
	signingInput := h + "." + p
	mac := hmac.New(sha256.New, []byte(c.jwtSecret))
	_, _ = mac.Write([]byte(signingInput))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return signingInput + "." + sig
}

// startSyntheticSidecarForRun spawns the Gate-verified tester engine pinned explicitly to one proven WARD_DEV_RUN so
// two synthetic tester instances can run side by side without sharing a data folder.
func startSyntheticSidecarForRun(t testing.TB, exe, run, root string) syntheticSidecar {
	t.Helper()
	command := proc.NewCommand(exe).
		Args("--engine", "--stdio").
		Env(runEnv, run).
		EnvRemove("WARD_DEV_NATIVE_RECORD_STORE").
		Stdin(proc.StdioPiped).
		Stdout(proc.StdioPiped).
		Stderr(proc.StdioNull)
	child, err := proc.Owned(command).KillOnParentExit(true).Spawn(t)
	must(t, "start synthetic sidecar for "+run, err)
	in := child.TakeStdin()
	s := syntheticSidecar{client: installed.NewClient(child.TakeStdout(), in), child: child, in: in}
	ctx, cancel := context.WithTimeout(context.Background(), engineTimeout)
	defer cancel()
	_, err = s.client.Hello(ctx)
	must(t, "read synthetic engine hello", err)
	body, code := s.call(t, "doctor", nil)
	if code != "" {
		t.Fatalf("synthetic sidecar refused doctor: %s", code)
	}
	doctorAnswers(t, "sidecar:"+run, root, body)
	return s
}

func personalCollectionID(t testing.TB, s syntheticSidecar) string {
	t.Helper()
	collections, _ := s.ok(t, "vault.collections", nil)["collections"].([]any)
	for _, entry := range collections {
		row := fixtureObject(t, entry, "collection")
		if row["name"] == "Personal" {
			return fixtureText(t, row, "id")
		}
	}
	t.Fatal("the synthetic vault is missing its Personal collection")
	return ""
}

func waitSyncReady(t testing.TB, s syntheticSidecar, label string) map[string]any {
	t.Helper()
	var status map[string]any
	must(t, label+" to finish syncing",
		vaultscreen.WaitUntil(label+" sync status", syncPollTimeout, func() (bool, error) {
			s.ok(t, "vault.sync.now", nil)
			status = s.ok(t, "vault.sync.status", nil)
			state, _ := status["state"].(string)
			code, _ := status["code"].(string)
			if state == "ok" && (code == "ok" || code == "synced" || code == "") {
				return true, nil
			}
			return false, fmt.Errorf("state=%q code=%q", state, code)
		}))
	return status
}

// pairSecondDevice runs the relayed pairing ceremony between approver (already enrolled & synced) and joiner (fresh
// synthetic tester with no vault yet), leaving joiner unlocked, configured for sync, and enrolled on the roster.
func pairSecondDevice(t testing.TB, approver, joiner syntheticSidecar, srv syncServerConfig, account, password, kit string) string {
	t.Helper()
	begun := approver.ok(t, "vault.sync.pair_begin", nil)
	pairSession := fixtureText(t, begun, "session")
	invitation := fixtureText(t, begun, "invitation")

	joined := joiner.ok(t, "vault.sync.join_begin", map[string]any{
		"invitation": invitation,
		"host":       srv.host,
	})
	joinSession := fixtureText(t, joined, "session")
	joinDeviceID := fixtureText(t, joined, "device_id")

	// Approver polls until it consumes the joiner's request and posts the offer.
	must(t, "approver to publish pairing offer",
		vaultscreen.WaitUntil("approver pairing offer", syncPollTimeout, func() (bool, error) {
			reply := approver.ok(t, "vault.sync.pair_confirm", map[string]any{"session": pairSession, "poll": true})
			step, _ := reply["step"].(string)
			return step != "waiting_request", fmt.Errorf("step=%q", step)
		}))

	// Joiner polls the offer, publishes its reveal, and derives the six-digit confirmation code.
	var joinCode string
	must(t, "joiner to receive pairing offer",
		vaultscreen.WaitUntil("joiner pairing offer", syncPollTimeout, func() (bool, error) {
			reply := joiner.ok(t, "vault.sync.join_offer", map[string]any{"session": joinSession})
			if reply["pending"] == true {
				return false, fmt.Errorf("offer pending")
			}
			joinCode = fixtureText(t, reply, "code")
			return true, nil
		}))

	// Approver polls the reveal and derives its six-digit confirmation code; both must agree.
	var approverCode string
	must(t, "approver to derive pairing code",
		vaultscreen.WaitUntil("approver pairing code", syncPollTimeout, func() (bool, error) {
			reply := approver.ok(t, "vault.sync.pair_confirm", map[string]any{"session": pairSession, "poll": true})
			step, _ := reply["step"].(string)
			if step == "code" {
				approverCode = fixtureText(t, reply, "code")
				return true, nil
			}
			return false, fmt.Errorf("step=%q", step)
		}))
	if len(joinCode) != 6 || joinCode != approverCode {
		t.Fatal("pairing confirmation codes did not match between approver and joiner")
	}

	// Both sides confirm the code; approver publishes the draft roster entry.
	confirmReply := joiner.ok(t, "vault.sync.join_confirm", map[string]any{"session": joinSession, "code": approverCode})
	if confirmReply["confirmed"] != true {
		t.Fatal("joiner did not confirm the matching pairing code")
	}
	approver.ok(t, "vault.sync.pair_confirm", map[string]any{"session": pairSession, "code": joinCode})

	// Joiner polls the draft and publishes its countersignature.
	must(t, "joiner to countersign draft enrollment",
		vaultscreen.WaitUntil("joiner countersign", syncPollTimeout, func() (bool, error) {
			reply := joiner.ok(t, "vault.sync.join_countersign", map[string]any{"session": joinSession})
			if reply["pending"] == true {
				return false, fmt.Errorf("draft pending")
			}
			_ = fixtureText(t, reply, "countersignature")
			return true, nil
		}))

	// Approver polls countersignature, enrolls the new device, grants collection keys, and posts the sealed bundle.
	must(t, "approver to finish enrollment",
		vaultscreen.WaitUntil("approver enroll", syncPollTimeout, func() (bool, error) {
			reply := approver.ok(t, "vault.sync.pair_confirm", map[string]any{"session": pairSession, "poll": true})
			step, _ := reply["step"].(string)
			return step == "done", fmt.Errorf("step=%q", step)
		}))

	// Joiner polls the bundle, then finishes with master password + Secret Key to write and unlock the local vault.
	must(t, "joiner to receive sealed enrollment bundle",
		vaultscreen.WaitUntil("joiner bundle", syncPollTimeout, func() (bool, error) {
			reply := joiner.ok(t, "vault.sync.join_finish", map[string]any{"session": joinSession})
			if reply["pending"] == true {
				return false, fmt.Errorf("bundle pending")
			}
			return reply["accepted"] == true, fmt.Errorf("unexpected finish reply")
		}))

	done := joiner.ok(t, "vault.sync.join_finish", map[string]any{
		"session":        joinSession,
		"password":       password,
		"secret_key_kit": kit,
	})
	if done["joined"] != true {
		t.Fatal("join_finish did not report joined=true")
	}

	joiner.ok(t, "vault.sync.set_token", map[string]any{"token": srv.bearerFor(t, account)})
	joiner.ok(t, "vault.sync.configure", map[string]any{"host": srv.host})
	waitSyncReady(t, joiner, "joiner initial sync")
	return joinDeviceID
}

// J-010: enrol a synthetic device against a local self-host sync server, pair a second synthetic tester instance via
// the relayed pairing ceremony, edit on both devices, produce and resolve a conflict, and verify convergence.
// rk-test: contract
func TestSyncEnrolPairTwoSyntheticInstancesEditAndResolveConflict(t *testing.T) {
	needsJourneys(t)
	srv := requireSyncServer(t)
	testrun.HoldLock(t, runLock, appID+":J-010")
	engine := devEngine(t)

	runA := testrun.NewRun(t, runEnv)
	rootA := testrun.ProveFolder(t, engine, testerProof(t, runA))
	runB := testrun.NewRun(t, runEnv)
	rootB := testrun.ProveFolder(t, engine, testerProof(t, runB))
	if rootA == rootB {
		t.Fatal("device A and device B resolved to the same tester root")
	}

	devA := startSyntheticSidecarForRun(t, engine, runA, rootA)
	defer devA.end(t)
	devB := startSyntheticSidecarForRun(t, engine, runB, rootB)
	defer devB.end(t)

	password := canary.New(canaryPrefix, "sync-vault").Text()
	created := devA.ok(t, "vault.create", map[string]any{"password": password})
	kit := fixtureText(t, created, "secret_key")
	account := fixtureText(t, devA.ok(t, "vault.recovery.kit", map[string]any{"reveal": false}), "account")

	devA.ok(t, "vault.sync.set_token", map[string]any{"token": srv.bearerFor(t, account)})
	devA.ok(t, "vault.sync.configure", map[string]any{"host": srv.host})
	waitSyncReady(t, devA, "device A enrol")

	collection := personalCollectionID(t, devA)
	initialSecret := canary.New(canaryPrefix, "sync-initial").Text()
	saved := devA.ok(t, "vault.save", map[string]any{
		"collection": collection,
		"kind":       "login",
		"title":      "Synced Shared Login",
		"username":   "sync-user-a",
		"origins":    []string{"https://sync-shared.invalid"},
		"secrets":    map[string]any{"password": initialSecret},
	})
	itemID := fixtureText(t, saved, "id")
	waitSyncReady(t, devA, "device A push initial item")

	// Pair second synthetic tester instance and verify initial item arrives.
	deviceBID := pairSecondDevice(t, devA, devB, srv, account, password, kit)
	if deviceBID == "" {
		t.Fatal("paired device B has an empty device id")
	}
	must(t, "device B to pull initial item",
		vaultscreen.WaitUntil("device B item pull", syncPollTimeout, func() (bool, error) {
			devB.ok(t, "vault.sync.now", nil)
			if item, code := devB.call(t, "vault.get", map[string]any{"id": itemID}); code == "" && item["title"] == "Synced Shared Login" {
				return true, nil
			}
			return false, fmt.Errorf("item not yet present on device B")
		}))
	if got := devB.ok(t, "vault.reveal", map[string]any{"id": itemID, "field": "password"})["value"]; got != initialSecret {
		t.Fatal("device B revealed a different initial password than device A saved")
	}

	// Edit on both devices without syncing in between to create a genuine conflict.
	itemA := devA.ok(t, "vault.get", map[string]any{"id": itemID})
	itemB := devB.ok(t, "vault.get", map[string]any{"id": itemID})
	revA, _ := itemA["revision"].(float64)
	revB, _ := itemB["revision"].(float64)

	secretA := canary.New(canaryPrefix, "conflict-a").Text()
	secretB := canary.New(canaryPrefix, "conflict-b").Text()
	devA.ok(t, "vault.edit", map[string]any{
		"id":                itemID,
		"expected_revision": revA,
		"title":             "Conflict Winner From Device A",
		"set_secrets":       map[string]any{"password": secretA},
	})
	devB.ok(t, "vault.edit", map[string]any{
		"id":                itemID,
		"expected_revision": revB,
		"title":             "Conflict Branch From Device B",
		"set_secrets":       map[string]any{"password": secretB},
	})

	// Push both branches so device A observes the conflict, then resolve in favor of Device A's branch.
	waitSyncReady(t, devB, "device B push concurrent edit")
	waitSyncReady(t, devA, "device A sync concurrent edit")

	var winningRevision string
	must(t, "device A to detect the conflict",
		vaultscreen.WaitUntil("conflict list on device A", syncPollTimeout, func() (bool, error) {
			devA.ok(t, "vault.sync.now", nil)
			conflicts, _ := devA.ok(t, "vault.conflicts", nil)["conflicts"].([]any)
			for _, raw := range conflicts {
				c := fixtureObject(t, raw, "conflict")
				if c["id"] != itemID {
					continue
				}
				heads, _ := c["heads"].([]any)
				if len(heads) < 2 {
					return false, fmt.Errorf("expected >=2 conflict heads, got %d", len(heads))
				}
				for _, h := range heads {
					head := fixtureObject(t, h, "conflict head")
					summary, _ := head["summary"].(map[string]any)
					if summary != nil && summary["title"] == "Conflict Winner From Device A" {
						winningRevision = fixtureText(t, head, "revision")
						return true, nil
					}
				}
			}
			return false, fmt.Errorf("conflict for item not yet listed")
		}))

	resolved := devA.ok(t, "vault.resolve", map[string]any{"id": itemID, "revision": winningRevision})
	if resolved["resolved"] != true {
		t.Fatal("vault.resolve did not report resolved=true")
	}
	waitSyncReady(t, devA, "device A push conflict resolution")

	// Device B converges on the resolved revision and drops the conflict.
	must(t, "device B to converge on resolved conflict",
		vaultscreen.WaitUntil("device B conflict convergence", syncPollTimeout, func() (bool, error) {
			devB.ok(t, "vault.sync.now", nil)
			item := devB.ok(t, "vault.get", map[string]any{"id": itemID})
			conflicts, _ := devB.ok(t, "vault.conflicts", nil)["conflicts"].([]any)
			if item["title"] == "Conflict Winner From Device A" && len(conflicts) == 0 {
				return true, nil
			}
			return false, fmt.Errorf("title=%v conflicts=%d", item["title"], len(conflicts))
		}))
	if got := devB.ok(t, "vault.reveal", map[string]any{"id": itemID, "field": "password"})["value"]; got != secretA {
		t.Fatal("device B did not converge on the winning branch secret")
	}
}

// J-011: verify offline edit queueing & reconciliation on reconnect, device revocation with collection key rotation,
// and Recovery Kit registration, rotation, and fresh-profile recovery.
// rk-test: contract
func TestSyncOfflineQueueDeviceRevocationAndRecoveryKit(t *testing.T) {
	needsJourneys(t)
	srv := requireSyncServer(t)
	testrun.HoldLock(t, runLock, appID+":J-011")
	engine := devEngine(t)

	runA := testrun.NewRun(t, runEnv)
	rootA := testrun.ProveFolder(t, engine, testerProof(t, runA))
	runB := testrun.NewRun(t, runEnv)
	rootB := testrun.ProveFolder(t, engine, testerProof(t, runB))

	devA := startSyntheticSidecarForRun(t, engine, runA, rootA)
	defer devA.end(t)
	devB := startSyntheticSidecarForRun(t, engine, runB, rootB)
	defer devB.end(t)

	password := canary.New(canaryPrefix, "sync-revoke").Text()
	kit := fixtureText(t, devA.ok(t, "vault.create", map[string]any{"password": password}), "secret_key")
	account := fixtureText(t, devA.ok(t, "vault.recovery.kit", map[string]any{"reveal": false}), "account")

	devA.ok(t, "vault.sync.set_token", map[string]any{"token": srv.bearerFor(t, account)})
	devA.ok(t, "vault.sync.configure", map[string]any{"host": srv.host})
	waitSyncReady(t, devA, "device A enrol")
	deviceBID := pairSecondDevice(t, devA, devB, srv, account, password, kit)

	// 1. Offline queue: temporarily pause sync on Device A, save an item offline, then reconnect and reconcile.
	devA.ok(t, "vault.sync.configure", map[string]any{"host": ""})
	if off := devA.ok(t, "vault.sync.status", nil); off["state"] != "off" {
		t.Fatalf("expected sync state off while disconnected, got %v", off["state"])
	}
	collection := personalCollectionID(t, devA)
	offlineSecret := canary.New(canaryPrefix, "offline-edit").Text()
	offlineItem := devA.ok(t, "vault.save", map[string]any{
		"collection": collection,
		"kind":       "login",
		"title":      "Queued While Offline",
		"username":   "offline-user",
		"origins":    []string{"https://offline-queue.invalid"},
		"secrets":    map[string]any{"password": offlineSecret},
	})
	offlineID := fixtureText(t, offlineItem, "id")

	// Reconnect Device A and confirm Device B receives the queued item.
	devA.ok(t, "vault.sync.configure", map[string]any{"host": srv.host})
	waitSyncReady(t, devA, "device A reconnect and flush offline queue")
	must(t, "device B to receive offline-queued item",
		vaultscreen.WaitUntil("device B offline item pull", syncPollTimeout, func() (bool, error) {
			devB.ok(t, "vault.sync.now", nil)
			if item, code := devB.call(t, "vault.get", map[string]any{"id": offlineID}); code == "" && item["title"] == "Queued While Offline" {
				return true, nil
			}
			return false, fmt.Errorf("offline item not yet synced to device B")
		}))

	// 2. Device revocation: Device A revokes Device B, rotating collection keys so post-revocation writes stay hidden.
	revoked := devA.ok(t, "vault.sync.revoke", map[string]any{"device": deviceBID})
	if revoked["revoked"] != deviceBID {
		t.Fatal("vault.sync.revoke did not report the revoked device id")
	}
	if rotated, _ := revoked["rotated_collections"].(float64); rotated < 1 {
		t.Fatalf("expected at least 1 rotated collection on revocation, got %v", revoked["rotated_collections"])
	}
	devices, _ := devA.ok(t, "vault.sync.devices", nil)["devices"].([]any)
	foundRevoked := false
	for _, raw := range devices {
		d := fixtureObject(t, raw, "device")
		if d["id"] == deviceBID && d["status"] == "revoked" {
			foundRevoked = true
		}
	}
	if !foundRevoked {
		t.Fatal("revoked device B did not appear with status=revoked in vault.sync.devices")
	}

	postRevokeSecret := canary.New(canaryPrefix, "post-revoke").Text()
	postRevokeItem := devA.ok(t, "vault.save", map[string]any{
		"collection": collection,
		"kind":       "login",
		"title":      "Saved After Revocation",
		"username":   "post-revoke-user",
		"origins":    []string{"https://post-revoke.invalid"},
		"secrets":    map[string]any{"password": postRevokeSecret},
	})
	postRevokeID := fixtureText(t, postRevokeItem, "id")
	waitSyncReady(t, devA, "device A push post-revocation item")

	// Device B must not be able to read the post-revocation item.
	_, _ = devB.call(t, "vault.sync.now", nil)
	if _, code := devB.call(t, "vault.get", map[string]any{"id": postRevokeID}); code == "" {
		t.Fatal("revoked device B unexpectedly read an item written after revocation")
	}

	// 3. Recovery Kit registration, rotation, and fresh-profile recovery via sealed backup + Emergency Kit Secret Key.
	setup := devA.ok(t, "vault.recovery.setup", nil)
	firstCode := fixtureText(t, setup, "code")
	if !strings.HasPrefix(firstCode, "RPR1-") {
		t.Fatal("vault.recovery.setup did not return an RPR1- recovery code")
	}
	recStatus := devA.ok(t, "vault.recovery.status", nil)
	if recStatus["state"] != "active" {
		t.Fatalf("expected recovery state active after setup, got %v", recStatus["state"])
	}
	gen1, _ := recStatus["generation"].(float64)
	if gen1 < 1 {
		t.Fatalf("expected recovery generation >= 1, got %v", recStatus["generation"])
	}

	kitInfo := devA.ok(t, "vault.recovery.kit", map[string]any{"reveal": true})
	if kitInfo["account"] != account || kitInfo["has_secret_key"] != true {
		t.Fatal("vault.recovery.kit did not report the active account and stored Secret Key")
	}
	revealedKit := fixtureText(t, kitInfo, "secret_key")
	if revealedKit != kit {
		t.Fatal("vault.recovery.kit returned a Secret Key different from vault creation")
	}

	rotatedCode := devA.ok(t, "vault.recovery.rotate", nil)
	secondCode := fixtureText(t, rotatedCode, "code")
	if !strings.HasPrefix(secondCode, "RPR1-") || secondCode == firstCode {
		t.Fatal("vault.recovery.rotate did not issue a distinct recovery code")
	}
	if gen2, _ := rotatedCode["generation"].(float64); gen2 <= gen1 {
		t.Fatalf("expected rotated recovery generation > %v, got %v", gen1, rotatedCode["generation"])
	}

	// Export sealed recovery backup and recover into a clean third synthetic profile using password + Recovery Kit.
	backupFile := filepath.Join(t.TempDir(), "recovery-kit-witness.rkbackup")
	devA.ok(t, "vault.backup.export", map[string]any{"path": backupFile})

	runC := testrun.NewRun(t, runEnv)
	rootC := testrun.ProveFolder(t, engine, testerProof(t, runC))
	devC := startSyntheticSidecarForRun(t, engine, runC, rootC)
	defer devC.end(t)

	restored := devC.ok(t, "vault.backup.restore", map[string]any{
		"path":           backupFile,
		"password":       password,
		"secret_key_kit": revealedKit,
	})
	if restored["restored"] != true || restored["unlocked"] != false {
		t.Fatal("Recovery Kit restore did not leave a locked recovered vault")
	}
	devC.ok(t, "vault.unlock", map[string]any{"password": password, "secret_key": revealedKit})
	if got := devC.ok(t, "vault.reveal", map[string]any{"id": postRevokeID, "field": "password"})["value"]; got != postRevokeSecret {
		t.Fatal("recovered profile did not hold the exact post-revocation secret")
	}
}
