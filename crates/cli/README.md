# ward-cli

The Ward command line. `ward-cli` is a thin client of the vault broker that `ward-engine` hosts. It holds no keys and reads no vault file.

```text
ward-cli status
ward-cli lock
ward-cli generate [--length N] [--no-symbols]
ward-cli completions <bash|zsh|fish|powershell>
```

## Output

Each broker command prints one JSON object on stdout. Completions prints a shell script without connecting:

```text
{ version, request_id, status, error_code?, result?, receipt_id?, expires_at? }
```

| Status | Exit code |
| --- | --- |
| `ok` | 0 |
| `approval_required` | 10 |
| `denied` | 11 |
| `unavailable` (locked or engine not running) | 12 |
| `expired` | 13 |
| `invalid_request` | 14 |
| `transport_failure` | 15 |

Failures carry a fixed `error_code` such as `invalid`, `locked` or `service_unavailable`. The host's own message is never printed.

## Behaviour

- Status and lock report only whether a vault exists and is unlocked. No accounts, item metadata or stored credentials are returned.
- `list`, `match`, `read`, `totp`, `run` and `inject` are not offered. Open Ward to search or deliberately reveal a credential; a paired agent uses a supported typed connector and receives only the permitted result and receipt.
- The engine must be the program installed beside `ward-cli` (`ward-engine`, with `.exe` on Windows). The OS identifies it before anything is sent.
- The suite comes from the account database through `ward_protocol::app_suite`. The environment is never read.
- Every call is bounded by the client's 10 second deadline. The CLI never prompts and never retries.
- `generate` prints the new password in `result.value`. It is not stored. That is the command's purpose.

## Arguments

Flags accept `--flag value` or `--flag=value`. An unknown command, an unknown or repeated flag, or a missing or malformed value is `invalid_request` (exit 14), and no connection is made.

## Agent commands

An agent in a shell (Muse, a script) asks for a grant and uses it. It is never shown a stored secret.

```bash
ward-cli agent register muse
```

prints the agent's public key, this program's path and the next step: the owner pairs the agent in Ward with that key.

```bash
ward-cli request --agent muse --needs github:pr.create --reason "open the release pull request" --wait
```

```bash
ward-cli request --needs acme:proxy@api.acme.example --path '/v1/*' --reason "read orders" --wait
```

`--wait` prints a six-digit code on stderr; the prompt in Ward shows the same one. Then `proxy --grant ID`,
`token ITEM --grant ID`, `run [ITEM] --grant ID`, `fill ITEM --grant ID --target FIELD`, `grant list|show|revoke`
and `log [--verify]`. With Ward locked, every one is refused. The key is kept in this user's config folder
(`ward-cli/agents/NAME/key`, mode 0600). For a real boundary between agents, run each as its own OS user.
