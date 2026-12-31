# Tresor

## Purpose

Private encrypted notes and files with browser-only keys.

## Ownership

- Files in `ui/js/desktop/apps/`: `tresor*.js`. Styles in `ui/css/`: `desktop-app-tresor.css`.
- Related guides: `internal/tresor/AGENTS.md`.

## Local Contracts

- `tresor.js` owns setup, recovery confirmation, note/file workflows, encrypted note autosave/draft recovery, the five-minute idle lock and window disposal. Desktop close awaits saves and reports failures. Explicit, idle and pagehide locks immediately clear decrypted state even during failed/pending writes; only completed ciphertext drafts survive. Late operations cannot alter a newer session. Commit note selection only after loading/decryption succeeds, and keep both draft fields in state across redraws. `perform()` clears `busy` before it forgets a session and always clears it afterwards: `forget()` bumps the epoch, so a `finally` that only ran under the task guard would leave every control disabled for good. Errors are classified by the server's `code`, never by status or prose: `desktop_readonly` and `desktop_disabled` show a message and keep the vault open (unsaved drafts survive a policy change), while `admin_required` and `https_required` lock it. Drafts are pruned when their entry is deleted and on every `refresh()` for records the list no longer has; a re-import resets the file input, and a selected row carries `aria-current`. A Desktop import goes through `readBounded`: `Content-Length` is only a hint, so the body is read in pieces and dropped past the 50 MiB limit instead of being buffered whole first (the browser fixture serves it chunked). `tresor-crypto.js` derives Argon2id keys with locally copied `argon2id@1.0.1` WASM, wipes its entire workspace and encrypts metadata and bodies with Web Crypto AES-256-GCM. `parseKdf` reads the stored label (empty means the frozen `KDF_V1` values) and bounds it, because a header cannot be authenticated; new headers always carry `KDF_LABEL`. Never send passwords, recovery keys or plaintext to `/api/desktop/tresor` or persistent browser storage. Sizes are translated through `desktop.bytes`/`desktop.kib`/`desktop.mib`, never hardcoded English units. The door artwork is decorative; forms stay keyboard-accessible and reduced motion disables the opening effect. Verify `TestDesktopTresorBrowser` (including `checkTresorFailureRecovery`) and `npm run test:tresor-crypto`.

## Work Guidance

## Verification

## Child DOX Index

None.
