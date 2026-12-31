# DynDNS protocol

## Purpose

Share the public hostname and the small wire format between the home client and the hosted registrar.

## Ownership

`protocol.go` defines the delegated zone, label validation, quota, address families, account actions and record fields. The registrar owns authorization. The Desktop server owns local sessions and Vault state.

## Local Contracts

- Accept one normalized ASCII label under `dyn.aurago.org`. Keep infrastructure names reserved here and in the DNS update policy.
- `check` takes just a name before sign-in. Return only `available` (true or false) or an error. A missing boolean is a failed check. Existing clients can still sign in directly.
- Never accept a destination URL, nameserver or target address in account actions. The registrar derives addresses from the update connection.
- A public key ID correlates records. It grants no permissions. Session tokens and update credentials are distinct.

## Work Guidance

Keep protocol changes compatible with installed clients. Update both Go consumers, Desktop copy and the operator guide together.

## Verification

Run `go test ./cmd/aurago-dyndns`, then `go test ./internal/server ./ui -run TestDesktopDynDNS`.

## Child DOX Index

None.
