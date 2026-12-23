# App boundary check, 2026-12-22

Commit a2c7f9e, read only. Six independent reviewers: three found, three tried to refute. 57 claims: 51 hold, 5 refuted, 1 unsure.
Rule: `rightkit/docs/APP-BOUNDARY.md`. Nothing here was built or run; partly read files are not covered.

## rust-core

### [holds] src-tauri/src/services.rs:116
STRONG. DeviceIds (lines 115-127) hand-writes the licence client's DeviceIdSource over DeviceService<CredentialStore>, including the id hash. RightKit already ships this impl: rightkit-device/src/credentials.rs:211, behind feature `license-client`. It is present in the pinned version 0.5.3; src-tauri/Cargo.toml:40 enables only `credentials`.

Challenge: Rule: "An app repository may not contain logic: state machines, data handling, calls to the engine, business rules." The published rightkit-device 0.5.3 in the cargo registry has the same impl at src/credentials.rs:210-211 behind `license-client`. Both bodies use get_or_create plus device_id_hash. src-tauri/Cargo.toml enables only `credentials`. The wrapper adds no RightPass value, so it is a removable duplicate.

### [holds] src-tauri/src/services.rs:64
STRONG. legal_manifest() (lines 64-93) parses the bundled legal manifest JSON and maps each document into DeclaredDocument. RightKit owns the same parsing in LegalManifest::from_json and from_browser_manifest_json (rightkit-tauri-shell/src/host/legal.rs:219 and :251). The latter is in the pinned 0.8.15. Difference to preserve: the app takes the digest from legal-contract.json and refuses a manifest/contract version mismatch, while RightKit computes the digest from the documents. The mismatch check would need a generic home.

Challenge: Rule: the app may not contain "data handling". LegalManifest::from_json (legal.rs:219) and from_browser_manifest_json (:251) are both in the published 0.8.15, and the latter maps the same six fields. Only the include_str! inputs are configuration. The app's one extra is checking the manifest version against the contract and taking the contract's digest. That check is generic too, but RightKit's constructors do not do it, so it must be kept when moving.

### [holds] crates/browser-host/src/main.rs:35
STRONG. run() and main() (lines 35-90) reimplement the native-messaging host program: argument admission, manifest and allowlist loading, lockdown wiring, the bounded frame loop, no resynchronising after a bad frame, and exit codes. The loop at 67-77 matches the one in rightkit-vault-native-host/src/main.rs:63-73. RightKit has it only in a binary with RightPass names hard-coded (SERVICE "rightpass-vault"), so there is no library entry point to call.

Challenge: Rule: "Add the generic piece to the mandatory package. Do not put it in the app's own package". The admission, lockdown wiring, frame loop and exit codes nearly duplicate rightkit-vault-native-host/src/main.rs. That crate's lib exposes only frame, identity, protocol, register and upstream, with no run entry point. Its binary hard-codes "rightpass-vault" and "rightpass-engine". The copies already differ: the app resolves manifest_dir(&dir) for macOS bundles, while the RightKit binary reads manifests from &dir. Only the service, app label and engine name are app configuration.

### [holds] crates/cli/src/main.rs:356
STRONG. filter_list and matches_query (lines 354-384) implement item search for `rp list --query`: lower-case substring over title, username, collection and origins. RightKit owns item search in rightkit-password-vault/src/search.rs:123 (folding, all-words matching, tags, folders, ranking), whose header says it exists "so the CLI and the browser client rank the same items the same way". The CLI therefore matches differently from the shared search, for example on accents and multi-word queries. `vault.search` is not in the broker's CLI_METHODS (rightkit-password-vault/src/broker.rs:48-54), so the fix needs a RightKit change as well.

Challenge: Rule: no "data handling" or "business rules" in the app. filter_list and matches_query decide which items match, using a lower-cased substring over title, username, collection and origins. rightkit-password-vault/src/search.rs:123 owns item search, with folding and all-words matching, and its header names the CLI as a consumer. Results therefore differ on accents and multi-word queries. CLI_METHODS (broker.rs:48-54) has no vault.search. I did not check whether the pure search() could instead be called client-side on the list reply, so the claim that a RightKit change is required is unproven.

### [holds] crates/cli/src/main.rs:111
STRONG. by_code() (lines 110-132) rebuilds the error-code-to-status table that RightKit's private classify() owns (rightkit-password-vault/src/client.rs:203). VaultClient::owner_call returns the status with the code, but the Engine adapter at 137-145 drops the status and this table reconstructs it. It has already drifted: `host_handoff` and `suite_unresolved` are missing, so both are reported as `host_error` on the read, totp, run and inject paths. The status stays TransportFailure, so the exit code is unaffected.

Challenge: Rule: no "business rules" in the app. The table repeats the private classify() at rightkit-password-vault/src/client.rs:203. It is needed because the adapter at main.rs:137-145 discards the status that owner_call returned. Drift is confirmed: classify has host_handoff and suite_unresolved, KNOWN has neither, and broker() at :204 also sends connect errors through by_code, so both become host_error. The status stays TransportFailure, so the impact is a wrong code, not a wrong exit code.

### [holds] crates/engine/src/lib.rs:207
STRONG. watch_session and lock_or_exit (lines 195-236) decide when vault keys are dropped: lock on session lock, suspend, sign-out and any unknown power event, lock again in the pre-sleep hook, do nothing on resume, and end the process if locking fails. My search of the published crates found no equivalent outside rightkit-power's own event source.

Challenge: Rule: no "state machines" or "business rules" in the app. The code maps power events to key-dropping, adds a pre-sleep hook and exits if locking fails. Only the thread name and log prefix are RightPass-specific. No published caller of Broker::lock_now exists beyond its definition (broker.rs:434). The nearest equivalent, rightkit-mail-tauri/src/auto_lock.rs, is tied to the mail engine and app lock, so it is not a drop-in. It does show that this kind of policy already lives in RightKit.

### [holds] crates/engine/src/agents.rs:17
STRONG. SSH_RELEVANT, NotifyingHook and EngineDirectory (lines 16-24 and 64-122) decide which agent methods can change the set of SSH endpoints, wake the SSH host after them and on lock, and adapt AgentEngine to SshDirectory. RightKit owns both sides: AgentEngine::ssh_principals (rightkit-vault-agent/src/agent.rs:2811) and SshDirectory/SshWake (rightkit-vault-engine/src/ssh.rs:36 and :47).

Challenge: Rule: no "calls to the engine" or "business rules" in the app. EngineDirectory only forwards to AgentEngine::ssh_principals and ssh_signer. NotifyingHook forwards and pokes SshWake after five hard-coded rightkit-vault-agent methods. All the types are RightKit's, and no published crate implements SshDirectory outside its definition in rightkit-vault-engine/src/ssh.rs. A missed method would be masked only by the 3 s RECONCILE_TICK. AgentAccess::new, which selects connectors and the halt file, is legitimate configuration and is outside the cited ranges.

### [holds] src-tauri/src/quickfill.rs:273
STRONG. The Windows quick-fill flow: fill() (273-352), with matches() (202-248), reveal_password() (252-271) and the one-at-a-time guard (64-80). It orders target pinning, engine match, picker, re-proof, reveal and typing; parses match replies; keeps only items with a password; and infers a locked vault from error text starting with "locked". RightKit supplies only the primitives (rightkit-automation/src/desktop/verified_fill.rs).

Challenge: Rule: no "state machines" or "calls to the engine" in the app. fill() enforces a security order of capture, vault.matches, picker, arm, vault.reveal, then type. matches() parses replies and filters on secret_fields, and lock state is inferred from error text starting with "locked". verified_fill.rs supplies only the primitives. The notices, labels, chord, item cap and window opening are app copy or configuration and can stay as inputs. Being Windows-only does not make the sequence platform glue, because the platform calls are already in RightKit.

### [holds] src-tauri/src/quickfill.rs:51
STRONG. The BROWSERS table and trusted_browser()/page_origin() (lines 48-58 and 166-193) decide which browsers' reported page origin is trusted, by image name and exact Authenticode signer. I found no equivalent signer table in the published crates.

Challenge: Rule: no "business rules" in the app. Best counter-argument: verified_fill.rs says "the host verifies a browser's Authenticode signer before it trusts a page origin", and a table could be passed as configuration. That assigns the duty to the caller but does not exempt the logic from the boundary rule. trusted_browser() and the origin gate are generic trust decisions, and the signer names are facts about third parties. I found no signer table in the published crates or packages. Only the refusal wording is app copy.

### [holds] crates/cli/src/main.rs:252
BORDERLINE. inject(), with read() and text_of() (lines 221-235 and 252-297), sequences the owner-approved template fill: bounded read, plan, refuse an existing output before spending an approval, ask, render, private write. rightkit-vault-cli exposes plan, ask, render and write_private separately, but has a complete flow only for `run` (rightkit-vault-cli/src/run.rs:24).

Challenge: Holds, but it is the weakest claim. The rule defines composition as pages, onboarding steps, settings sections and shell arrangement, not an engine-calling flow, and it bars "data handling, calls to the engine". inject() contains reusable rules: the 1 MiB bounded read, refusing an existing output before spending an approval, skipping the ask when there are no refs, and a private write. rightkit-vault-cli exports plan, ask, render and write_private but a full flow only for run (run.rs:24). Each step is already a RightKit call, so the misplaced part is small. The stderr text and the status codes are app output.

## platform

### [holds] apple/Sources/RightPassProviderCore/AssertionChecks.swift:10
AuthenticatorDataCheck, AssertionCheck (46) and VerifiedBackend (110) implement the WebAuthn answer checks in Swift: RP ID hash, UP/UV/AT flags, attested credential id, zero AAGUID, DER signature bounds and user handle.

Challenge: APP-BOUNDARY.md: 'An app repository may not contain logic: state machines, data handling, calls to the engine, business rules.' The file imports only CryptoKit and Foundation. Lines 19-43 and 57-76 repeat rightkit-passkeys src/plugin/answer.rs:60 (check_authenticator_data), :92 (check_attested_credential), :118 and :128 (check_der_signature). It decides whether an answer is released, so it is not platform glue. The user-handle and password checks (61-64, 120-123) are extra rules, also generic.

### [holds] apple/Sources/RightPassProviderCore/AssertionChecks.swift:83
AttestationObject.none hand-encodes the CTAP2 CBOR attestation object, including its own byte-string length encoder (100).

Challenge: Pure CTAP2 encoding with no Apple API, which is 'data handling' under the rule. byteStringHeader (100-105) re-implements the length head that rightkit-passkeys src/plugin/cbor.rs already has (head :268, bstr :303, tstr :309, map_header :320). Swift cannot call those today without an ABI export, but that is a missing RightKit piece, not a reason to keep it in the app.

### [holds] apple/Sources/RightPassProviderCore/IdentitySync.swift:35
IdentitySyncPlan and IdentitySyncCoordinator (74) decide when the system identity store is replaced, cleared or left alone, skip unchanged listings, and define retryable failures.

Challenge: The rule bars 'state machines'. Lines 35-46 are a trigger/policy table and 74-131 an actor with lastApplied state, skip rules and failure outcomes. The platform calls are behind IdentityStoreClient (54), so this file is not glue. No RightPass content; only the IdentityClearPolicy value is app configuration. My reading of RightKitCredentialProvider showed no identity-store sync.

### [holds] apple/Sources/RightPassProviderCore/Identities.swift:21
ServiceIdentifierValue parses origins into system service identifiers and back. IdentityRecord.records (139) decides which logins and passkeys are offered, dropping non-fillable ones.

Challenge: Foundation-only parsing and selection. It decodes the listing that rightkit-vault-provider produces (session.rs:254 identities_json), refuses other versions (124-128), converts origins to identifiers (21-39) and drops non-fillable passkeys (147). The AuthenticationServices mapping is elsewhere, as the comment at 131-132 says. This is data handling under the rule.

### [holds] apple/Sources/RightPassProviderCore/ProviderConfiguration.swift:61
ServiceOrigin.normalize is an https-origin normalizer. It feeds the login candidate filter in VaultCopyBackend.swift:203-211 and the origin accepted for saves and passkey creation in VaultWriter.swift:17-20.

Challenge: A second origin parser. RightKit owns this in rightkit-password-vault src/matcher.rs:169 (WebOrigin::parse), which has stricter refusals such as whitespace, control characters and a length cap. The comment at 59-60 says it mirrors the vault's parser. It also gates VaultWriter.swift:17-20, so it is not only a display filter. The vault rechecks the exact origin on a fill, which limits the harm but not the ownership problem.

### [refuted] apple/Sources/RightPassProviderCore/ProviderConfiguration.swift:71
VaultCopyStatus maps numeric provider status codes to meanings: not enrolled, key mismatch, stale record or refusal.

Challenge: This is the error half of the app's C ABI wrapper: a flat table from RPA_* codes to the app's own ProviderError, with no decision about vault data. rightkit-vault-provider README.md:5 assigns that to the app: 'An app's boundary (its JNI exports, its C functions, its Swift wrapper) stays in the app'. RightKit already owns the codes (status.rs). It would follow ProviderError if the Swift core moves, but it is not a separate violation.

### [holds] apple/Sources/RightPassProviderCore/EngineBackend.swift:30
EnginePasskeyBackend builds the vault.passkey.* requests, parses the answers and classifies error codes (148). FallbackBackend (180) decides which failures may be retried on another path.

Challenge: The rule names 'calls to the engine'. The transport is a separate protocol (15-19), so what remains is request building (71-78, 97-112), answer parsing (80-88, 114-121), error classification (148-166) and the fallback rule (180-195). rightkit-passkeys src/plugin/engine.rs owns the same wire logic: create_params :109, get_params :130, parse_created :199, parse_assertion :231. Method names and prompt text are app configuration and copy.

### [holds] apple/Sources/RightPassProviderCore/Base64URL.swift:4
A strict base64url encoder and decoder.

Challenge: Generic data handling with no app or platform content. RightKitSwift already has both halves, but neither is public: the encoder at RightKitOAuth/PKCE.swift:84 and a decoder at RightKitLicense/LicenseToken.swift:196, which the claim missed. That decoder is not strict about the alphabet, so this strict one is the version to promote. Very low weight.

### [refuted] apple/Sources/RightPassAppleGlue/VaultWriter.swift:76
createPasskey validates the request, generates a challenge, builds caller facts and WebAuthn creation options (171-201), and parses the registration response.

Challenge: This is the Swift wrapper around rpa_passkey_create: C strings, key zeroing, and JSON in the shape the Rust side dictates (147). Rust validates the caller and options and creates the credential. rightkit-vault-provider README.md:5 says the app's 'Swift wrapper' stays in the app and calls these functions. The local checks at 79-81 only refuse early, and the comment at 86 says the challenge is not signed over on this path. Residue: the ES256 pre-check is a small duplicate.

### [holds] apple/Sources/RightPassAppleGlue/HostEnrollment.swift:37
VaultCopyEnrollment enforces a minimum key protection, the write order (file, then key) and the removal order (key, then file). ProviderSyncHost.swift:80 adds install, session key, then identity sync.

Challenge: The file and Keychain calls are glue, but the substance is policy: refuse below a minimum protection (38-40), write the file then the key (47-55), remove the key then the file (61-65). ProviderSyncHost.swift:80-85 adds the order of install, session key, then identity sync. These are business rules under the rule, with no RightPass content beyond the ProviderConfiguration values.

### [holds] apple/Sources/RightPassAppleGlue/RootKeyStore.swift:70
RightKitRootKeyStore.read requires a fresh biometrics-only evaluation, reads a 32-byte key with that context, and classifies cancel, failed, re-enrolled and not-enrolled.

Challenge: The store wraps RightKitCredentials, but read() adds generic policy: biometrics only, a fresh context per call, a 32-byte check, and classification of cancel, failure and changed biometry (71-97). Lines 42-45 name the gap as a RightKitCredentials seam. The rule's section on missing pieces says: 'Add the generic piece to the mandatory package. Do not put it in the app's own package'. Moderate weight, since much of the body is LocalAuthentication calls.

### [holds] apple/Sources/RightPassAppleGlue/RightPassProviderController.swift:165
The base controller enforces one request at a time, always wraps the backend in verification, removes stale identities, and routes errors to system codes (188).

Challenge: RightKitSwift already ships this lifecycle in RightKitCredentialProviderController: request mapping, one request in flight, and error-to-system-code routing. That file is guarded by os(iOS) and handles passkey requests only. The app re-implements it and adds passwords, the credential list, macOS and stale-identity removal (165-201). Those are generic pieces to add to the package. Messages and SwiftUI views (238-322) may stay.

### [holds] android/app/src/main/kotlin/com/orthiclabs/rightpass/android/DeviceUnlockKey.kt:64
A biometric, auth-per-use Keystore key that wraps the vault root key: key policy, StrongBox fallback, versioned blob format, enrolment, invalidation and retirement.

Challenge: It defines a sealed-blob format (256-284), key policy with StrongBox fallback (221-252), and enrol, invalidate and retire transitions (96-99, 138-146, 287-294). That is crypto and a state machine, not wiring. RightKitKeystore.kt states its key 'requires no user authentication', and the rightkit-credentials README says its Android biometric bridge uses no CryptoObject, so neither covers this. Alias, AAD, file name and prompt text are parameters.

### [holds] android/app/src/main/kotlin/com/orthiclabs/rightpass/android/autofill/FormParser.kt:36
Finds username and password fields by hints, input type, HTML type and field order; skips hidden fields; refuses non-https pages; bounds the walk.

Challenge: Reading AssistStructure is platform code, but the field heuristics (76-86, 91-114), the https-only page rule (43-48) and the walk bounds are parsing and business rules. My search of RightKit crates and packages found no AssistStructure equivalent. RightKit already owns form handling for the browser side in packages/vault-extension-core/src/forms.ts, which supports the same ownership here.

### [holds] android/app/src/main/kotlin/com/orthiclabs/rightpass/android/AssetLinks.kt:30
Validates the RP host and fetches assetlinks.json with https only, no redirects, a 5 s timeout, a 256 KiB cap and no cache.

Challenge: The best counter-argument is rightkit-vault-provider assetlinks.rs, which says 'The host fetches the file over https with no redirect'. That assigns the network call to the host, not the policy. The host-name rule (27-31), the size cap that repeats MAX_TEXT, the no-cache rule and the 200-only rule are generic security decisions any Android host needs. Moderate weight. PrivilegedAllowlist.load is asset loading and may stay.

### [holds] android/app/src/main/kotlin/com/orthiclabs/rightpass/android/provider/CallerPreparation.kt:23
Decides whether a caller is refused before the prompt: the privileged path, or a readable rp_id, fetched assetlinks, exactly one signer and a confirmed binding.

Challenge: It sequences a trust decision and refuses callers (30-40), which is a business rule. One correction: the single-signer rule is not the app's own. rightkit-vault-provider caller.rs:19-21 already requires exactly one signing certificate, so line 37 is a duplicate. The relying-party and binding decisions are delegated to Rust, and Rust decides again when signing, so weight is low to moderate.

### [holds] android/app/src/main/kotlin/com/orthiclabs/rightpass/android/ItemIndex.kt:64
Parses the fill-items answer into rows (31) and runs a case-insensitive, all-terms search over title, cardholder, last four and address lines.

Challenge: The file says 'Pure: no Android types' (26). It parses the fill-items answer (31-61) and runs an all-terms search (64-68), which is data handling. RightKit already owns vault search in rightkit-password-vault src/search.rs:123, also requiring every word but with character folding and ranking, so results can differ between apps. That search takes ItemSummary, not these card and address rows, so an adapter is needed.

### [holds] android/app/src/main/kotlin/com/orthiclabs/rightpass/android/autofill/PendingSave.kt:12
A single-slot, take-once, two-minute in-memory holder for a login waiting to be saved.

Challenge: A take-once, two-minute hold on a password is secret-handling policy, not wiring. RightKit already owns the same rule for the browser side: packages/vault-extension-core/src/pendingSave.ts has HOLD_TTL_MS = 120_000 and take-once semantics. Low weight because the class is very small.

### [holds] android/app/src/main/kotlin/com/orthiclabs/rightpass/android/MainActivity.kt:97
The enrol, re-enrol, locked and unlocked state machine is inside the activity: lock epoch that drops late results (97-142), failure transitions (144-168), and root-key hand-off and wiping (171-228).

Challenge: The defence is that Mode only selects a screen (248-252) and the notices are copy, which may stay. But the epoch guard that drops late results (99, 130, 190), the failure transitions (144-168) and the key hand-off and wiping (118-141, 183-228) are a state machine plus engine calls, both named in the rule. Judgement call, moderate confidence: move the controller and leave the views and strings.

### [refuted] crates/win-passkey/src/win/bcrypt.rs:49
verify_digest selects the algorithm and padding and verifies OS signatures through CNG. OsVerifier (124) caches the signing key and refetches it once after a failure.

Challenge: rightkit-passkeys src/plugin/mod.rs:5-7 draws this line explicitly: 'The platform glue (the COM server, the CNG signature call, the plugin API binding, the verification prompt, registration) ... stay with the app'. Key classification, digest and signature bounds already come from RightKit's plugin::verify through the re-export in src/verify.rs. What remains is CNG calls behind the RequestVerifier seam. The one-refetch key cache (124-146) is small OS-key handling.

### [refuted] crates/win-passkey/src/win/hello.rs:43
HelloPrompter decides Verified, NotVerified or Cancelled: key fetched before the prompt, cancel checks on both sides, and the result signature verified over the request digest.

Challenge: rightkit-passkeys src/plugin/mod.rs:5-7 lists 'the verification prompt' as platform glue that stays with the app. This implements RightKit's Prompter seam over WebAuthNPluginPerformUserVerification and maps its result to RightKit's Verdict. The ceremony, prompt content and refusal rules are in RightKit's ceremony.rs. The cancel checks and signature check here are the seam's required handling of an OS result.

### [holds] crates/win-passkey/src/engine.rs:36
classify maps service error codes to EngineFailure. DaemonEngine::call (89) adds a method allowlist, reconnect on demand and host-identity failure handling.

Challenge: Holds for classify (36-49) only. It maps codes defined by RightKit (rightkit-daemon constants, and rightkit-vault-engine src/passkey.rs:122) to RightKit's own EngineFailure, so it is a RightKit-to-RightKit table with a second copy at EngineBackend.swift:148. DaemonEngine::call (89-108) is refuted: rightkit-passkeys src/plugin/mod.rs:6-7 says 'the app's connection to its signing service' stays with the app, and request building and parsing are already in RightKit.

### [refuted] crates/win-passkey/src/win/com.rs:54
Activity counts objects and locks and decides when the COM server has been idle long enough to exit.

Challenge: rightkit-passkeys src/plugin/mod.rs:5-7 names 'the COM server' as platform glue that stays with the app. Activity (54-106) is that server's object and lock count with an idle wait, updated by the COM objects' creation and drop. It makes no vault, passkey or caller decision. It could be shared if a second COM server appears, but it is process-lifetime glue, not business logic.

## frontend

### [holds] web/src/enroll/worker.ts:208
Browser pairing state machine. It orders relay messages, rejects replays, holds an early draft, expires the session, parses the bundle and persists the join (lines 148-278). The native equivalent already lives in RightKit: crates/rightkit-vault-sync/src/driver/join.rs and relay.rs.

Challenge: Lines 208-278 are a protocol state machine: replay check (224), held draft (225), step gating (228-245), expiry (211), and persistence through persistJoin (149-165). APP-BOUNDARY.md: "An app repository may not contain logic: state machines, data handling, calls to the engine, business rules." The native equivalent is already in rightkit-vault-sync/src/driver/join.rs, whose header says its checks are the web vault's. The vault-web README line saying pairing "stay[s] in the app" loses, because APP-BOUNDARY says "this file wins". The cryptography is already in the wasm core; the sequencing is not.

### [holds] web/src/enroll/worker.ts:323
Roster reconciliation and revocation policy. A verified revoke writes a marker and then wipes, an absent device is refused without a wipe, and the pin advances. web/src/enroll/revocation.ts:29-49 adds the rule to lock but not wipe on the server's word alone. No caller of the exported reconcileRoster or serverSaysRevoked was found in web/src.

Challenge: Lines 328-341 decide wipe, refuse or advance the pin. That is security policy, not glue. A search of web/src confirmed that reconcileRoster and serverSaysRevoked in revocation.ts have no caller outside that file. So the policy is also unwired: as the code stands, nothing in web/src triggers the revocation wipe or lock.

### [holds] web/src/enroll/worker.ts:364
Passkey (PRF) remembered-browser enrollment: a begin, register, verify state machine with a time window, a canary proof and a trial open before storing (lines 357-445). The app sets PRF_UNLOCK_WIRED = true (web/src/enroll/types.ts:10), but the vault-web README line 108 says the worker has no unlock_prf command, and I found no unlock caller in web/src.

Challenge: prfBegin, prfRegister and prfVerify (364-439) are a timed, staged state machine with a canary and a trial open. The unlock gap is confirmed: unlock_prf appears in web/src only as a type and in comments, and not at all in vault-web/src. PRF_UNLOCK_WIRED is true and PrfPanel.tsx:57 gates only on that flag and WebAuthn support, so the panel can enroll a passkey that nothing can use to unlock. The rpName and userName strings at 387-389 are app copy and should become parameters.

### [holds] web/src/enroll/transport.ts:47
Hardened HTTP client plus the pairing-mailbox and recovery sign-in protocol for the RightKit sync worker (lines 21-176). It includes response validation and the recovery proof message format at line 142. The server builds the same proof string in packages/sync-worker/src/v2/recovery.ts:261.

Challenge: send(), response validation, the pairing mailbox calls and the recovery sign-in calls are the client half of the RightKit sync-worker routes; the file header names those routes as its contract. recoveryProofMessage (142-143) fixes a signed wire format. vault-web's createSyncFetch does not replace it: that is a synchronous fetch for the sync core. Only the VITE_SYNC_ORIGIN value is app configuration.

### [holds] web/src/enroll/store.ts:75
IndexedDB store for device keys, roster pin, PRF record and revocation marker. It has shape validators (lines 22-43), a monotonic pin rule (75-87) and a crash-safe wipe order (115-158).

Challenge: This is data handling: allowlist validators (22-43), a pin that may not go backwards and an account/root match (80-84), and marker-first wipe ordering (110-158). vault-web's store already has deviceKeys and pin records in its sync store, so this is a parallel store for the same kinds of data. The database name and the "RightPass tabs" message are app-specific and would become parameters.

### [holds] web/src/enroll/types.ts:69
Invitation parser for RPI1~account~slot~secret, protocol limits (lines 23-36), id and hex validators, and hex/base64url codecs (39-59). RightKit has its own invitation parser at crates/rightkit-vault-sync/src/driver/relay.rs:155, whose header comment points back at this app file.

Challenge: parseInvitation parses a shared wire format that RightKit also parses: Invitation::parse at rightkit-vault-sync/src/driver/relay.rs:155. relay.rs:14-15 cites this app file for the format, so a RightKit crate points to an app as its reference. The limits, validators and codecs serve the same protocol. The TypeScript interfaces alone would be minor.

### [holds] web/src/enroll/webauthn.ts:25
WebAuthn PRF ceremonies with local verification of client data, origin, challenge, user-presence and user-verification flags, credential id and output length (lines 25-109).

Challenge: The navigator.credentials calls are browser glue. checkClientData, checkFlags, the credential id match, the prf.enabled check and the 32-byte check (25-35, 69-74, 99-107) are generic accept/refuse security rules with no RightPass content; rp name and user name already arrive as options. I found no TypeScript equivalent in RightKit packages. rightkit-passkeys is Rust and does not cover the browser page.

### [holds] web/src/enroll/wasm-enroll.ts:125
Typed boundary over rightkit-vault-wasm for pairing, recovery proof, roster and PRF. It validates returned shapes, maps errors, zeroes buffers, repeats the rollback check at line 131 and requires the Secret Key at line 189. web/src/enroll/client.ts:15-71 is the matching worker RPC client.

Challenge: This is a typed engine boundary with shape validation, error mapping, buffer zeroing, a repeated rollback check (131) and a Secret Key requirement (189). The rule names "calls to the engine". vault-web's bindVaultWasm is the RightKit home for this layer over the same wasm module, but it lacks the pairing, proof, roster and PRF bindings. Those are the missing generic piece, which the rule says to add to the mandatory package.

### [holds] web/src/crypto/wasm.ts:83
App copy of vault-web's wasm boundary: ABI version, heap ceiling, MAX_REVISIONS, assertKdfSupported, error mapping and adapter. The published version is packages/vault-web/src/wasm.ts:28-34 and 210-222. In web/src, only wasm-enroll.ts imports this module, and it takes MAX_REVISIONS, assertKdfSupported and loadWasm. createVault, openVault, openVaultWithPrf and generatePassword have no callers there. web/src/crypto/types.ts:34-50 likewise restates the core's KDF bounds, key-derivation labels and envelope constants.

Challenge: This is a duplicate of published code: vault-web/src/wasm.ts has the same WASM_ABI_VERSION 3, 256 MiB ceiling, MAX_REVISIONS 50_000, CoreError, coded and assertKdfSupported with the same bounds test. The app already depends on @rightkit/vault-web 0.1.0 (web/package.json:20). createVault, openVaultWithPrf and generatePassword have no callers in web/src. The only importer found is wasm-enroll.ts:5. The dead adapter can be deleted, and the used parts taken from the package.

### [holds] web/src/ui/RecoveryFlow.tsx:71
Recovery orchestration inside screens. It prepares once per attempt, reuses the prepared entry, sends once and then unlocks (lines 64-104). web/src/ui/RecoveryFinish.tsx:28-43 repeats recovery.finish up to 20 times and branches on missing keys.

Challenge: The stages, forms and copy are legitimate app composition. The part that holds is narrower: prepare-once, send-once and retry with the same entry (64-96), and the bounded recovery.finish loop with the missingKeys branch (RecoveryFinish.tsx:28-43). These are protocol ordering rules; the comment says a retry must never prepare a second device. vault-web documents this sequence in its README but leaves the caller to implement it.

### [holds] web/src/ui/session.tsx:94
Vault session and auto-lock machine: idle timeout, checks on resume, page hide and back-forward cache restore, cross-tab lock broadcast, and lock ordering (lines 52-119).

Challenge: Lines 52-119 are a generic lock controller: idle expiry, visibility, pagehide, bfcache restore, cross-tab broadcast, and ordered secret teardown. vault-web's exports have LOCK_CHANNEL and VaultClient but no such controller. AUTO_LOCK_MS, messageOf (30-40) and the notice text are configuration and copy and should stay in the app.

### [holds] src/lib/clipboard.ts:44
Secret copy with a timed, verified clear. The web fallback tags the value with a keyed HMAC (lines 28-75). web/src/ui/clipboard.ts:13-48 is a second copy, and its header says it was "copied, not imported".

Challenge: The invoke calls are glue. The pending state, timer, keyed tag and clear-only-if-ours decision (28-75) are product-neutral. They exist twice: web/src/ui/clipboard.ts says it was "copied, not imported". The navigator.clipboard uses I listed in RightKit packages are in unrelated UI files, not a secret-copy helper. rightkit-clipboard covers only the native side.

### [holds] src/lib/reveal.ts:11
useTimedSecret: a revealed value that expires on a timer, on window hide and on unmount, and discards late replies (lines 11-57). web/src/ui/reveal.ts:11-57 is a copy, stated in its own comment.

Challenge: useTimedSecret is a headless state machine (epoch guard, timer, hide on visibility change and unmount) with no copy, markup or RightPass content. web/src/ui/reveal.ts says it was copied from this file. My search of RightKit packages found no equivalent. The 20-second value is configuration.

### [holds] extension/src/background.ts:373
Fill transaction: confirm lockdown, check tab and frame, describe the page, fetch the secret, re-confirm, re-check, then deliver. It is written out for login (373-411), card (433-472) and address (474-519), with an approval wait loop at 415-431.

Challenge: The strongest counterargument is that vault-extension-core's README gives the browser side to the app, and each verdict does come from the core. But the order (confirm, target, describe, fetch, re-confirm, unchanged, re-target, frameChanged, deliver) is itself the security rule, and it is written three times (373-411, 433-472, 474-519) plus the approval loop (415-431). The copies already differ: card and address take a second fillTarget after the final describe (455, 494), while login does not. Tab, message and host calls can be ports supplied by the app.

### [holds] extension/src/background.ts:150
Native-messaging RPC client: request ids, in-flight table, timeouts, protocol-version check, reply validation, and fail-all on disconnect (lines 88-166).

Challenge: Low severity. connectNative, the HOST name and the lock-event hook are platform glue and configuration. Request correlation, timeout, version check, reply validation and fail-all (88-166) are a generic client for the RightKit native host protocol. That is data handling, with nothing RightPass-specific beyond HOST.

### [holds] extension/src/content.ts:84
Page-side decisions: whether a field is visible to a person, by opacity, hit-test and label (84-96); which submit target counts, including formaction overrides (22-29); and what counts as a captured login, meaning one password or two equal ones (295-306).

Challenge: Holds in part. DOM reads, handles and writes are glue, and the file comment claims "no judgement of its own". These lines do make judgements: the opacity cutoff and hit-test (84-91), the cross-origin formaction override (22-29), and the one-or-two-equal-passwords capture rule (301-305). The core receives only the resulting `visible` flag and submit target, so it cannot apply or test those rules. The classic-script constraint is about bundling, not ownership. The banner text and style (45-72) are the app's.

### [holds] src/views/SyncView.tsx:312
Approver-side pairing step machine, by relay and by hand (lines 290-390), with a pairing-message parser at 298-305. JoinView.tsx:18-147 holds the new-device machine with its own parser copy, and WorkloadsPanel.tsx:16-23 and 128-187 holds a third parser and an enrollment machine.

Challenge: The wizard screens and copy are allowed composition, and the engine does the cryptographic checks. The controller logic is not presentation: polling gates and transitions (346-365), refusals that end a session (328-335), and parseMessage repeated in SyncView, JoinView and WorkloadsPanel. It has already drifted from the engine: driver/join.rs FATAL also drops the session on pairing_order, roster_invalid and bundle_invalid, but JoinView.tsx:65-74 resets on none of those, leaving the person on a step of a dead session.

### [holds] src/views/SyncView.tsx:16
Sync status classification. BAD_CODES decides which engine codes are serious. Line 91 decides that a halted sync may still run only for server_contradicts_roster. App.tsx:61-65 classifies the same status differently, by state only.

Challenge: The colour is the app's, but the severity set (16, 60) and the permitted-action rule (91) interpret engine codes. Line 91 restates the engine's own rule: mirror.rs:128 handles a manual run in a ServerContradictsRoster halt. The two classifiers do disagree: App.tsx:61-65 looks at state only, so a BAD_CODES code in state `backoff` is bad here and idle in the footer. State `error` is bad in the footer, but here only if its code is listed. The engine or a RightKit client should return severity and allowed actions.

### [holds] src/views/WorkloadsPanel.tsx:35
Builds workload aliases and grants from drafts (31-42) and enforces limits of 1-90 days, 1-1440 grace minutes and a six-digit code (182). The engine enforces the day and grace limits in crates/rightkit-vault-workload/src/owner.rs:476-484.

Challenge: Holds at low severity. The 1-90 day and 1-1440 minute literals at 182 duplicate limits enforced in rightkit-vault-workload/src/owner.rs issue(), so they can drift, though the engine remains the authority and a mismatch cannot widen a grant. toInput (35-42) also turns each ticked action into a standing grant, which is authorization-scope construction. Draft state, layout and labels are form wiring and stay.

### [holds] src/views/AgentsView.tsx:157
Agent approval rules: what counts as a one-time request, refusing approval of a truncated exact request (159, 169), a hard-coded ten-minute one-time window that mirrors the engine (29), and mapping receipt decision and status strings to an outcome (344-349).

Challenge: This is more serious than claimed. The refusal to approve a truncated exact request (159, 169, 253) appears to exist only in this view. The engine computes `complete` when listing approvals (agent.rs:3043), but the one-time branch of its decide path (from agent.rs:3174) checks only `uses` and then approves. ONCE_SECONDS (29) copies the engine's 600-second SETTLED_KEEP_SECS. resultText (344-349) guesses outcomes from several spellings. DURATIONS and USES are acceptable configuration.

### [holds] src/views/Workspace.tsx:106
Turns a captured login into a new item or an update, choosing collection, title, username fallback and origins (lines 104-138). New items go to collections[0], not to the account default collection that src/lib/defaults.ts:1-6 describes as where new items go. The related merge rule deciding which secrets to keep is in src/lib/vault.ts:115-121.

Challenge: The banner is presentation. Lines 109-132 decide the collection, title and username fallbacks, origins and secret handling for a vault write. The divergence is confirmed: line 121 uses collections[0], and defaults.get is called only in SecuritySettings.tsx:165, although defaults.ts describes the default as "the collection new items go to". ItemForm.tsx:50 and MigrationView.tsx:87 also use collections[0], so the default-collection setting is not used by these UI paths.

### [holds] src/views/ItemForm.tsx:136
Record edit builder: merges template rows (29-34), rejects duplicate and engine-managed names, carries managed fields through, computes set, removed and kept secrets, and normalizes tags and origins (136-171). The web form has its own https-only origin parser at web/src/ui/ItemForm.tsx:14-26.

Challenge: Input state is form wiring. The save builder is data handling: it carries engine-managed fields through (147-149), computes set and removed secrets (150-151), preserves unknown meta (153-163) and rejects duplicate or reserved names (140-146). Its comments say the engine replaces fields as a whole, so an editor that omits this merge loses data. The web form uses a different rule: parseOrigins there accepts https only, while line 165 here only trims.

### [holds] src/lib/engine.ts:6
Hand-written typed client for the RightKit engine: a command allowlist (6-112), error decoding (123-128), and response types and mappers in sibling files such as sync.ts:97-136, agents.ts:124-187 and migration.ts:7-37. migration.ts also restates which import formats exist and which take a password or key file.

Challenge: Low severity. The single invoke wrapper (133-139) is thin glue, but the rule names "calls to the engine" outright. The command list, the `code: message` decoder and the hand-written response types mirror RightKit Rust shapes. There is RightKit precedent for hosting this layer: packages/video-ui hooks import their own engineCall and errorCode. The Tauri command name can stay as an injected transport.

### [unsure] web/vite.config.ts:93
Build plugins that generate a strict CSP (from line 14), security headers (65-84), SRI attributes and a hashed build manifest. My search of RightKit packages found no equivalent.

Challenge: The rule does not settle this one. The CSP directives, headers, sync origin and aliases are app build configuration, and nothing here runs in the product, so it is not clearly one of the rule's named kinds of logic. The integrity plugin (93-149) is, however, a product-neutral algorithm apart from its names. AGENTS.md separately puts provenance and manifests in @rightkit/release. My search of RightKit packages found no web SRI or build-manifest generator to adopt. An owner ruling is needed on whether build plugins count as logic.