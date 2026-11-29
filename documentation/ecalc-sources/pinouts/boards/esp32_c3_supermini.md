# esp32_c3_supermini — ESP32-C3 SuperMini / ESP32-C3 SuperMini

Kind: maker document (NoLogo's product page with pin figure, schematic and photo; NoLogo is the maker named by the Arduino core variant and by the Zephyr board page) cross-checked against one independent figure; Espressif's ESP32-C3 datasheet for the pin functions. The board is also made by others and cloned.
Pins: 16; types: power 2; ground 1; signal 0; data 0; io 13; nc 0
Status: complete; positions agree in all sources read

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| H1.1 | GPIO5 | ADC2_CH0; FSPIWP; JTAG MTDI; SPI MISO in the Arduino core (silk 5) | ADC2_CH0; FSPIWP; JTAG MTDI; SPI MISO im Arduino-Core (Aufdruck 5) | io |
| H1.2 | GPIO6 | FSPICLK; JTAG MTCK; SPI MOSI in the Arduino core (silk 6) | FSPICLK; JTAG MTCK; SPI MOSI im Arduino-Core (Aufdruck 6) | io |
| H1.3 | GPIO7 | FSPID; JTAG MTDO; SPI SS in the Arduino core (silk 7) | FSPID; JTAG MTDO; SPI SS im Arduino-Core (Aufdruck 7) | io |
| H1.4 | GPIO8 | Strapping pin; blue LED (lights when low), 10 kΩ pull-up; I2C SDA in the Arduino core (silk 8) | Strapping-Pin; blaue LED (leuchtet bei low), 10-kΩ-Pull-up; I2C SDA im Arduino-Core (Aufdruck 8) | io |
| H1.5 | GPIO9 | Strapping pin; BOOT button to GND, 10 kΩ pull-up; I2C SCL in the Arduino core (silk 9) | Strapping-Pin; BOOT-Taster gegen GND, 10-kΩ-Pull-up; I2C SCL im Arduino-Core (Aufdruck 9) | io |
| H1.6 | GPIO10 | FSPICS0 (silk 10) | FSPICS0 (Aufdruck 10) | io |
| H1.7 | GPIO20 | U0RXD, UART0 receive (silk 20) | U0RXD, UART0-Empfang (Aufdruck 20) | io |
| H1.8 | GPIO21 | U0TXD, UART0 transmit (silk 21) | U0TXD, UART0-Senden (Aufdruck 21) | io |
| H2.8 | 5V | USB VBUS, directly; also the input for an external supply to the regulator | USB-VBUS, direkt; auch Eingang für eine externe Versorgung zum Regler | power |
| H2.7 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| H2.6 | 3V3 | 3.3 V rail (regulator output; silk 3.3) | 3,3-V-Schiene (Reglerausgang; Aufdruck 3.3) | power |
| H2.5 | GPIO4 | ADC1_CH4; FSPIHD; JTAG MTMS; SPI SCK in the Arduino core (silk 4) | ADC1_CH4; FSPIHD; JTAG MTMS; SPI SCK im Arduino-Core (Aufdruck 4) | io |
| H2.4 | GPIO3 | ADC1_CH3 (silk 3) | ADC1_CH3 (Aufdruck 3) | io |
| H2.3 | GPIO2 | ADC1_CH2; FSPIQ; strapping pin, 10 kΩ pull-up (silk 2) | ADC1_CH2; FSPIQ; Strapping-Pin, 10-kΩ-Pull-up (Aufdruck 2) | io |
| H2.2 | GPIO1 | ADC1_CH1; XTAL_32K_N (silk 1) | ADC1_CH1; XTAL_32K_N (Aufdruck 1) | io |
| H2.1 | GPIO0 | ADC1_CH0; XTAL_32K_P (silk 0) | ADC1_CH0; XTAL_32K_P (Aufdruck 0) | io |

Not on the headers (schematic): GPIO18/GPIO19 (USB D-/D+ to the USB-C socket through 22 Ω), CHIP_EN (reset key K2, 10 k pull-up, 100 nF), SPI flash pins (not connected, in-package flash). Board parts: PD1 BAT60J from VBUS to VSYS, PU1 ME6211 3.3 V regulator from VSYS, red LED CD1 on VSYS, blue LED CD2 from 3.3 V through UR8 5.1 k to GPIO8, UR15 10 k GPIO2 to 3.3 V, UR10 10 k GPIO8 to 3.3 V, UR6 10 k GPIO9 to 3.3 V with key K1 to GND.

## View
Component side (USB-C socket, BOOT and RST keys, chip, ceramic antenna), USB-C socket at the top (`connector: top`): left H1.1 to H1.8, right H2.8 to H2.1, top to bottom. Basis:
- NoLogo board photo (looked at): component side, USB-C at the far end; silk 5V, G, 3.3 at the USB end of the right column, 0 at its other end, 21 at the far end of the left column; BOOT key on the left, RST on the right.
- Last Minute Engineers figure (own drawing, looked at): component side, USB-C at the top; left GPIO5, 6, 7, 8, 9, 10, 20, 21; right 5V, GND, 3V3, GPIO4, 3, 2, 1, 0.
- NoLogo pin figure (looked at): the underside (gear logo, "ESP32-C3 Super Mini" print, no parts), USB at the top; left 5V, G, 3.3, 4, 3, 2, 1, 0; right 5, 6, 7, 8, 9, 10, 20, 21. This is the mirror image of the component side, as it must be. The catalog draws the component side only.

## Sources
1. NoLogo (WMNologo), "ESP32C3 SuperMini" product page, https://www.nologo.tech/en/product/esp32/esp32c3SuperMini/esp32C3SuperMini.html — text: blue LED on GPIO8, external supply 3.3 to 6 V on 5V, USB and external supply not at the same time; pin figure https://www.nologo.tech/assets/img/esp32/esp32c3supermini/esp32c3foot1.png (looked at); schematic https://www.nologo.tech/assets/img/esp32/esp32c3supermini/esp32c3schematicdiagram.png (looked at, zoomed: H1, H2, USB-C, PD1, PU1, LEDs, keys, pull-ups); board photo https://www.nologo.tech/assets/img/esp32/esp32c3supermini/esp32c3.png (looked at). Accessed 2026-11-29
2. Espressif, ESP32-C3 Series Datasheet Version 2.5, https://documentation.espressif.com/esp32-c3_datasheet_en.pdf — table 2-1 pin overview, table 2-4 IO MUX functions, table 2-6 analog functions, section 2.3.3 restrictions, section 3 boot configurations (tables 3-1, 3-3), table 5-4 DC characteristics; read as text. Accessed 2026-11-29
3. Espressif, arduino-esp32, variants/nologo_esp32c3_super_mini/pins_arduino.h, https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/nologo_esp32c3_super_mini/pins_arduino.h — LED_BUILTIN 8, TX 21, RX 20, SDA 8, SCL 9, SS 7, MOSI 6, MISO 5, SCK 4, A0 to A5 = GPIO0 to GPIO5. Accessed 2026-11-29
4. Last Minute Engineers, "ESP32-C3 Super Mini Pinout Reference", last updated Apr 13, 2026, https://lastminuteengineers.com/esp32-c3-super-mini-pinout-reference/, figure https://lastminuteengineers.com/wp-content/uploads/iot/ESP32-C3-Super-Mini-Pinout.png (looked at) — component-side layout, LED on GPIO8 active low, BOOT on GPIO9, 5V input 4.3 to 6.0 V, warning not to feed 5V with USB plugged in. Accessed 2026-11-29
5. Zephyr Project, board esp32c3_supermini, doc/index.rst, https://raw.githubusercontent.com/zephyrproject-rtos/zephyr/main/boards/others/esp32c3_supermini/doc/index.rst — names nologo.tech as the vendor page; no pin table. Accessed 2026-11-29
Read but not counted as independent: Random Nerd Tutorials, "Getting Started with the ESP32-C3 Super Mini" — its pinout figure is NoLogo's underside graphic.

## Cross-check
NoLogo schematic H1 1 to 8 = GPIO5, GPIO6, GPIO7, GPIO8, GPIO9, GPIO10, GPIO20, GPIO21; H2 8 to 1 = VBUS, GND, 3.3V, GPIO4, GPIO3, GPIO2, GPIO1, GPIO0. NoLogo pin figure (underside) and Last Minute Engineers figure (component side) show the same two sequences from the USB end, mirrored against each other as the two sides of one board. NoLogo's photo confirms which column is which on the component side (5V, G, 3.3 and 0 on the right, 21 on the left). Match on all 16.
Bus defaults: NoLogo's figure (SCK 4, MISO 5, MOSI 6, SS 7, SDA 8, SCL 9, RX 20, TX 21) equals the Arduino core variant.

Differences found:
- NoLogo's schematic net names call GPIO4 "ADC1/SDA", GPIO5 "ADC2/SCL", GPIO0 "U1TXD" and GPIO1 "U1RXD"; its own pin figure and the Arduino variant put SDA/SCL on GPIO8/GPIO9. These are software defaults, any pin can be assigned; the function text follows the Arduino core.
- Last Minute Engineers names other SPI pins (SCK 6, MOSI 7, MISO 2, CS 10, the chip's FSPI IO MUX pins) than the Arduino variant; both are in the function text (FSPI names from the datasheet, defaults from the core).
- 5V input range: NoLogo 3.3 to 6 V, Last Minute Engineers 4.3 to 6.0 V. The notes give NoLogo's.
- Random Nerd Tutorials' text contradicts its own table on the SPI pins; not used.

## Choices
- Position ids H1 and H2 from NoLogo's schematic; the board prints only the short labels (5V, G, 3.3, numbers).
- Names GPIOn, 5V, GND, 3V3; the silk label in the function text, as on the ESP32-C3-DevKitM-1 item.
- The 5V pin carries a pin note: it is VBUS itself (schematic), the diode is behind it.
- GPIO8 and GPIO9 stay `io` (they are usable) with the strapping role in function and notes.
- Drawn from the component side although the maker's figure shows the underside; the doc says so.

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| H1.1 | GPIO5 | io | NoLogo schematic H1 pin 1 GPIO5/ADC2/SCL; NoLogo pin figure (underside): 5 at the USB end; LME figure (component side): GPIO5 top left; datasheet table 2-6: GPIO5 ADC2_CH0 |
| H1.4 | GPIO8 | io | NoLogo schematic H1 pin 4 GPIO8/PWM, UR10 10K to 3.3V, blue LED CD2 from 3.3V through UR8 5.1K to GPIO8; pins_arduino.h LED_BUILTIN = 8; datasheet section 3: strapping pin |
| H1.5 | GPIO9 | io | NoLogo schematic H1 pin 5 GPIO9/BOOT, UR6 10K to 3.3V, key K1 to GND; datasheet table 3-3: GPIO9 = 0 with GPIO8 = 1 is download boot |
| H1.8 | GPIO21 | io | NoLogo schematic H1 pin 8 GPIO21 (net U0TXD); NoLogo photo: silk 21 at the corner away from USB; pins_arduino.h TX = 21 |
| H2.8 | 5V | power | NoLogo schematic H2 pin 8 VBUS (USB-C VBUS pins, before PD1 BAT60J to VSYS); NoLogo photo and LME figure: 5V at the USB end of the right column |
| H2.6 | 3V3 | power | NoLogo schematic H2 pin 6 3.3V (output of PU1 ME6211); silk 3.3 third from the USB end |
| H2.1 | GPIO0 | io | NoLogo schematic H2 pin 1 GPIO0; NoLogo photo: silk 0 at the corner away from USB, right column; datasheet table 2-6: GPIO0 ADC1_CH0, XTAL_32K_P |

UNVERIFIED: nothing on the 16 pins. Not stated: the regulator's current rating. Boards of other makers under the same name were not compared part by part.
