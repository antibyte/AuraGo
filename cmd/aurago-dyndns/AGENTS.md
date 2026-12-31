# Hosted DynDNS service

## Purpose

Register and publish user names in the delegated zone on the primary server.

## Ownership

`auth.go` and `mail.go` own login and local submission. `http.go` serves the private socket. `registry.go` and `publish.go` own SQLite state, expiry, withdrawals and DNS publication. `main.go` owns the Linux service lifecycle. See `../../internal/dyndns/AGENTS.md` and `../../deploy/dyndns/AGENTS.md`.

## Local Contracts

- Limit reservations atomically per verified email. Hash owner and update proofs with the system credential. Keep codes, rate limits and management sessions in memory. Never log email, IP, passwords or codes.
- Check availability against all registry rows, including unpublished reservations and withdrawals awaiting DNS expiry. Limit anonymous checks independently to 12 per minute per IPv4 address or IPv6 /64. Only a verified reservation claims a name.
- Keep the privacy paragraph in each code email identical to the Desktop notice in `ui/lang/dyndns`. Only the test reads UI files. The hosted binary must run without a Desktop resource set.
- Trust only the local nginx socket and its overwritten peer address. Accept only the observed public address of the requested family. Basic credentials authorize one name.
- One worker publishes both address families with the restricted TSIG key. Persist the desired state and its revision together. Failed DNS writes stay pending. Do not reuse a released name until withdrawal and a full TTL have elapsed.

## Work Guidance

Preserve the ownership credential across upgrades. Follow the repository backup rules for schema changes. Never put this service or its keys in the home installation.

## Verification

Run `go test -race ./cmd/aurago-dyndns`. Exercise ownership, concurrent reservations, the two address families, rotation, deletion, restart and failed publication. Keep CI offline.

## Child DOX Index

None.
