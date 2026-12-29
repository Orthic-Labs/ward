# ward-mcp

The Ward MCP server for coding agents. An agent can use a credential through it; it can never read one. `ward-mcp` is
a thin client of the engine's agent endpoint (app label `ward-agent`, agent methods only). The engine runs the
connector gateway, holds the keys and the approval queue, and answers with redacted results.

```
ward-mcp --principal <id> [--harness <name>] [--key <file>]
```

`<id>` is the principal id shown when the owner pairs the agent in the Ward window (Agents). It is a claim: the
engine accepts it only if that principal is paired, active and its OS peer matches the pairing. Pair each agent to its
own OS user where possible, because the peer check names the program, not the agent running it.

`--key` names the agent's key file, whose public half is paired with the principal. Every request after `hello` is then
signed, so two agents run by `ward-mcp` under one user cannot use each other's grants without each other's key file.
Software running as that user can still read the file: a separate OS user is the only strong boundary. On unix a key
file another user can read is refused.

It speaks MCP `2026-07-28` (`server/discover`, stateless requests) and the earlier `initialize` revisions. Each tool's
definition is pinned by hash, listed in `tools/list` under `_meta["org.rightkit.vault/definitionSha256"]`. It never asks
for input through the client: approval happens in the Ward window, and no tool has an argument for a secret.

`ward-mcp` must sit beside `ward-engine` (the OS identifies that executable before any byte is sent) and must carry
the Ward signing identity. It reads no environment variables.

On a workload machine the host is the workload broker instead: `ward-mcp --principal <id> --broker <state-dir>`, where
`<state-dir>` is the `--state-dir` of `ward-broker run` and `ward-broker` sits beside `ward-mcp`. See `docs/WORKLOAD_BROKER.md`.

## Grants

For work that is not a typed connector action, an agent asks with `grant_request` for one use of one service: `proxy`
(its HTTP requests go through a loopback address that adds the credential), `token` (a short-lived minted token), `run`
(one exact command with the credential in one variable), `fill` or `call`. It shows the user the six-digit code, which
the Ward prompt shows too, polls `auth_status` for the `grant_id`, then uses `grant_proxy`, `grant_token`, `grant_run`
or `grant_fill`. `grant_list` and `grant_show` report its own grants. None of them returns a stored credential.

## Claude Code

```json
{
  "mcpServers": {
    "ward": {
      "command": "C:\\Program Files\\Ward\\ward-mcp.exe",
      "args": ["--principal", "<id>", "--harness", "claude-code"]
    }
  }
}
```

Or: `claude mcp add ward -- "C:\Program Files\Ward\ward-mcp.exe" --principal <id> --harness claude-code`

## Codex (`~/.codex/config.toml`)

```toml
[mcp_servers.ward]
command = "C:\\Program Files\\Ward\\ward-mcp.exe"
args = ["--principal", "<id>", "--harness", "codex"]
```

On macOS use the path of the installed binary (inside the app bundle's `Contents/MacOS`).
