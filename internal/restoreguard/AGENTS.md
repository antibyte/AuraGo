# Restore guard

## Purpose

Mark a data folder as freshly restored, so startup clean-up keeps what the older database does not know.

## Ownership

`Write`, `Active` and `Remove` of `.restore-guard.json`. The restore writes it; cydcreator and gamemaker obey it.

## Local Contracts

- Standard library only: cydcreator imports it and must not reach `config`.
- Missing or expired means inactive. Unreadable, malformed, linked or otherwise not a regular file means active.
- Writes are atomic, synced and private.

## Work Guidance

## Verification

`go test ./internal/restoreguard`

## Child DOX Index

None.
