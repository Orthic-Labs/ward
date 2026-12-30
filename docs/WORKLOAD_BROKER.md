# Workload broker (W4-08), the server daemon

An unattended server (a web server, a job host, a build server) cannot ask the owner to approve every start, and must not
hold the owner's vault. The workload broker, `ward-broker` (the plan's `wardd`), runs on that machine under an operating
system user of its own, holds only a key generated on that machine and the credentials the owner chose to share with it, and
serves them in two ways:

* **Server programs** are given their own keys in memory and no others (Linux). See "Server programs" below.
* **Agents** use a credential through a typed action, and Ward does not print or return the value unless the owner allows output (this is not isolation between programs of one OS user) (`vault.agent.call` runs the connector inside the
  broker). **On a current build this is refused**, because an agent would have to run as the broker's user and could then
  read the machine key (see "The broker has its own user").

It has never run on a real machine. The broker and the shared library are in the RightKit crate `rightkit-vault-workload`
(`broker/`, `credential.rs`, `revocation.rs`, `seal.rs`, `signed.rs`, `package.rs`, `oidc.rs`, and `owner.rs` for the
owner's side). The app's `crates/workload-broker` is only the `ward-broker` command line over that crate; the systemd units
are in `packaging/linux`. The app's engine mounts the owner side as `rightkit_vault_workload::owner::WorkloadHost`. The
interface is in `src/views/WorkloadsPanel.tsx`; **it does not yet offer server programs.** A review of the earlier design
against source, made on 2026-12-22 without building anything, is in `docs/security-review/`; it is not an independent review.

## What is decided, and why

| Question | Decision | Why |
| --- | --- | --- |
| Is the machine a roster device? | No. A workload is a separate identity with its own credential. | Every roster device receives the account root key and the collection keys (`rightkit-vault-sync` key wraps, and the enrollment bundle seals the root key). `04_Agent_Access.md` section 11: "no personal key leaves the owner's devices". A workload that is revoked cannot give a key back, and a roster entry is permanent and visible to every device. The credential here is signed, expiring and revocable on its own terms. |
| What is reused from device pairing? | The `rk-pair/1` short-code ceremony (`ApproverSession`, `NewDeviceSession`) and the Ed25519 plus X25519 key pair type (`DeviceKeys`). | The ceremony authenticates keys and nothing else: it adds no roster entry and shares no key. The pairing account name is `ward-workload` (`RK/rightkit-vault-workload/src/lib.rs:38`), which no roster account can have, so a request made for one purpose is refused by the other. |
| Where does the workload's key come from? | `ward-broker enroll` generates it on the machine (two random 32-byte seeds). | It is never derived from the owner's vault, Secret Key or any roster key (`02_Architecture.md`: an agent vault's key never derives from the personal root). |
| What does the machine receive? | A signed credential and individual shares: single secrets the owner named, each sealed to the machine's own X25519 key. | The least that makes an agent useful. No vault key, no item key, no collection key. |
| How do the shares reach the machine? | In the enrollment package, carried by the owner, as the last of four pasted messages. Not through the sync worker and not as a new record type. | It adds no server surface, no network client, and no account token on the workload. Giving the machine the sync bearer token would let a compromised workload delete or roll back the owner's ciphertext. The worker's record store is not visible from this repository, so a client for it would be written blind. A later release can add a worker route; the package format does not change. |
| How are revocations delivered? | A signed list with a rising sequence number. The owner's desktop returns it; the broker reads it from a file (`ward-broker apply-revocations`) or from one HTTPS address the operator names (`--revocation-url`). | Same reasons. The list is signed, so the host that serves it is not trusted: it can withhold a newer list but cannot forge or roll one back. |
| What is the transport on the machine? | The `rightkit-daemon` local service: an owner-only socket or pipe, the peer's user checked on every accept, the peer's executable checked on every call. | It is the transport the desktop broker uses. See "The agent and the broker share a user" below for the consequence. |

### The broker has its own user

A program that can read the key file and the state directory needs no broker: it opens every share itself (finding S22). So
on Unix the broker checks, before it serves anything, and refuses to start (exit status 3) if:

* the state directory, the key file or a file that holds shares or tokens can be read or changed by another user, or
  belongs to one (a key file that root owns, such as a systemd credential, is accepted);
* a directory above them, or above a socket, can be changed by another user;
* a server program's user is the broker's own user, or root;
* the credential names agents. Their endpoint is the `rightkit-daemon` local service, which admits only the service's own
  user. Serving agents again needs a peer allowance in `rightkit-daemon` (an allowed uid or group on the socket). That
  change is not made.

The broker program also makes itself undumpable on Linux: no core file, and no same-user read of its memory.

### Server programs

The owner's signed credential names each program: `{name, user, unit?, keys: [{name, share}]}`. A key is one secret field of
an API credential item, under the name the program asks for. Two ways in, both answered only while the credential counts
(expiry, revocation, offline grace, as below), and the value is opened from the sealed share for that one answer:

| Socket | Who is answered | How a program is told apart |
| --- | --- | --- |
| `/run/ward/creds.sock`, root's alone (made by `wardd-creds.socket`) | systemd, for `LoadCredential=<key>:/run/ward/creds.sock` | The unit and key in the abstract name systemd binds before it connects: `\0<random>/unit/<unit>/<key>` (`systemd.exec(5)`). The peer must be root. |
| `/run/wardd-programs/programs.sock`, open to all | A program running as its own user | Its own token (`ward-broker token`, shown once, only its hash kept) **and** the user id the kernel reports for the connection (`SO_PEERCRED`). A token copied to another user reads nothing. |

A refusal on the systemd socket is a close with nothing sent, so systemd loads an empty credential: a unit must check for
that (`ExecStartPre=/usr/bin/test -s %d/<key>`). The socket protocol of `get` is `wardd/1\n<token>\n<key>\n`, answered
`ok <length>\n<value>` or `denied\n`.

No file holds a value in the clear: the package holds each share sealed to the machine's key, and systemd keeps a loaded
credential in memory. The one thing a token program keeps is its token, which is useless to any other user.

## Threat model

| Asset | Threat | What stops it | What does not |
| --- | --- | --- | --- |
| The owner's vault keys | A compromised workload | They never leave the owner's devices. The machine holds none and no method wraps one to it. | Nothing to stop: there is nothing to steal. |
| A shared credential | Another program on the machine reads it | A program gets only the keys named for it (see above); the broker's files are closed to every other user. | A program is given its own keys in the clear: that is what it is for. Root on the machine reads everything. |
| A shared credential | An agent or prompt injection reads it | Agents have no read method. The connector runs in the broker, the response is allow-listed and redacted and searched for the secret before it leaves. | A shared credential is decrypted in the broker's memory while it is used. The vault file holds it sealed; the vault key is wrapped under a key derived from the workload's encryption seed (`RK/rightkit-vault-workload/src/broker/mod.rs:178` writes the wrapped key; `:816` derives the wrap key from `enc_seed`). Anything that can read the key file and the vault file can recover it. Rotate upstream credentials after a revoke. |
| A shared credential | A copy of the vault file or the package | The vault is sealed under a key derived from the workload's seed; the package holds ciphertext sealed to the workload's key. | The key file. Protect it (below). |
| The credential | Forgery or substitution on the way | Ed25519 signature checked against the owner key pinned at enrollment; each share's SHA-256 is inside the signed credential, so a blob that opens (anyone can seal to a public key) is still refused if it is not the owner's. | A package that is not delivered at all. |
| Enrollment | A person in the middle of the copy and paste | The six-digit short code is bound to the machine's keys and the owner's issuer id, with commit and reveal, so keys cannot be swapped without the codes differing. Three wrong codes end it. | Someone who can show the owner a matching code on a screen the owner trusts. |
| Revocation | A host serves an old list | The list's sequence number never goes down; the signature is checked. | A host that withholds the newer list: bounded by the offline grace, or by expiry when no online source is configured. |
| Time | A long-lived credential | At most 90 days, signed. It is the one bound no network failure removes. | A machine clock set far back. Check the clock on the machine (`chrony`, `w32time`). |
| Unattended use | An agent escalates | Only the standing grants the credential names run without an approval. Everything else answers `approval_required` and cannot be approved on the machine, which has no owner endpoint. | An authorised action can still do damage. |
| Process memory | Same-user malware or an administrator | Out of scope, as in `04_Agent_Access.md` section 16. | |
| The audit trail | Tampering by the workload | Receipts are written by the agent module into the sealed vault. | They are on the machine; copy them out if the machine is not trusted. |

## The credential

`ward-broker enroll` and the Workloads view exchange four messages (JSON, one line each) and the machine ends up with these
files under its state directory:

```text
<state>/workload.key        ward-workload-key/1 \n <sign seed hex> \n <enc seed hex>      owner-only (or --key-file)
<state>/issuer.json         the owner issuer's public keys, pinned by the short code
<state>/package.json        the enrollment package (its presence means enrolled)
<state>/revocations.json    {"verified_at", "document"}: the last revocation list that verified
<state>/tokens.json         the hashes of the server programs' tokens
<state>/vault/              the agent-only vault and the wrapped Secret Key
<state>/suite/              the local service endpoint
```

**Signed envelope** (`signed.rs`): `{"format", "body", "issuer_sign_key", "signature"}`. `body` is the JSON text of the
document, signed as written. The message is `Enc("ward-workload/signed/1", format, body)`, where `Enc` is 8-byte
big-endian length prefixes, and the signature is Ed25519 verified strictly. The signer key in the envelope is a claim: the
verifier compares it with the key it pinned.

**Credential body** (`ward-workload-credential/1`, `credential.rs`):

```text
id                    wl_ + 32 hex: the revocation id
label                 the owner's name for the machine
workload              the machine's device id (first 16 bytes of SHA-256 of Enc("rightkit-vault-sync/device-id/1", sign key, enc key);
                      `RK/rightkit-vault-sync/src/identity.rs:18-24`), and its two public keys
issuer                the owner issuer's device id
issued_at, expires_at Unix seconds; at most 90 days apart
offline_grace_secs    at most 24 hours
programs[]            { name, user, unit?, keys[] { name, share } }   at most 32 programs, 128 keys each
principals[]          { name, harness, executable (absolute), user?,
                        aliases[]  { alias, connector, share, secret_field },
                        grants[]   { alias, operation, uses } }       at most 8 agents, 16 aliases and 16 grants each
                                                                      (`RK/rightkit-vault-workload/src/credential.rs:43-45, 209`)
shares[]              { id, sealed_sha256 }                           at most 256
```

**Package** (`ward-workload-package/1`): `{format, credential, issuer_sign_key, issuer_enc_key, shares: [{id,
sealed}]}`. Each share is `ephemeral X25519 public key (32) | nonce (24) | XChaCha20-Poly1305 ciphertext`, with the key
`HKDF-SHA256(salt = SHA-256(aad), ikm = X25519(ephemeral, workload key))` and `aad = Enc("ward-workload/share/1",
credential id, share id, workload device id)`. The plaintext is `{"field", "value"}`.

**Revocation list** (`ward-workload-revocations/1`): `{issuer, seq, issued_at, revoked: [{id, at, until}]}`, signed.
`seq` only rises; a broker refuses a list below the one it holds.

**The owner's issuer key** is a random Ed25519 and X25519 pair in the operating system credential store of the desktop
(`com.orthiclabs.ward.workload`, account `issuer-keys`; the namespace is `credential_namespace()` plus `.workload`,
`crates/protocol/src/lib.rs:58-65`, and the account is `ISSUER_ACCOUNT` at `RK/rightkit-vault-workload/src/owner.rs:73`). It signs credentials and revocation lists and nothing else. If
it is lost, existing credentials still verify on the machines that pinned it and run until they expire, and no further
revocation can be signed for them.

## Enrolling a machine

1. On the machine, as the broker user: `ward-broker enroll --state-dir /var/lib/wardd --label "Server 01"`. It
   prints a request.
2. On the desktop: Agents, Workloads, Enroll a machine. Paste the request. Copy the reply into the machine.
3. The machine prints a reveal and six digits. Paste the reveal into the desktop. The desktop shows six digits. They must be
   identical. The owner types the machine's digits into the desktop, and the desktop's digits into the machine.
4. On the desktop, choose the server programs (name, user, unit, keys; the panel does not offer this yet) or the agents
   (refused by a current broker): for each agent the program path, user, the services (a name the agent sees, a
   connector, one of the owner's API credential items and its secret field) and the actions it may run on its own, how many
   days, and the offline grace. The desktop checks the digits first, then reads each chosen secret from the unlocked vault,
   seals it, signs the credential and shows the package.
5. Paste the package into the machine. It is checked against the owner the digits authenticated, the machine's own keys, every
   share's hash and every share's decryption, then written. The package last, so a half-finished enrollment leaves a machine
   that is not enrolled.
6. If the broker will use `--revocation-url`, publish the owner's current revocation list there (Workloads, Show the list).
7. Protect the machine key and start the units (`packaging/linux/README.md`).

Enrolling an enrolled machine again means removing its state directory first. That makes new keys, so a new credential: this is
also how a credential is renewed.

## What the broker serves

The same nine agent methods as the desktop broker (`RK/rightkit-password-vault/src/engine.rs:280-290`; `vault.agent.hello`, `services`, `call`, `request`, `request.status`,
`request.cancel`, `receipt`, `browser_login`, `ssh_sign`), from `rightkit-vault-agent` over an agent-only vault file. The window
methods (`approvals`, `decide`, `principals`, `pair`, `revoke`, `receipts`, `grants`, `halt`, `resume`; `RK/rightkit-password-vault/src/engine.rs:293-303`) are not served: no endpoint on the machine reaches
them. The broker uses them in its own process, with the owner's credential as the authority, to pair the agents the credential
names and to renew their standing grants.

A standing grant is the credential's `grants[]` entry: one typed action on one alias, for the action's whole path template.
The broker keeps it alive: before an agent call, at most every 30 seconds, it looks at the agent's grants and, for a service
that is missing one, files the request as that agent and approves it bound to the plan hash the agent module built. A renewal
lasts at most 6 hours and never past the credential's expiry; `uses` is the budget of each renewal. The agent module still
decides every call. A budget that runs out is refilled at the next renewal, up to 30 seconds later; calls in between answer
`approval_required`.

## Expiry, revocation and the owner being offline

On every agent call, before anything else, the broker decides (`RK/rightkit-vault-workload/src/gate.rs:61-80`):

| In this order | Answer to the agent |
| --- | --- |
| The credential is on the revocation list the broker holds | `status: denied`, `error_code: denied` (the answer to the agent's call; the process is not stopped by this) |
| `now >= expires_at` | `status: expired`, `error_code: expired` (the answer to the agent's call) |
| An online source is configured, it did not answer, and the last list that verified is older than `offline_grace_secs` | `status: unavailable`, `error_code: unavailable` (the answer to the agent's call) |
| Otherwise | the call goes to the agent module |

On the first revoked or expired answer the broker also revokes every agent in its vault, deletes the shared credentials from it,
locks it, and removes the vault file, the wrapped Secret Key and the package (removed, not overwritten: a file system keeps no
promise about that). A revoked or expired credential is also refused at start, with the same removal, and the broker exits with
status 3: starting it again would not help.

**Online.** With `--revocation-url https://host/path`, the broker fetches the list on a call when its last attempt is at
least 5 seconds old (3 seconds at most per fetch, 256 KiB at most; `broker/revocations.rs:26, 28` and `broker/fetch.rs:9`). With the host reachable a revocation therefore takes effect
within about 5 seconds of the owner publishing it. A list that does not verify, is for another owner, or has a lower `seq`
counts as the host not answering.

**Publish a list first.** With an online source the broker counts only a list it fetched and verified as proof that nothing is
revoked: a 404, a timeout and a bad signature all count as the host not answering. After enrolling, and before the offline
grace runs out, put the owner's current list at the address (Workloads, Show the list, even when it holds no entry).

**Offline.** When the host does not answer, the last list that verified is used for `offline_grace_secs` (the owner's choice,
one hour by default, a day at most). Past that the broker fails closed. A broker started with no list uses the time the owner
signed its credential as the time it last knew the list to be current.

**No online source.** With no `--revocation-url` there is no staleness rule: the operator applies lists with `ward-broker
apply-revocations` and the credential's expiry is the only bound. This is a choice the operator makes, and it is why credentials are short.

**The owner being offline** is not a state the broker has. It never talks to the owner's desktop:

* standing grants keep working until the credential expires, is revoked, or the revocation list goes stale as above;
* an operation with no standing grant answers `approval_required` and files a request that nothing on the machine can approve;
  a pending request expires 600 seconds after it is filed (`RK/rightkit-vault-agent/src/agent.rs:155`; `request.status` reports
  `expires_at`, `agent.rs:21`), so an agent must not wait on it;
* nothing escalates: no grant is created except from the credential, no approval path exists on the machine, and a failed
  check never falls back to allowing;
* the owner revokes from the desktop while online. If the owner is offline when revocation is needed, nothing can be revoked
  until they are: this is why the credential is short and the grants are narrow.

Approvals for a workload delivered to the owner's phone or desktop are not built (they need a relay that carries a request and
a decision with the plan hash, and the web vault cannot approve in the first release). Until then every workload operation is
either a standing grant or a refusal.

## Setting up

### Linux (systemd)

The units and the steps are in `packaging/linux` (`wardd.sysusers`, `wardd.service`, `wardd-creds.socket`,
`example-shop.service`, `README.md`). None of them has been started on a machine with systemd.

The machine key: `ward-broker protect-key` (root, after enrolling) seals it with `systemd-creds` to the TPM and systemd's
host key, or to the host key alone where there is no TPM, and removes the plain file; the unit loads it with
`LoadCredentialEncrypted=`. Without `systemd-creds` it becomes a file only root reads, loaded with `LoadCredential=`.
A host key protects a copied disk only if `/var/lib/systemd/credential.secret` is not copied with it.

`DynamicUser=yes` is not used: enrolment and `token` run as the broker's user before the service starts.

### macOS and Windows

Server programs are not served there, and agents are refused as above, so there is nothing to run yet. Enrolment keeps the
machine key in the account's credential store (Keychain; on Windows the DPAPI-protected Credential Manager) instead of a
file. That path has not been built or run on either system, and a macOS daemon without a login session may not have a
keychain. On Windows the state directory's access list is not checked.

## What is not built

* **Agents on a workload machine.** Needs a second user on the agent socket (`rightkit-daemon`); until then a credential
  with agents is refused.
* **The desktop screen for server programs.** `vault.workload.issue` takes `programs`; `WorkloadsPanel` does not send it.
* **Approvals for a workload from the owner's devices** (the relay), and anything that makes `approval_required` approvable.
* **Publishing the revocation list from the desktop.** The desktop returns the signed list; the owner puts it where the machine
  fetches it, or applies it on the machine. A worker route for it, and a client for that route, are not written.
* **A service-control-manager entry point** for Windows, and signal handling: the broker ends when it is stopped and holds nothing it must flush (every write is atomic).
* **Renewal without re-enrolling.** A credential is replaced by enrolling the machine again.
* **Rotating or revoking one share** without revoking the whole credential.
* **Browser login and SSH signing** on a workload (`browser_login` and `ssh_sign` answer `unavailable`, as on the desktop;
  `RK/rightkit-vault-agent/src/agent.rs:3527`).
* **A crash report.** The broker installs no crash hook: a report could capture memory that holds a secret.
* **A run on a real workload machine**, a systemd unit start, or a TPM. Tests cover the credential, the signed envelope, the sealed share, the revocation
  list, the admission rule, and (as root, with `RK_WARDD_ROOT_TESTS=1`) a real broker serving three programs under real
  system users.
