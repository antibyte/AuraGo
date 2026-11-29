# esp32_devkit_v1 — DOIT ESP32 DEVKIT V1 (30-pin) / DOIT ESP32 DEVKIT V1 (30-polig)

Kind: maker schematic for the header nets (DOIT, read as a third-party copy) plus three independent pinout figures for the physical placement; Espressif's ESP32 datasheet for the pin functions. The board has long outgrown its maker: most boards sold are unbranded clones of this layout.
Pins: 30; types: power 2; ground 2; signal 1; data 0; io 25; nc 0
Status: complete for the 30-pin layout; the 36-pin version is not covered

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| J1.1 | VIN | Supply input to the 3.3 V regulator; USB 5 V arrives here through a Schottky diode | Versorgungseingang zum 3,3-V-Regler; die USB-5 V kommen hier über eine Schottky-Diode an | power |
| J1.2 | GND | Ground | Masse | ground |
| J1.3 | GPIO13 | Silk D13. ADC2_CH4, TOUCH4, JTAG MTCK, HSPI MOSI | Aufdruck D13. ADC2_CH4, TOUCH4, JTAG MTCK, HSPI MOSI | io |
| J1.4 | GPIO12 | Silk D12. Strapping pin (MTDI). ADC2_CH5, TOUCH5, HSPI MISO | Aufdruck D12. Strapping-Pin (MTDI). ADC2_CH5, TOUCH5, HSPI MISO | io |
| J1.5 | GPIO14 | Silk D14. ADC2_CH6, TOUCH6, JTAG MTMS, HSPI SCK | Aufdruck D14. ADC2_CH6, TOUCH6, JTAG MTMS, HSPI SCK | io |
| J1.6 | GPIO27 | Silk D27. ADC2_CH7, TOUCH7 | Aufdruck D27. ADC2_CH7, TOUCH7 | io |
| J1.7 | GPIO26 | Silk D26. ADC2_CH9, DAC_2 | Aufdruck D26. ADC2_CH9, DAC_2 | io |
| J1.8 | GPIO25 | Silk D25. ADC2_CH8, DAC_1 | Aufdruck D25. ADC2_CH8, DAC_1 | io |
| J1.9 | GPIO33 | Silk D33. ADC1_CH5, TOUCH8, 32 kHz crystal 32K_XN | Aufdruck D33. ADC1_CH5, TOUCH8, 32-kHz-Quarz 32K_XN | io |
| J1.10 | GPIO32 | Silk D32. ADC1_CH4, TOUCH9, 32 kHz crystal 32K_XP | Aufdruck D32. ADC1_CH4, TOUCH9, 32-kHz-Quarz 32K_XP | io |
| J1.11 | GPIO35 | Input only. Silk D35. ADC1_CH7 | Nur Eingang. Aufdruck D35. ADC1_CH7 | io |
| J1.12 | GPIO34 | Input only. Silk D34. ADC1_CH6 | Nur Eingang. Aufdruck D34. ADC1_CH6 | io |
| J1.13 | GPIO39 | Input only. Silk VN. ADC1_CH3, SENSOR_VN | Nur Eingang. Aufdruck VN. ADC1_CH3, SENSOR_VN | io |
| J1.14 | GPIO36 | Input only. Silk VP. ADC1_CH0, SENSOR_VP | Nur Eingang. Aufdruck VP. ADC1_CH0, SENSOR_VP | io |
| J1.15 | EN | Chip enable CHIP_PU; low resets; EN button, 10 kΩ pull-up | Chip-Freigabe CHIP_PU; low setzt zurück; EN-Taster, 10-kΩ-Pull-up | signal |
| J2.1 | 3V3 | 3.3 V rail (regulator output) | 3,3-V-Schiene (Reglerausgang) | power |
| J2.2 | GND | Ground | Masse | ground |
| J2.3 | GPIO15 | Silk D15. Strapping pin (MTDO). ADC2_CH3, TOUCH3, HSPI SS | Aufdruck D15. Strapping-Pin (MTDO). ADC2_CH3, TOUCH3, HSPI SS | io |
| J2.4 | GPIO2 | Silk D2. Strapping pin; blue LED (lights when high), 10 kΩ pull-down. ADC2_CH2, TOUCH2 | Aufdruck D2. Strapping-Pin; blaue LED (leuchtet bei high), 10-kΩ-Pull-down. ADC2_CH2, TOUCH2 | io |
| J2.5 | GPIO4 | Silk D4. ADC2_CH0, TOUCH0 | Aufdruck D4. ADC2_CH0, TOUCH0 | io |
| J2.6 | GPIO16 | Silk RX2. UART2 RXD | Aufdruck RX2. UART2 RXD | io |
| J2.7 | GPIO17 | Silk TX2. UART2 TXD | Aufdruck TX2. UART2 TXD | io |
| J2.8 | GPIO5 | Silk D5. Strapping pin, 10 kΩ pull-up. VSPI SS | Aufdruck D5. Strapping-Pin, 10-kΩ-Pull-up. VSPI SS | io |
| J2.9 | GPIO18 | Silk D18. VSPI SCK | Aufdruck D18. VSPI SCK | io |
| J2.10 | GPIO19 | Silk D19. VSPI MISO | Aufdruck D19. VSPI MISO | io |
| J2.11 | GPIO21 | Silk D21. I2C SDA in the Arduino core | Aufdruck D21. I2C SDA im Arduino-Core | io |
| J2.12 | GPIO3 | Silk RX0. UART0 RXD; USB-serial chip | Aufdruck RX0. UART0 RXD; USB-Seriell-Chip | io |
| J2.13 | GPIO1 | Silk TX0. UART0 TXD; USB-serial chip and boot messages, 10 kΩ pull-up | Aufdruck TX0. UART0 TXD; USB-Seriell-Chip und Boot-Meldungen, 10-kΩ-Pull-up | io |
| J2.14 | GPIO22 | Silk D22. I2C SCL in the Arduino core | Aufdruck D22. I2C SCL im Arduino-Core | io |
| J2.15 | GPIO23 | Silk D23. VSPI MOSI | Aufdruck D23. VSPI MOSI | io |

Not on the headers (schematic): GPIO0 (FLASH/BOOT button to GND, R5 10 k pull-up, auto-reset transistor VT2), GPIO6 to GPIO11 (module pins 17 to 22, not connected). Board parts: red power LED, blue LED from GPIO2 through R15 1 k to GND, R6 10 k GPIO2 to GND, R10 10 k TX0 to 3V3, R11 10 k GPIO5 to 3V3, R4 10 k EN to 3V3, EN button to GND, CP2102 USB bridge on TX0/RX0 through R2/R3 1 k, auto-reset through VT1/VT2 (DTR, RTS), D1 SS14 from USB VBUS to VIN, U1 NCP1117 from VIN to VDD3V3.

## View
Component side (module, USB bridge, regulator, buttons). The catalog draws the board with the Micro-USB socket at the top, antenna at the bottom (`connector: top`): left J2.1 to J2.15, right J1.1 to J1.15, top to bottom. Basis:
- CIRCUITSTATE figure (looked at): component side, antenna up, USB down; rows numbered 1 to 15 from the USB end on both sides; left row 1 VIN, 2 GND, 3 GPIO13 … 15 ENABLE; right row 1 3.3V, 2 GND, 3 GPIO15 … 15 GPIO23. Its numbers match J1 (left) and J2 (right) of the DOIT schematic.
- Random Nerd Tutorials figure "ESP32 DEVKIT V1 – DOIT, version with 30 GPIOs" (looked at) and Last Minute Engineers figure "ESP32 Dev. Board Pinout" (looked at): the same side, the same orientation, the same order.
- The three figures show USB at the bottom; the catalog's lists are that view turned by 180 degrees (a rotation, not a mirror), so the left column of the figures (VIN … EN, bottom to top) becomes the right column top to bottom.

## Sources
1. DOIT (doit.am), schematic of the ESP32 DEVKIT V1: one sheet "Schematic Prints", title block company DOIT, drawn SLJ, checked YP, name field still "ESP12E" and date 2014-04-13 from the template, PDF created 2016-12-20; read as the copy at https://embedded-systems-design.github.io/overview-of-the-esp32-devkit-doit-v1/SchematicsforESP32.pdf — J1 and J2 (THT_Male_P_1x15) with all 30 nets, U3 ESP32 module pins, buttons, LEDs, pull resistors, CP2102, NCP1117, D1; rendered and zoomed. DOIT's own distribution is the archive esp32manual.rar in github.com/SmartArduino/ESPboard (linked as "SchematicsForESP32Board" from the SZDOIT wiki page https://github.com/SmartArduino/SZDOITWiKi/wiki/ESP8266---ESP32), which was not opened. Accessed 2026-11-29
2. Espressif, ESP32 Series Datasheet Version 5.3, https://documentation.espressif.com/esp32_datasheet_en.pdf — table 2-1 pin overview (functions per GPIO), section 2.3.1 (input-only pins, flash pins), section 3 boot configurations with tables 3-1, 3-3, 3-4, 3-5, table 5-3 DC characteristics (VIH max VDD + 0.3 V); read as text. Accessed 2026-11-29
3. Espressif, arduino-esp32, variants/doitESP32devkitV1/pins_arduino.h, https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/doitESP32devkitV1/pins_arduino.h — LED_BUILTIN 2, TX 1, RX 3, SDA 21, SCL 22, SS 5, MOSI 23, MISO 19, SCK 18. Accessed 2026-11-29
4. CIRCUITSTATE Electronics (Vishnu Mohanan), "DOIT ESP32 DevKit V1 Pinout", Rev. 0.1, 17-12-2022, page https://circuitstate.com/esp32dkpinref, figure https://circuitstate.com/wp-content/uploads/2022/12/ESP32-DevKit-V1-Pinout-Diagram-r0.1-CIRCUITSTATE-Electronics-2.png — looked at; silk labels, physical pin numbers 1 to 15, LED on GPIO2; the page gives VIN as 4 to 12 V. Accessed 2026-11-29
5. Random Nerd Tutorials, figure "ESP32 DEVKIT V1 – DOIT, version with 30 GPIOs", https://i0.wp.com/randomnerdtutorials.com/wp-content/uploads/2018/08/ESP32-DOIT-DEVKIT-V1-Board-Pinout-30-GPIOs-Copy.png — looked at; and the page https://randomnerdtutorials.com/esp32-pinout-reference-gpios/ (it shows the 36-pin version and says pin locations change with the manufacturer). Accessed 2026-11-29
6. Last Minute Engineers, "ESP32 Pinout Reference", last updated Jan 20, 2026, https://lastminuteengineers.com/esp32-pinout-reference/, figure https://lastminuteengineers.com/wp-content/uploads/iot/ESP32-Pinout.png — looked at; 30-pin board, silk labels. Accessed 2026-11-29
Read but not used as a source: Zephyr Project board page "DOIT ESP32-DevKit-V1" (no pin table; LED on GPIO2, BOOT on GPIO0). Not opened: smartarduino.com product image (HTTP 404).

## Cross-check
Schematic J1 pins 1 to 15 = VIN, GND, GPIO13, GPIO12, GPIO14, GPIO27, A9 (GPIO26), A8 (GPIO25), A5 (GPIO33), A4 (GPIO32), A7 (GPIO35), A6 (GPIO34), VN (GPIO39), VP (GPIO36), EN. The three figures, left column from the USB end: VIN, GND, 13, 12, 14, 27, 26, 25, 33, 32, 35, 34, 39/VN, 36/VP, EN. Match on all 15.
Schematic J2 pins 1 to 15 = VDD3V3, GND, GPIO15, GPIO2, GPIO4, RX2 (GPIO16), TX2 (GPIO17), GPIO5, GPIO18, GPIO19, GPIO21, RX0 (GPIO3), TX0 (GPIO1), GPIO22, GPIO23. The three figures, right column from the USB end: 3V3, GND, 15, 2, 4, 16/RX2, 17/TX2, 5, 18, 19, 21, 3/RX0, 1/TX0, 22, 23. Match on all 15.
The schematic's net names A4 to A9 were resolved through the module symbol U3: A4 pin 8 GPIO32, A5 pin 9 GPIO33, A6 pin 6 GPI34, A7 pin 7 GPI35, A8 pin 10 GPIO25, A9 pin 11 GPIO26.

Differences found:
- Strapping pins: Random Nerd Tutorials lists six (with GPIO4); the datasheet names five (GPIO0, GPIO2, MTDI = GPIO12, MTDO = GPIO15, GPIO5). The datasheet was followed.
- VIN range: CIRCUITSTATE says 4 to 12 V, Last Minute Engineers says a regulated 5 V; the schematic shows an NCP1117, CIRCUITSTATE's drawing an AMS1117. No range is stated in the catalog.
- 3V3 output current: Last Minute Engineers says 600 mA; not confirmed by a maker document, left out.
- The schematic's title block still carries the template's name "ESP12E" and date 2014-04-13; the PDF itself dates from 2016-12-20.

## Choices
- Position ids J1 and J2 from the DOIT schematic; the boards print no header names. Pin 1 of both is at the USB end.
- Names are the GPIO numbers, as on the ESP32-DevKitC item; the silk labels (D13, VP, VN, RX2, TX0 …) are in the function text.
- EN is `signal`; VIN and 3V3 `power`; every GPIO `io`, also the input-only ones (said first in the function) and TX0/RX0.
- Only the 30-pin layout. The 36-pin board sold under the same name is mentioned in the notes and not drawn.
- No VIN voltage range (sources differ, regulators differ between clones).

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| J1.1 | VIN | power | DOIT schematic J1 pin 1 VIN (D1 SS14 from VCCUSB, NCP1117 input); CIRCUITSTATE figure: left row pin 1 VIN at the USB end; RNT and LME figures: VIN beside the USB socket |
| J1.4 | GPIO12 | io | DOIT schematic J1 pin 4 GPIO12 (module pin 14 GPIO12/AD2_5/T5); figures: D12 fourth from the USB end; ESP32 datasheet 3.2: MTDI selects VDD_SDIO |
| J1.14 | GPIO36 | io | DOIT schematic J1 pin 14 VP (module pin 4 SENSOR_VP/GPI36); figures: VP = GPIO36 second from the antenna end; datasheet table 2-1: SENSOR_VP GPIO36, type I |
| J1.15 | EN | signal | DOIT schematic J1 pin 15 EN (R4 10K to VDD3V3, EN button); figures: EN at the antenna end |
| J2.1 | 3V3 | power | DOIT schematic J2 pin 1 VDD3V3 (NCP1117 output); CIRCUITSTATE figure: right row pin 1 3.3V at the USB end; RNT and LME figures: 3V3 |
| J2.4 | GPIO2 | io | DOIT schematic J2 pin 4 GPIO2, R6 10K to GND, blue LED through R15 1K to GND; pins_arduino.h LED_BUILTIN = 2; figures: D2 fourth from the USB end |
| J2.6 | GPIO16 | io | DOIT schematic J2 pin 6 RX2 = module pin 27 GPIO16/RXD2; figures: RX2 = GPIO16 |
| J2.15 | GPIO23 | io | DOIT schematic J2 pin 15 GPIO23; figures: D23 at the antenna end; pins_arduino.h MOSI = 23 |

UNVERIFIED: that the schematic copy is DOIT's unchanged file (DOIT's own archive was not opened; the title block names DOIT). The VIN range and the 3V3 current are not stated. Clones may differ; nothing else is open on the 30 pins.
