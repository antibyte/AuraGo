# TurboFlash

Open **Development → TurboFlash** on the Virtual Desktop. The controller or programmer connects to the computer running Chrome or Edge. Local firmware files are processed by that browser.

For serial profiles, enable **Virtual Desktop → Serial ports on this computer**. For DFU and USB programmers, enable **USB devices on this computer**. The Desktop must be writable and opened over HTTPS or localhost. The browser asks which device you want to use.

1. Select the target profile and follow its wiring and boot instructions.
2. Select the firmware files and check the flash ranges. BIN files need a start address. For multipart ESP32 images, use the offsets from the firmware build output for each file.
3. Select the device and click **Flash firmware**. Select the bootloader port too if a Leonardo or Micro re-enumerates. USBasp requires separate agreement to the full chip erase.
4. Wait for verification. If the board stays in bootloader mode, restore its normal boot strap and reset it. A stopped write can leave incomplete firmware. Reconnect and flash the complete image again.

## Profiles

The window shows a TurboFlash logo until a target is selected. Each profile then shows a transparent illustration of its board or package. ESP32 profiles depict representative Espressif development boards. Refer to the device documentation for wiring and pin assignments. See the [artwork prompt record](turboflash-artwork.md).

| Target | Connection | Input |
|---|---|---|
| Arduino Uno R3, Nano ATmega328P with Optiboot or ATmegaBOOT | Web Serial, STK500v1 | HEX |
| Arduino Mega 2560 | Web Serial, STK500v2 wiring | HEX |
| Arduino Leonardo or Micro | Web Serial, AVR109 / Caterina | HEX |
| ATmega328P or ATtiny85 | USBasp with 2011-compatible firmware, WebUSB | HEX |
| ATtiny1616 | Single-wire SerialUPDI, Web Serial | HEX |
| ESP32, C2, C3, C5, C6, C61, H2, S2, S3, S31 | Espressif ROM and RAM stub, Web Serial | BIN |
| STM32F103C8 | 3.3 V UART adapter and ROM bootloader, Web Serial | HEX, BIN |
| STM32F411CE | Native USB, ST ROM DFU, WebUSB | HEX, BIN |
| STM32F103C8 | ST-LINK/V2 or V2-1 with J26 or newer, ST-LINK/V3, or Raspberry Pi Debug Probe in CMSIS-DAP v2 bulk mode, WebUSB | HEX, BIN |

Use the board's documentation for its exact connector and voltage. For the F103 UART bootloader, connect TX to PA10, RX to PA9 and share ground. Set the boot pins for system memory and reset before writing. ST-LINK and CMSIS-DAP probes use SWDIO, SWCLK and ground with the target powered as required by the probe. A USBasp using 5 V signaling needs a compatible target or level shifting.

On Windows, WebUSB requires a WinUSB-compatible driver for the selected USB interface. On Linux, check the device's udev permissions. Close software that already owns the interface. Serial adapters use their normal OS serial drivers. A regular USB power cable without data lines cannot enumerate the board.

TurboFlash preserves the portions of affected flash pages outside the selected firmware where the protocol supports page writes. USBasp performs a whole-chip erase, including the bootloader and potentially EEPROM depending on fuse settings. Target fuses, option bytes and protection settings are outside the firmware write range. The DFU profile checks the flash layout reported by the bootloader. Its USB ID is shared by several STM32 parts, so select the exact board manually.

## Implementation references

- The AVR serial profiles follow [Arduino AVR Boards 1.8.6](https://github.com/arduino/ArduinoCore-avr/tree/1.8.6). The USB programmer uses the [USBasp 2011-05-28 protocol](https://www.fischl.de/usbasp/). The ATtiny1616 profile follows the Microchip ATtiny DFP 3.0.138 definition and the [pymcuprog SerialUPDI model](https://github.com/microchip-pic-avr-tools/pymcuprog/blob/main/help.md).
- ESP32 reuses the release-bundled [esptool-js v0.8.0](https://github.com/espressif/esptool-js/tree/v0.8.0) and its RAM stub. UART adapters negotiate 460800 baud after the stub starts, with 115200 as fallback. Native Espressif USB retains its initial rate. The write timeout scales with image size. Raw BIN files can lack target metadata. Always choose the matching board and build offsets.
- [ESPSDR](espsdr.md) uses the same ESP driver and flash job from its own installer. It selects a bundled image set by ROM identity and supports native Espressif USB CDC through WebUSB in addition to Web Serial. Manual file selection and address editing remain in TurboFlash.
- ST ROM transports follow [AN3155](https://www.st.com/resource/en/application_note/an3155-usart-protocol-used-in-the-stm32-bootloader-stmicroelectronics.pdf) and [AN3156](https://www.st.com/resource/en/application_note/an3156-usb-dfu-protocol-used-in-the-stm32-bootloader-stmicroelectronics.pdf). SWD uses the ST-LINK command definitions documented in [OpenOCD 0.12.0](https://github.com/openocd-org/openocd/blob/v0.12.0/src/jtag/drivers/stlink_usb.c) and the [CMSIS-DAP 2.1.1 wire protocol](https://arm-software.github.io/CMSIS_5/DAP/html/index.html). Both use the STM32F103 flash controller described by [ST PM0075](https://www.st.com/en/microcontrollers-microprocessors/stm32f103/documentation.html).
- The DFU profile ends the download with the zero-length `DFU_DNLOAD` that triggers manifestation. The board still has to be returned to its normal boot mode and reset manually.

## Physical acceptance

For each device combination, flash a known hardware test image, confirm verification, then check its behavior after reset. Record the board, bootloader or programmer firmware, OS, browser and result. Test at least one device for every adapter plus each ST-LINK model. Use expendable hardware for interruption, wrong-profile and full-chip-erase checks.

Hardware results are pending. The profiles above list implementation coverage. Automated checks use simulated devices.
