---
id: host-security
title: Operating safely
summary: Protect accounts, private data, secrets and budgets before sharing an app.
---

Start on loopback. A public deployment needs an independent security review, HTTPS, a fixed origin, current dependencies and a dedicated service identity. Use a trusted TLS proxy only on a private host where it is the only program able to reach the listener. It must replace client forwarding headers, enforce the host and HTTPS and limit requests and concurrent connections. Never expose a development listener directly.

## Permissions

All risky server features start disabled. Enable just the operations you need. Database creation, reading, insertion, update, deletion and named queries are separate grants. Direct file and database commands use private per-account storage. Action data is shared. Check ownership before returning rows. Restrict both the operator list and the action grant list. A public action is reachable by strangers with a guest session. A malicious guest can consume time, storage and money. Never enable anonymous access simply to skip login.

## Privacy and budgets

Use environment variables supplied by a protected service manager. Keep secrets out of BASIC, assets, logs and YAML. Set hard spending limits with each provider as well as positive application, action, IP and user quotas. Requests reserve capacity before transmission. Avoid sending personal records to providers. Use a network firewall in addition to the service allowlist.

## Backup and recovery

Stop writes before taking an encrypted backup of `.wasbas-state`, the approved archive and configuration. Back up secret material separately with restricted access. Test restoring to an isolated loopback instance. Removing an account does not erase its files. Review retention and purge data before reusing a name. Monitor disk usage, failed logins and blocked requests without recording bodies or credentials.
