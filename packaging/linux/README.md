# The Ward server daemon on Linux

`ward-broker` (the plan's `wardd`) holds one server's share of the vault and gives each program its own keys, in memory.
No `.env` file is written. The design and threat model are in `docs/WORKLOAD_BROKER.md`.

**Not yet run on a machine with systemd.** The daemon's sockets were tested with real system users and a root client that
binds the same socket name systemd does; these unit files have not been started.

| File | Install as |
| --- | --- |
| `wardd.sysusers` | `/usr/lib/sysusers.d/wardd.conf` |
| `wardd.service` | `/etc/systemd/system/wardd.service` |
| `wardd-creds.socket` | `/etc/systemd/system/wardd-creds.socket` |
| `example-shop.service` | an example program unit |

## Set up

Each program needs a system user of its own, neither `root` nor `wardd`.

```sh
systemd-sysusers
install -d -o wardd -g wardd -m 0700 /var/lib/wardd
install -d -o root -g root -m 0755 /etc/wardd

# Pair with the desktop app: four messages and a six-digit code.
sudo -u wardd ward-broker enroll --state-dir /var/lib/wardd --label "Server 01"

# As root: seal the machine key to the TPM and systemd's host key (or the host key alone) and remove the plain copy.
ward-broker protect-key --state-dir /var/lib/wardd --out /etc/wardd/machine.key.cred

systemctl daemon-reload
systemctl enable --now wardd-creds.socket wardd.service
```

Run `status` and `apply-revocations` as `wardd` too: a state file owned by another user stops the daemon from starting.

## Giving a program its keys

**A systemd unit** needs no token: add `LoadCredential=<key>:/run/ward/creds.sock` lines (see `example-shop.service`).
Only root can connect to that socket, and the daemon takes the unit and key names from the name systemd binds.

**Any other program** has a token that works only for its user:

```sh
sudo -u wardd ward-broker token --state-dir /var/lib/wardd --program mail   # printed once; replaces the earlier one
# as the program's user, with the token in a file only it can read, or on standard input
ward-broker get --key smtp_password --token-file /home/mail/.wardd-token
```

`get` writes the value to standard output. The token file is the one thing a program keeps on disk: copied to another user
it reads nothing.
