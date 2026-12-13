# Standalone WasBas server

## Purpose

Serve one operator-approved application and mediate its privileged operations.

## Ownership

- `../../cmd/wasbas-server` owns first start, configuration checks and local account commands.
- This package owns the operator template, authorization, HTTP, identity, network targets, quotas and event delivery. Shared application operations belong to `../wbapp`.

## Local Contracts

- Each risky feature needs an individual disabled default and an adjacent English risk warning. First start creates only the configuration and exits. Existing configuration must survive upgrades. Refuse unknown fields and an unapproved archive.
- No implicit public bind, guest execution, paid requests, writable state, arbitrary URL proxy or unrestricted query text. Require TLS or a trusted loopback TLS proxy in public mode. Secrets are process inputs, never browser inputs or export assets.
- Check every action, room, source and destination. Revoke sessions on password changes. A recreated identity must never recover a removed user's files. Do not log prompts, credentials or message bodies.

## Work Guidance

Document behavior in the English WasBas handbook. Keep the server CGO-free on Linux, Windows and macOS, amd64 and arm64. Keep deployment keys and actual state out of version control.

## Verification

Run `go test ./internal/wbserver ./internal/wbapp ./cmd/wasbas-server` with CGO disabled. Check native first start, `--check-config`, the six builds and the IDE browser workflow. Verify public deployments independently before exposure.

## Child DOX Index

No child guides.
