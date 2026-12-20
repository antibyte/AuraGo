# ESPSDR

## Purpose

Run the ESP-SDR spectrum and waterfall receiver and its firmware installer in one Virtual Desktop window.

## Ownership

- `app.js` owns window lifetime, permissions and the guided flash dialog. `panel.js` owns capability-dependent controls. `receiver.js` serializes commands and feeds `dsp-worker.js`. `scope.js` draws both charts and handles gestures.
- `firmware.js` selects the device and verifies bundled images. TurboFlash owns ROM detection, locking, page planning, programming, verification and reset. The Desktop loader owns dependency order. `scripts/vendor-espsdr.py` owns pinned receiver and firmware imports.

## Local Contracts

- Require a secure, writable top-level Desktop and the live browser grant for the selected transport. Use an explicit chooser. Keep identifiers, samples and GPIO state in the browser. Stop on disconnect, revoked access, session end or window disposal.
- Allow only reported pins after opt-in on this connection. Leave the channel grid off initially. Drain spectrum streaming before any new radio command. Bound the worker backlog and discard old configuration epochs.
- Never let a pending command lock the window: Disconnect stays available while busy, the stream stop is bounded, and firmware without gain control is refused with a notice. Lock Cancel and Escape from the first write until verification ends.
- Release the receiver before flashing. Verify the pinned manifest and all three parts for the detected target. Require explicit destructive consent while the same TurboFlash job holds the device. Never retry a write automatically.
- Ship only the ten burst targets. Keep the stream-only S31 variant separate. Preserve local sources, licenses, transport restrictions and all sixteen locales.

## Work Guidance

Use `documentation/espsdr.md` for provenance, update and hardware checks. Keep ESPSDR independent of the server radio integrations. Maintain both TurboFlash launch orders.

## Verification

Run `python scripts/vendor-espsdr.py --check`, `node --test scripts/test-espsdr.mjs scripts/test-turboflash.mjs` and the opt-in Desktop ESPSDR, TurboFlash and CYD Creator browser tests. Distinguish simulated and physical checks.

## Child DOX Index

None.
