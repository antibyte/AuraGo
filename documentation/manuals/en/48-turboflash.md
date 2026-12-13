# Chapter 48: TurboFlash — flashing firmware in the browser

TurboFlash is an app on the Virtual Desktop. It writes firmware to selected microcontrollers and
then verifies the result by reading it back — entirely in the browser, without extra software and
without a single file leaving the machine.

The decisive point: **the board is attached to the computer running the browser, not to the
AuraGo server.** TurboFlash works with Web Serial and WebUSB, the interfaces Chrome and Edge hand
straight to the browser. The server only delivers the app and checks whether you granted the
hardware access.

The profile catalogue covers 18 targets for AVR, ESP32 and STM32 boards, each with a protocol, a
wiring scheme, an allowed flash range and a verification path. Every flash run works from a plan:
TurboFlash computes the affected flash pages beforehand, writes only those and reads them back
afterwards.

## Contents

1. [Opening it](#opening-it)
2. [What TurboFlash needs](#what-turboflash-needs)
3. [The desktop hardware grants](#the-desktop-hardware-grants)
4. [The interface at a glance](#the-interface-at-a-glance)
5. [The board profiles](#the-board-profiles)
6. [Wiring and boot mode](#wiring-and-boot-mode)
7. [Choosing the firmware file](#choosing-the-firmware-file)
8. [The write plan](#the-write-plan)
9. [The flash run](#the-flash-run)
10. [Reading back and verifying](#reading-back-and-verifying)
11. [Aborting and starting over](#aborting-and-starting-over)
12. [Configuration](#configuration)
13. [Limits](#limits)
14. [Troubleshooting](#troubleshooting)
15. [See also](#see-also)

---

## Opening it

TurboFlash is a permanent part of the Virtual Desktop and has **no switch of its own**. The app
appears in the start menu under **Development** as soon as the Virtual Desktop runs
(`virtual_desktop.enabled`). It stays visible even while the hardware grants are still off — it
then tells you which grant is missing.

| Step | What you do |
| --- | --- |
| 1 | Open the Virtual Desktop in the web interface — in the same browser the board is attached to. |
| 2 | Find **TurboFlash** in the start menu under **Development**. |
| 3 | Pick your target under **Board and connection**. |
| 4 | Read the wiring hint below the selection and set up cables and boot mode accordingly. |
| 5 | Click **Select device** and confirm the browser's device chooser. |
| 6 | Choose the firmware file (or drop it into the window) and check the **Affected flash ranges**. |
| 7 | Click **Flash firmware** and wait for the verification. |

The app can be opened at any time. It sends nothing to the AuraGo server as long as you select no
device and start no flash run. It needs a browser that speaks Web Serial and WebUSB — in practice
Chrome or Edge on a desktop machine. Firefox and Safari bring no Web Serial.

## What TurboFlash needs

| Requirement | Meaning |
| --- | --- |
| Chrome or Edge on the computer with the board | Only these browsers provide Web Serial and WebUSB. |
| HTTPS or `localhost` | Web Serial and WebUSB work only in a secure context. |
| The top-level window | Embedded views, workspace documents and previews get no serial and no USB right from the server; there TurboFlash reports “Open the Desktop over HTTPS or localhost in a top-level window.” |
| Administrator rights in AuraGo | The hardware grants are only handed to administrators. |
| A writable desktop (`virtual_desktop.readonly` off) | In read-only mode flashing is switched off. |
| The board or the programmer at the browser computer | Not at the AuraGo server, not in the Docker container. |
| The matching hardware grant | Serial profiles need the serial grant, USB profiles the USB grant. |

TurboFlash needs **no Docker container, no LLM provider and no network connection**. There is no
AuraGo tool with which the agent could write firmware: flashing is an action that only you trigger
in the browser.

The browser picks the profile, reads the firmware, computes the plan, opens the device, writes and
verifies. The AuraGo server only delivers the app and checks whether the hardware grant was given.
The board receives the flash content, reads it back and computes the checksum.

## The desktop hardware grants

AuraGo does not release hardware access together with the desktop itself, but through two
separate switches. Both live in the web interface under **Config → Apps & workspaces → Virtual Desktop** and are
**off by default**:

| Switch | Web UI | Grants |
| --- | --- | --- |
| `virtual_desktop.serial_browser_enabled` | **Serial ports on this computer** | Web Serial: Uno, Nano, Mega, Leonardo, Micro, ATtiny1616, ESP32, STM32 over UART |
| `virtual_desktop.usb_browser_enabled` | **USB devices on this computer** | WebUSB: USBasp, STM32F411 via DFU, ST-LINK, CMSIS-DAP |

The grants are independent of each other and apply only to their own transport. An ESP32 profile
therefore needs the serial grant, an ST-LINK profile the USB grant. Switch both on and you can
handle both kinds of board.

For both switches the following applies:

- **Administrators only.** A signed-in session without administrator rights never receives the
  grant — not even through an API token.
- **They have no effect in read-only mode.** The server withdraws them as soon as
  `virtual_desktop.readonly` is set.
- **They apply to the browser computer**, not to the AuraGo server. A USB programmer at the server
  is out of reach.

If you flip one of the two switches while a flash run is going, the run is aborted: the app
watches the live grant and stops the write.

### What the app says when something is missing

If a prerequisite is missing, the reason appears as plain text in the app — not as an error
message after the attempt:

| Message in the app | Meaning |
| --- | --- |
| Desktop hardware access is unavailable. | The Virtual Desktop is switched off. |
| Flashing is disabled in read-only mode. | `virtual_desktop.readonly` is set. |
| Open the Desktop over HTTPS or localhost in a top-level window. | No secure context, or the app runs embedded. |
| Use desktop Chrome or Edge with support for this connection. | The browser or the page does not allow the procedure. |
| Enable “Serial ports on this computer” … | The serial grant is missing. |
| Enable “USB devices on this computer” … | The USB grant is missing. |

## The interface at a glance

The app is split into two areas: a scrollable body holding the target, the firmware and an
illustration of the selected board — and above it a fixed action bar with the buttons and the
progress.

| Area | Content |
| --- | --- |
| Header | The introduction sentence and a badge with the transport: **Web Serial** or **WebUSB**. Without a selected profile it stays empty. |
| **Target** | The **Board and connection** picker (grouped by AVR, ESP32, STM32), the wiring hint, the **Select device** button, the **Device selected** indicator, and the line that names a missing grant. |
| **Firmware** | The button **Choose firmware files or drop them here**, the list of chosen files with an optional **Start address**, the list of **Affected flash ranges**, and the error line. |
| Illustration | A transparent picture of the selected board. Without a profile you see the TurboFlash logo. |

### The action bar

| Control | Effect |
| --- | --- |
| Consent checkbox | Only visible for the USBasp profiles: “I agree to erase the entire AVR flash, including the bootloader. Depending on the fuse settings, EEPROM can also be erased.” Without the tick, **Flash firmware** stays disabled. |
| **Flash firmware** | Starts the run. Enabled as soon as profile, device and plan are in place. |
| **Cancel** | Aborts a running operation. Only visible during a run. |
| **Select bootloader port** | Appears only when the board opens a bootloader port of its own (Leonardo, Micro). |
| Progress bar | Without a fixed length while the target is still being detected; afterwards it counts the flash pages. |
| Status line | The current phase: Detecting target…, Preparing flash pages…, Writing firmware…, Verifying flash… |
| Detail line | The concrete error code in plain text, for example when a check is refused. |

## The board profiles

The picker is grouped by family. Each profile describes exactly one target: a protocol, an allowed
flash range, a page size and an identity check. Two profiles share one illustration: the two Nano
variants and the two STM32F103 routes use the picture of the same board each.

| Profile | Family | Transport | Protocol | File | Flash range |
| --- | --- | --- | --- | --- | --- |
| Arduino Uno R3 | AVR | Web Serial | STK500v1 | HEX | 32256 bytes, page 128 bytes |
| Arduino Nano (Optiboot) | AVR | Web Serial | STK500v1 | HEX | 30720 bytes, page 128 bytes |
| Arduino Nano (ATmegaBOOT) | AVR | Web Serial | STK500v1 | HEX | 30720 bytes, page 128 bytes |
| Arduino Mega 2560 | AVR | Web Serial | STK500v2 | HEX | 253952 bytes, page 256 bytes |
| Arduino Leonardo | AVR | Web Serial | AVR109 (Caterina) | HEX | 28672 bytes, page 128 bytes |
| Arduino Micro | AVR | Web Serial | AVR109 (Caterina) | HEX | 28672 bytes, page 128 bytes |
| ATmega328P · USBasp | AVR | WebUSB | USBasp | HEX | 32768 bytes, page 128 bytes |
| ATtiny85 · USBasp | AVR | WebUSB | USBasp | HEX | 8192 bytes, page 64 bytes |
| ATtiny1616 · SerialUPDI | AVR | Web Serial | SerialUPDI | HEX | 16384 bytes, page 64 bytes |
| ESP32 | ESP32 | Web Serial | esptool ROM loader and RAM stub | BIN | 16 MiB, page 4096 bytes |
| ESP32-S2 | ESP32 | Web Serial | esptool ROM loader and RAM stub | BIN | 16 MiB, page 4096 bytes |
| ESP32-S3 | ESP32 | Web Serial | esptool ROM loader and RAM stub | BIN | 16 MiB, page 4096 bytes |
| ESP32-C3 | ESP32 | Web Serial | esptool ROM loader and RAM stub | BIN | 16 MiB, page 4096 bytes |
| ESP32-C6 | ESP32 | Web Serial | esptool ROM loader and RAM stub | BIN | 16 MiB, page 4096 bytes |
| STM32F103C8 · UART | STM32 | Web Serial | ST ROM bootloader over UART | HEX, BIN | 65536 bytes at 0x08000000, page 1024 bytes |
| STM32F411CE · USB-DFU | STM32 | WebUSB | ST ROM DFU | HEX, BIN | 512 KiB at 0x08000000, sectors of 16/64/128 KiB |
| STM32F103C8 · ST-LINK | STM32 | WebUSB | SWD via ST-LINK | HEX, BIN | 65536 bytes at 0x08000000, page 1024 bytes |
| STM32F103C8 · CMSIS-DAP v2 | STM32 | WebUSB | SWD via CMSIS-DAP v2 | HEX, BIN | 65536 bytes at 0x08000000, page 1024 bytes |

### The identity check

Before the first write command, TurboFlash reads the chip's identity and aborts if it does not
match the profile. This is the guard against “right file, wrong board”:

| Family | Check |
| --- | --- |
| AVR (serial) | The controller's three signature bytes, for example 0x1E 0x95 0x0F on the ATmega328P. |
| AVR (USBasp) | The same signature check, repeated after the erase. |
| ATtiny1616 | The signature row in the NVM area. |
| ESP32 | The chip name reported by the ROM must match the profile (ESP32, ESP32S2, ESP32S3, ESP32C3, ESP32C6). In addition the chip in the image header, the reported flash size and the protection state are checked. |
| STM32 UART | The bootloader's target ID (0x410 for the F103) and the reported flash size. |
| STM32 DFU | The internal flash layout reported by the bootloader must match the profile sector by sector. |
| STM32 SWD | The target ID 0x410 and the flash size read from the target; the flash must be unlockable. |
| STM32 ST-LINK | Besides the target ID, TurboFlash checks the firmware of the probe. |

A mismatch aborts with “The connected chip does not match the selected profile”; with the DFU
profile with “The DFU device did not report the expected internal flash layout”, with an ESP32
image with “The image header identifies a different ESP32 chip”, with a protected device with “The
device is protected or does not provide the required flash access”, and with an outdated probe
with “Update the ST-LINK firmware and reconnect the probe in normal mode.”

## Wiring and boot mode

Below the profile picker sits a short wiring hint that matches the selected protocol. The
essentials:

| Protocol | Hint from the app |
| --- | --- |
| STK500v1 and v2 (Uno, Nano, Mega) | Connect the board with a data-capable USB cable. TurboFlash resets the serial bootloader. |
| AVR109 (Leonardo, Micro) | Connect the board over USB. The 1200-baud reset opens a separate bootloader port. |
| USBasp | Connect the USBasp to the target's ISP pins and check the target supply and programmer voltage jumper. |
| SerialUPDI | Connect a voltage-matched, single-wire SerialUPDI adapter and common ground. |
| ESP32 | Connect a data-capable USB cable. If necessary, hold BOOT while pressing RESET, then release BOOT. |
| STM32 UART | Connect a 3.3 V UART adapter with crossed TX and RX and common ground. Set BOOT0 high and reset the board. |
| STM32 DFU | Enter the STM32 ROM bootloader and connect its native USB port. The DFU interface may require a compatible driver. |
| STM32 SWD | Connect SWDIO, SWCLK and ground plus the target reference voltage where required. Power the target and connect the probe over USB. |

From the device documentation on top of that: the STM32 UART bootloader listens on PA9 (TX) and
PA10 (RX) — the adapter's TX goes to PA10, the adapter's RX to PA9. Power the target the way the
probe demands it. A USBasp with 5 V signal levels needs a matching target or a level shifter. Close
any software that already holds the same port: a USB cable without data lines makes the board not
appear at all. On Windows, WebUSB needs a WinUSB-compatible driver for the USB interface in
question; on Linux it needs the matching udev permissions.

## Choosing the firmware file

You pick the file with the button **Choose firmware files or drop them here** — or by dragging it
into the firmware field.

| File type | Address | Use |
| --- | --- | --- |
| `.hex` | Taken from the file (Intel HEX records with extended addresses). | AVR boards and STM32, when the board tool produces HEX. |
| `.bin` | You have to enter it. | ESP32 and STM32, when the board tool produces a raw binary image. |

The file extension decides how TurboFlash reads the file. If the extension does not match the
profile, the file is refused.

### Start addresses for BIN files

Every BIN file gets its own **Start address** field. For a single file, TurboFlash pre-fills the
address of the profile (so 0x0 on the ESP32 and 0x08000000 on the STM32 profiles). With several
files the fields stay empty and you enter the offsets yourself.

- Format: `0x` followed by up to eight hexadecimal digits or up to ten decimal digits.
- For the ESP32 the addresses must be aligned to **4 KiB**; otherwise TurboFlash refuses the file.
- For the STM32 profiles the address must lie inside the flash range of the profile.

### ESP32 with several files

An ESP32 image usually consists of several parts: bootloader, partition table and application.
Select all parts as individual BIN files and enter for each part the offset from the build output.
TurboFlash places them on the board in a single run. The order of the files does not matter,
because every file carries its own address — what counts is the correct offset.

### Limits of the file selection

| Limit | Value |
| --- | --- |
| Files per profile | 1, up to 16 on the ESP32 |
| Total size of the selected files | 32 MiB |
| Size of the merged image | 16 MiB |
| Allowed extensions | `.hex`, `.bin` — depending on the profile |

## The write plan

Before anything is written, TurboFlash reads the file, computes the plan and shows the result
under **Affected flash ranges** — as a list of addresses such as “0x08000000 – 0x080003FF”. That
plan is the basis for everything else: exactly those pages are written, and exactly those pages
are read back.

### How the plan is computed

1. The file is read: HEX records keep their addresses, BIN files get the start address you
   entered.
2. Adjacent ranges are merged. **Overlapping** ranges are refused — so one file must not claim
   the same address twice.
3. Every range is split into the flash pages of the profile: 128 bytes on the AVR boards, 1024
   bytes for STM32 UART and SWD, 4096 bytes on the ESP32, sectors on the DFU profile.
4. Ranges outside the allowed flash range of the profile are refused.

### What happens to the bytes that are not described

With the profiles that can write page by page, TurboFlash reads every partially described page
from the board first, replaces only the described bytes and writes the whole page back. The rest
of the page stays untouched — an ESP32 or STM32 image therefore does not wipe the rest of the
flash.

The USBasp is the exception: there the programmer erases the **whole** chip before it writes.
That is why it asks for its own consent, and why the affected-ranges display then covers the
complete flash.

## The flash run

**Flash firmware** starts the run. The status line names the phase afterwards:

| Phase | What happens |
| --- | --- |
| Detecting target… | The port or USB device is opened, the chip identity is read. |
| Preparing flash pages… | The pages to write are built; partially described pages are read from the board in the process. |
| Writing firmware… | The pages are written. On the ESP32 the writer merges the pages into one pass. |
| Verifying flash… | Every planned page is read back and compared. |

The progress bar counts the pages during the write and verify phase; it has no fixed length, the
whole thing depends on the board and the file size.

### The bootloader port

Leonardo and Micro open a bootloader port of their own when they are reset. TurboFlash handles
this in two steps: first it resets the board with a 1200-baud touch, then it asks you with
**Select bootloader port** to confirm the bootloader's serial port. If the port does not appear —
or disappears again — open the picker again and reset the board. You have 45 seconds for this.

If you pick the wrong port, the run aborts with “The connected chip does not match the selected
profile” before anything is written.

### Only one run at a time

TurboFlash allows only one flash run per browser origin. If you start one in a second tab, you get
“TurboFlash is already flashing in another window or tab.” — the second run does not start.

## Reading back and verifying

The most important difference to a classic flashing tool: **TurboFlash checks the result and only
then reports success.** A green status means “read and compared”, not “written”.

| Profile | How it is verified |
| --- | --- |
| AVR (STK500v1, STK500v2, AVR109), USBasp, ATtiny1616 (SerialUPDI), STM32 UART, DFU, SWD | Every planned page is read back and compared byte by byte with the planned version. |
| ESP32 | The RAM stub computes an MD5 checksum over each written range; TurboFlash compares it with the locally computed sum. |

If the data does not match, TurboFlash aborts with “The bytes read back from flash differ from
the firmware”. Since writing had already happened, the result in the app reads **“Flash
interrupted. Reconnect the device and flash the firmware again.”**

### What happens after the verification

| Profile | Completion |
| --- | --- |
| AVR (serial) | The bootloader is left, the board runs normally. |
| ESP32 | The board is hard-reset and starts the new firmware. |
| STM32 UART | The bootloader is asked to start, if it supports that. |
| STM32 DFU | The download ends with an empty DFU-DOWNLOAD, which triggers manifestation. Afterwards the board has to be returned **by hand** to its normal boot mode and reset. |
| STM32 SWD | The flash is locked again and the core is reset. |
| USBasp | No completion command — the chip was erased completely and written. |

With the DFU profile this is the one place where TurboFlash deliberately leaves work to you.
There, after a successful verification, it says: **“Flash verified. Return the board to its normal
boot mode and reset it.”**

## Aborting and starting over

| Trigger | What happens |
| --- | --- |
| **Cancel** in the action bar | The run ends with “Operation cancelled.” |
| The device is unplugged | The run ends with “The device was disconnected.” |
| A grant is withdrawn | The run ends, the device is discarded. |
| The session ends or the window is closed | The run ends; open devices are closed. |

If writing had already happened, the result counts as **interrupted**: “Flash interrupted.
Reconnect the device and flash the firmware again.” The flash may then be incomplete, and there is
**no automatic replay**. You reconnect the device and flash the complete image again. After every
abort the connection is closed cleanly so that a new board can be attached.

## Configuration

TurboFlash has **no settings of its own**. Everything that influences it comes from the switches
of the environment:

| Switch | Effect |
| --- | --- |
| `virtual_desktop.enabled` | The Virtual Desktop runs — TurboFlash starts with it. |
| `virtual_desktop.readonly` | The desktop is read-only; flashing is switched off. |
| `virtual_desktop.serial_browser_enabled` | Allows the Web Serial profiles. |
| `virtual_desktop.usb_browser_enabled` | Allows the WebUSB profiles. |

TurboFlash stores nothing: no firmware, no device data, no logs. There is no database, no
configuration file and no cache outside the browser. Once you close the window, nothing is left.

## Limits

- **Hardware acceptance is still pending.** The profiles in this chapter describe what is
  implemented. The results of the tests on real hardware are still marked as open in the deep dive;
  the automated tests work with simulated devices. Expect surprises on your first board and use a
  throwaway board while you experiment.
- **Fuses, option bytes and protection settings lie outside the write range.** TurboFlash does not
  change them. A chip with write protection enabled is refused.
- **The USBasp erases the whole chip.** The bootloader and — depending on the fuse settings — the
  EEPROM are lost with it.
- **The DFU USB ID is not unique.** Several STM32 parts share the same USB identifier; pick the
  exact board by hand.
- **Only what was planned is verified.** Bytes outside the planned pages are not read back — they
  were not changed either.
- **An abort can leave the flash incomplete.** There is no resume, only a new complete run.
- **Nothing flows to the server.** Firmware, port data and device identifiers stay in the browser.
- **Only Chrome and Edge, and only in the top-level window.** Other browsers report “Use desktop
  Chrome or Edge with support for this connection”; embedded views, workspace apps and previews
  get no serial and no USB right from the server.
- **The agent cannot flash.** There is no AuraGo tool for it.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| “Desktop hardware access is unavailable.” or “Flashing is disabled in read-only mode.” | The Virtual Desktop is switched off, or `virtual_desktop.readonly` is set. Both cases are described earlier in this chapter. |
| “Open the Desktop over HTTPS or localhost in a top-level window.” | No secure context, or the app runs in an embedded view. Open the Desktop directly in the browser over HTTPS or `localhost`. |
| “Use desktop Chrome or Edge with support for this connection.” | The browser does not speak Web Serial or WebUSB, or the page does not allow the procedure. |
| The app asks you to switch on the serial grant | `virtual_desktop.serial_browser_enabled` is off. Switch on **Config → Apps & workspaces → Virtual Desktop** → Serial ports on this computer. |
| The app asks you to switch on the USB grant | `virtual_desktop.usb_browser_enabled` is off. Switch on **Config → Apps & workspaces → Virtual Desktop** → USB devices on this computer. |
| “Device selection ended” without a device | You cancelled or denied the browser's chooser. Click **Select device** again. |
| “Access was denied. Check the browser permission, the USB driver and system device permissions.” | The browser or the operating system refuses access to the interface. Check the WebUSB driver on Windows and the udev rules on Linux. |
| “The device could not be opened. Close other apps that use it and check the driver.” | The port is busy, for example by an open serial terminal. Close the other application. |
| “TurboFlash is already flashing in another window or tab.” | A run is already going in this browser. Close the other window or wait for it to finish. |
| “The programmer could not reach the target. Check the wiring and boot mode.” | Cables, voltage or boot mode do not match. Check the wiring and the boot mode. |
| “The device stopped responding.” | The communication timed out. Check the connection and the boot mode. |
| “The device was disconnected.” | Cable or board was unplugged during the run. Set it up again. |
| “The connected chip does not match the selected profile.” | Wrong board, wrong bootloader, or a board that booted into another mode. Check board and profile. |
| “The image header identifies a different ESP32 chip.” | The image belongs to a different ESP32 type. Take the matching image. |
| “The Intel HEX records or checksums are invalid.” | The file is damaged or is not an Intel HEX file. Produce it again. |
| “Check the file type, size and number of firmware files for this board.” | Wrong extension, file too large, empty selection or too many files for this profile. |
| “Enter a valid start address. ESP32 addresses must be aligned to 4 KiB.” | The start address is missing, not allowed, or not aligned on the ESP32. Enter the offset from the build output. |
| “The firmware extends outside the allowed flash range.” | Address or file size does not fit the board. Check profile and address. |
| “The firmware ranges overlap.” | Two files claim the same address. Correct the offsets. |
| “The DFU device did not report the expected internal flash layout.” | The board in the DFU interface is not the expected one. Pick the exact board. |
| “The detected ESP32 did not report a usable flash size.” | The chip could not be read, or the flash is protected. Check board and cable. |
| “The device is protected or does not provide the required flash access.” | Secure Boot, flash encryption or an enabled write protection blocks the run. |
| “Update the ST-LINK firmware and reconnect the probe in normal mode.” | The probe is in mass-storage or trace mode instead of debug mode, or its firmware is too old. |
| “The bytes read back from flash differ from the firmware.” | The write was incomplete or the board was disturbed. Set it up again and flash the complete image once more. |
| “Confirm the full chip erase to continue.” | With the USBasp profiles the consent checkbox in the action bar is missing. |
| “Communication failed. Check the connection and boot mode.” | The connection broke, or the device did not answer as expected. |

## See also

- [Chapter 4](04-webui.md) — the Virtual Desktop, the app overview and Quick Connect
- [Chapter 7](07-configuration.md) — the configuration switches of your installation
- [Chapter 14](14-security.md) — administrator rights, read-only mode and the limits of the desktop
- [Chapter 16](16-troubleshooting.md) — general troubleshooting
- [TurboFlash (deep dive)](../../turboflash.md) — protocol basics and the pending hardware
  acceptance
- [TurboFlash artwork (deep dive)](../../turboflash-artwork.md) — the image templates of the boards
- [Desktop API (deep dive)](../../desktop-api.md) — rights, read-only mode and invocation lifetime
- [Quick Connect: serial access (deep dive)](../../quick-connect-serial.md) — the serial ports of
  the same grant

---

**Previous Chapter:** [Chapter 47: Chibi Sensei](./47-chibi-sensei.md)
**Next Chapter:** [Chapter 49: HomeDash](./49-homedash.md)
