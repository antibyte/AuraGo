# ESPSDR

Open **Virtual Desktop → Development → ESPSDR**. The app displays an ESP-SDR receiver's power spectrum and waterfall. Plug the board into the computer or phone running the browser. Samples, device identifiers, GPIO selection and flash operations stay on that device. The browser loads code, translations and firmware from the installed AuraGo web assets. No separate SDR service, account or Internet download is needed.

## Connect a receiver

1. Open a writable administrator Desktop directly in a secure context (HTTPS or localhost). Enable the matching Virtual Desktop device permission. Reload after changing the page's browser permissions.
2. On desktop Chromium, select **Web Serial** and enable **Serial ports on this computer** (`virtual_desktop.serial_browser_enabled`). Use a data cable and close any serial monitor that holds the port.
3. On Android Chromium with USB host support, select **WebUSB** and enable **USB devices on this computer** (`virtual_desktop.usb_browser_enabled`). Use the native Espressif USB connector with a CDC interface. The WebUSB path accepts only Espressif vendor 303a. External UART bridges such as CP210x and CH34x require Web Serial. If the OS owns the CDC interface, use Web Serial on a desktop.
4. Choose **Connect** and select the board in the browser chooser. The app queries the firmware and offers supported settings. If ESP-SDR is missing, install it using **Firmware**. Firmware without gain control is refused with a notice instead of reconnecting in a loop. Pause preserves the last display. Disconnect releases the device. While a device command is still pending, **Disconnect** stays available and releases the receiver; a stream stop that never completes is abandoned after ten seconds.

### Bundled targets

| Target | Minimum flash | Special requirements |
| --- | --- | --- |
| ESP32 | 2 MiB | UART / Web Serial |
| ESP32-C2 | 2 MiB | UART / Web Serial and 26 MHz crystal |
| ESP32-C3, C6, C61, H2 | 2 MiB | Native USB depends on board wiring and firmware |
| ESP32-C5 | 2 MiB | Also offers the 5 GHz preset |
| ESP32-S2 | 4 MiB | Use the native connector for CDC |
| ESP32-S3, S31 | 2 MiB | Use the burst image for S31 |

The catalog contains ten burst targets. The separate S31 streaming image for SoapySDR uses a different protocol. Supported tuning, sample rates, ADC formats, gain, bandwidth and FFT sizes depend on the connected receiver. An accepted tuning command is no guarantee of PLL lock or useful reception. Treat off-band readings as experimental. The display is in dBFS and does not provide calibrated RF power.

## Read the display

- Start near 2.4 GHz. Select on-chip spectra when available or I/Q snapshots for browser-side FFT processing. Gaps between snapshots are expected. The status line distinguishes continuous capture, FFT coverage, lost data and checksum errors. For UART transfer errors try a shorter cable and the 1 MBaud option when offered.
- Click or tap a frequency to tune. Drag to pan, scroll or pinch to zoom, and double-click or double-tap to reset the zoom. A trackpad pinch (Ctrl+scroll) zooms the plots instead of the page. Move the divider to adjust the plots. Use **Settings** in a narrow window.
- Adjust the floor and range, toggle auto scale, trace averaging and max hold, or enable the optional Wi-Fi channel grid. The grid starts off. DC handling can preserve the original bins, fill the center bins or shift the local oscillator. Filling the center bins applies to on-chip spectra only; browser-side I/Q spectra are always DC-free and offer the two remaining options. The oscillator shift moves the LO by one channel step and is offered only where the shifted frequency is valid; otherwise the app falls back to the unmodified spectrum and says so.
- GPIO controls appear only for pins reported by the firmware. Check the wiring first. Enable GPIO separately for this connection. `0` and `1` actively drive outputs and `Z` selects high impedance. Return connected pins to a safe state before unplugging. Connection loss clears app permission and cannot guarantee the board's electrical state.

## Install ESP-SDR

**Back up anything you need before proceeding.** This operation replaces the bootloader, partition table and application. Existing board data may become inaccessible. Never flash an unknown or in-use device.

1. Choose **Firmware**. ESPSDR stops reception and releases the connection. Select the board again for the integrated [TurboFlash](turboflash.md) job. Detection can reset the board and start a temporary RAM stub. If automatic boot fails, hold BOOT, tap RESET and release BOOT, then choose the bootloader port.
2. Inspect the detected chip, flash capacity, firmware date, revision and three address ranges. The installer checks the ROM, protection state, required flash, C2 crystal, SHA-256 of the catalog and each part, ESP image identity and page boundaries. Unsupported, protected and incompatible devices are refused. Detection alone does not write flash.
3. Confirm the replacement and start flashing within three minutes. Keep the board connected. **Cancel** and Escape stay locked from the first write until verification ends, because stopping a write in flight can leave an incomplete image. TurboFlash preserves uncovered page bytes, writes the planned ranges, verifies their MD5 on the device and requests reset. If automatic reset fails after verification, reset the board manually.
4. Choose **Connect** and select the receiver port after it reappears. If a write was interrupted, the image may be incomplete. Restore stable power and re-enter bootloader mode before deliberately starting a new installation. Writes never resume automatically.

Revoking device access, signing out or closing the window ends the session. A denied browser policy, an embedded page or a read-only Desktop disables hardware access.

## Sources and updates

The bundled [ESP-WebSDR viewer](https://github.com/ESPARGOS/esp-web-sdr/tree/6995ed78915a034be54be68abf986d608d7624c4) provides the receiver protocol, DSP helpers, native USB adapter and published images. The [ESP-SDR firmware](https://github.com/ESPARGOS/esp-sdr/tree/b1e65189a900542ff18358095e01506b3e513afc) and viewer use GPL-3.0-or-later. See the [local notices](../ui/js/vendor/espsdr/LICENSES.md). The settings panel links to the license and firmware source ZIP.

For firmware builds, extract `source.zip`, follow `SOURCE.txt` to restore [ESP-DSP](https://github.com/espressif/esp-dsp/tree/a53a0756833c045311ea1d79a2badf495cdfde4c) under `components/esp-dsp` and use the exact ESP-IDF revision from the selected profile in `firmware-targets.json`. Follow the enclosed upstream README and scripts. Use a recursive checkout of the pinned firmware revision for Git version stamping.

To reproduce the web import, save the [viewer archive](https://codeload.github.com/ESPARGOS/esp-web-sdr/zip/6995ed78915a034be54be68abf986d608d7624c4) as `viewer.zip` and the [firmware source archive](https://codeload.github.com/ESPARGOS/esp-sdr/zip/b1e65189a900542ff18358095e01506b3e513afc) as `source.zip` in a scratch directory. From the repository root run the following commands.

```sh
python scripts/vendor-espsdr.py --archives <directory>
python scripts/vendor-espsdr.py --check
node --test scripts/test-espsdr.mjs scripts/test-turboflash.mjs
```

An intentional update requires reviewing both upstream trees, replacing revision and tree digest pins in the importer, verifying the DSP submodule and build dependencies, reviewing the generated diff and matching `manifestHash` in `ui/js/desktop/apps/espsdr/firmware.js` to the new catalog. Keep notices and hardware checks current. Repackage and rebuild using the [web asset workflow](web-assets.md).

## Acceptance

Run `TestDesktopESPSDRBrowser`, `TestDesktopESPSDREdgeCases`, `TestDesktopESPSDRStuckCommandBrowser`, `TestDesktopTurboFlashBrowser` and `TestDesktopCYDCreatorFlashBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`. The browser and Node fixtures simulate hardware. They cannot establish RF sensitivity, board reset behavior or Android USB compatibility.

For physical acceptance, use dedicated test boards and record board revision, transport, browser, firmware commit and result for each supported target. Check consent cancellation before writes, installation, verification and reconnect. Verify a known received frequency in I/Q and supported spectrum modes, unplug while paused and receiving, revoke permission, then reopen. Check both UART rates where available, C5 dual-band reception, C2 crystal handling, S2 capacity and native CDC re-enumeration on Android. Exercise GPIO only on a documented free pin with safe wiring. Physical acceptance remains pending.
