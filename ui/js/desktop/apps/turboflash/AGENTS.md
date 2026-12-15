# TurboFlash

## Purpose

Flash and verify local firmware on explicitly selected microcontrollers from the native Virtual Desktop window.

## Ownership

This folder owns the app, profile catalog, firmware and page planning, adapters, and flash lifecycle. The loader owns script order and the locale namespace. The common ESP MD5 implementation lives in ../firmware-md5.js. Server policy and the built-in manifest belong to internal/server and internal/desktop.
The versioned transparent WebP artwork lives in ui/img/turboflash. It is decorative product imagery and the board select remains the source of the target identity.

## Local Contracts

- Profiles describe one exact target, browser API, bootloader or programmer, allowed flash region, and erase geometry. Destructive operations consume a validated page plan. HEX addresses, USB identifiers, and firmware headers use separate validation. ESP32 always checks the detected chip and capacity. DFU checks the internal flash descriptor and exact sector geometry.
- Firmware input is local. Overlapping ranges, non-flash sections, addresses outside the profile, and incompatible identities fail before destructive operations. Preserve uncovered page bytes through read-modify-write. USBasp requires explicit full chip erase consent.
- ESPSDR loads the ESP subset first in either app launch order. Resolve drivers at job start. Its `detectESP` job identifies a known ROM, checks protection and capacity, and awaits `confirmImages` under the same lock before planning pages. Native Espressif CDC wraps the chosen USB device and uses the USB grant. Manual TurboFlash profiles still require an explicit chip and local files. Run both app suites.
- Use a user-activated browser chooser and a separate flash action. Honor the live Desktop, serial or USB grant and secure top-level context. One active operation per origin uses Web Locks. Abort on policy revocation, session end, window disposal, or device loss. Close transfers in reverse acquisition order. No automatic replay after a flash mutation is attempted.
- Verify exactly the planned page bytes on the device. ESP32 uses the stub’s MD5 response, negotiates 460800 baud on UART adapters after the stub (fallback 115200), keeps the native Espressif USB rate and scales the write timeout with the image size. Finish and reset only after verification. USB-DFU sends the terminal zero-length DFU_DNLOAD to trigger manifestation and then leaves the board ready for the documented manual reset.
- Keep firmware, port data and device identifiers within the browser. App translations live in all sixteen ui/lang/turboflash dictionaries. The Virtual Desktop USB control belongs to the existing config locale section.
- Open without a selected profile and show the TurboFlash logo. A selected profile supplies its artwork key. Record representative image reuse in documentation/turboflash-artwork.md. Keep the image inside the scrollable app body and the flash controls in their separate action bar.

## Work Guidance

- Add a profile only with a documented protocol, target geometry, precise identity check and verification path. Record reference versions in documentation/turboflash.md. Keep hardware observations separate from simulations.
- Keep the USB transport bound to the selected programmer interface. Add additional target flash controllers under SWD separately from the debug probe transport.

## Verification

- Run node --test scripts/test-turboflash.mjs, the Desktop TurboFlash browser smoke and the Desktop server policy tests.
- Run the CYD Creator flash check when changing the shared MD5 script or load order. Use documentation/turboflash.md for physical device acceptance.

## Child DOX Index
