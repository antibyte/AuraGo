# feather_huzzah32 — Adafruit HUZZAH32 ESP32 Feather / Adafruit HUZZAH32 ESP32 Feather

Kind: authoritative maker document (Adafruit learn guide, Adafruit pinout diagram, Adafruit schematic) plus Espressif's ESP32 datasheet for the chip's pin behaviour
Pins: 28; types: power 3; ground 1; signal 2; data 0; io 21; nc 1
Status: complete for the two headers (16 and 12 pins) of the HUZZAH32, Adafruit product 3405

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| JP1.16 | RST | Reset (EN of the ESP32 module); reset button | Reset (EN des ESP32-Moduls); Reset-Taster | signal |
| JP1.15 | 3V | 3.3 V regulator output, 500 mA peak; the ESP32 takes about half | 3,3-V-Reglerausgang, 500 mA Spitze; der ESP32 braucht etwa die Hälfte | power |
| JP1.14 | NC | Not connected | Nicht belegt | nc |
| JP1.13 | GND | Ground | Masse | ground |
| JP1.12 | A0 | GPIO26; analog in A0 (ADC2); DAC2 | GPIO26; Analogeingang A0 (ADC2); DAC2 | io |
| JP1.11 | A1 | GPIO25; analog in A1 (ADC2); DAC1 | GPIO25; Analogeingang A1 (ADC2); DAC1 | io |
| JP1.10 | A2 | GPIO34; analog in A2 (ADC1); input only | GPIO34; Analogeingang A2 (ADC1); nur Eingang | io |
| JP1.9 | A3 | GPIO39; analog in A3 (ADC1); input only | GPIO39; Analogeingang A3 (ADC1); nur Eingang | io |
| JP1.8 | A4 | GPIO36; analog in A4 (ADC1); input only | GPIO36; Analogeingang A4 (ADC1); nur Eingang | io |
| JP1.7 | A5 | GPIO4; analog in A5 (ADC2) | GPIO4; Analogeingang A5 (ADC2) | io |
| JP1.6 | SCK | GPIO5; SPI SCK; strapping pin | GPIO5; SPI SCK; Strapping-Pin | io |
| JP1.5 | MOSI | GPIO18; SPI MOSI (silk MO) | GPIO18; SPI MOSI (Aufdruck MO) | io |
| JP1.4 | MISO | GPIO19; SPI MISO (silk MI) | GPIO19; SPI MISO (Aufdruck MI) | io |
| JP1.3 | RX | GPIO16; second UART RX; not the USB-serial port | GPIO16; zweiter UART RX; nicht der USB-Seriell-Port | io |
| JP1.2 | TX | GPIO17; second UART TX; not the USB-serial port | GPIO17; zweiter UART TX; nicht der USB-Seriell-Port | io |
| JP1.1 | 21 | GPIO21 | GPIO21 | io |
| JP3.1 | BAT | LiPoly battery plus, to and from the JST socket | LiPoly-Akku-Plus, von und zur JST-Buchse | power |
| JP3.2 | EN | Enable of the 3.3 V regulator, pulled up; ground it to switch 3.3 V off | Freigabe des 3,3-V-Reglers, hochgezogen; an Masse schaltet 3,3 V ab | signal |
| JP3.3 | USB | USB VBUS: 5 V to and from the Micro-USB socket when connected | USB-VBUS: 5 V von und zur Micro-USB-Buchse, wenn angeschlossen | power |
| JP3.4 | 13 | GPIO13; analog in A12 (ADC2); red LED | GPIO13; Analogeingang A12 (ADC2); rote LED | io |
| JP3.5 | 12 | GPIO12; analog in A11 (ADC2); strapping pin with pull-down | GPIO12; Analogeingang A11 (ADC2); Strapping-Pin mit Pull-down | io |
| JP3.6 | 27 | GPIO27; analog in A10 (ADC2) | GPIO27; Analogeingang A10 (ADC2) | io |
| JP3.7 | 33 | GPIO33; analog in A9 (ADC1); 32 kHz crystal pin | GPIO33; Analogeingang A9 (ADC1); 32-kHz-Quarz-Pin | io |
| JP3.8 | 15 | GPIO15; analog in A8 (ADC2); strapping pin | GPIO15; Analogeingang A8 (ADC2); Strapping-Pin | io |
| JP3.9 | 32 | GPIO32; analog in A7 (ADC1); 32 kHz crystal pin | GPIO32; Analogeingang A7 (ADC1); 32-kHz-Quarz-Pin | io |
| JP3.10 | 14 | GPIO14; analog in A6 (ADC2) | GPIO14; Analogeingang A6 (ADC2) | io |
| JP3.11 | SCL | GPIO22; I2C SCL; no pull-up on the board | GPIO22; I2C SCL; kein Pull-up auf der Platine | io |
| JP3.12 | SDA | GPIO23; I2C SDA; no pull-up on the board | GPIO23; I2C SDA; kein Pull-up auf der Platine | io |

## View
Board from the component side (WROOM-32 module, CP2104, reset button, JST battery socket), portrait, Micro-USB socket at the top and the antenna at the bottom (`connector: top`). Basis:
- Adafruit's pinout diagram "Adafruit HUZZAH32 ESP32 Feather Pinout" (PDF page rendered and read; the labels are also in the text layer): USB and JST socket up. Left header from the top RESET, 3.3V, N/C, GND, A0 (26), A1 (25), A2 (34), A3 (39), A4 (36), A5 (4), SCK (5), MOSI (18), MISO (19), D16 (16), D17 (17), D21 (21); right header from the top VBAT, EN, VBUS, D13, D12, D27, D33, D15, D32, D14, SCL (22), SDA (23). VBAT is level with A0 and SDA with D21, so the right header starts four positions below the left one. Silk as drawn: RST, 3V, NC, GND, A0 … A5, SCK, MO, MI, RX, TX, 21 and BAT, EN, USB, 13, 12, 27, 33, 15, 32, 14, SCL, SDA.

Lists (USB at the top):
- left (top to bottom): JP1.16 … JP1.1
- right (top to bottom): four empty positions, then JP3.1 … JP3.12

## Header numbers
Schematic "ESP32 rev C" (5/10/2017): JP1: 16 RESET, 15 3.3V, 14 not connected, 13 GND, 12 A0_DAC2, 11 A1_DAC1, 10 A2_I34, 9 A3_I39, 8 A4_IO36, 7 A5_IO4, 6 SCK, 5 MOSI, 4 MISO, 3 IO16, 2 IO17, 1 IO21. JP3: 1 VBAT, 2 EN, 3 VBUS, 4 IO13_A12, 5 IO12_A11, 6 IO27_A10, 7 IO33_A9, 8 IO15_A8, 9 IO32_A7, 10 IO14_A6, 11 SCL, 12 SDA.

## Sources
1. Adafruit, learn guide "Adafruit HUZZAH32 - ESP32 Feather", pages "Pinouts" and "Power Management", https://learn.adafruit.com/adafruit-huzzah32-esp32-feather/pinouts — "All logic is 3.3V", "The ESP32 runs on 3.3V power and logic, and unless otherwise specified, GPIO pins are not 5V safe!", the power pin list (BAT, USB, EN, 3V with "500mA peak but half of that is drawn by the ESP32"), "RX and TX are the additional Serial1 pins, and are not connected to the USB/Serial converter", "the I2C pins do not have pullup resistors already", the GPIO list A0 … A5, 21, 13 (red LED), 12 (pull-down, output only recommended), 27, 33, 15, 32, 14, A13 = GPIO35 on the battery divider, the JST polarity warning, the EN pin. Page text read. Accessed 2026-11-29
2. Adafruit, pinout diagram, https://github.com/adafruit/Adafruit-HUZZAH32-ESP32-Feather-PCB (file "Adafruit HUZZAH32 ESP32 Feather Pinout.pdf", linked from the guide) — positions, GPIO numbers and functions of all 28 pins. Rendered and read. Accessed 2026-11-29
3. Adafruit, schematic "ESP32 rev C", https://cdn-learn.adafruit.com/assets/assets/000/041/630/original/feather_schem.png — JP1 and JP3 with pin numbers, the notes "NC: IO0, IO2", "VBAT SENSE: IO35", "LED: IO13", VBUS through D4 MBR120 to the AP2112-3.3 regulator with Q3 from VBAT, EN with 100 kΩ pull-up, the CP2104 on RXD0/TXD0, the battery divider 100 k/100 k to A13_I35. Looked at. Accessed 2026-11-29
4. Espressif, ESP32 Series Datasheet v5.3, https://documentation.espressif.com/esp32_datasheet_en.pdf — section 3 (strapping pins GPIO0, GPIO2, MTDI, MTDO, GPIO5; table 3-1), "GPIO pins 34-39 are input-only. These pins do not feature an output driver or internal pull-up/pull-down circuitry", DC characteristics (VIH maximum VDD + 0.3 V). Text extracted and read. Accessed 2026-11-29

## Cross-check
Diagram (2), schematic (3) and guide text (1) give the same GPIO for every pin: the diagram's left header from the top equals JP1.16 down to JP1.1, its right header JP3.1 down to JP3.12. Match on all 28.

Differences found:
- Names: the diagram uses VBAT, VBUS, D16, D17, D21, D13 …; the silk and the guide use BAT, USB, RX, TX, 21, 13 …. The item uses the silk.
- The guide states "the maximum current output from each output pin is 1.1 mA"; this figure is not used in the item.

## Choices
- Header ids JP1 and JP3 from the schematic; the right header is offset by four positions, as in the diagram.
- Names follow the silk (MO and MI written out as MOSI and MISO); the GPIO number comes first in `function`.
- Strapping remarks come from the ESP32 datasheet: GPIO12 (MTDI) carries a pin note, GPIO15 (MTDO) and GPIO5 are marked in `function`.
- RST and EN are `signal`, NC is `nc`; A2 to A4 stay `io` with "input only" in `function`.
- The guide's remark about pins and Wi-Fi is passed on as a pointer only, because the FAQ page itself was not read.

## Spot-check
| pin | catalog | source |
|---|---|---|
| JP1.16 | RST, top left | schematic JP1.16 RESET; diagram RESET |
| JP1.14 | NC | schematic JP1.14 open; diagram N/C |
| JP1.12 | A0 = GPIO26, DAC2 | schematic A0_DAC2; diagram; guide |
| JP1.10 | A2 = GPIO34, input only | schematic A2_I34; diagram "Input Only"; datasheet |
| JP1.6 | SCK = GPIO5 | schematic; diagram |
| JP1.1 | 21, bottom left | schematic IO21; diagram |
| JP3.1 | BAT | schematic VBAT; diagram VBAT |
| JP3.3 | USB | schematic VBUS; diagram VBUS |
| JP3.5 | 12, strapping | schematic IO12_A11; guide; datasheet MTDI |
| JP3.12 | SDA = GPIO23, bottom right | schematic; diagram |

UNVERIFIED: nothing among the 28 pins. Not read: Adafruit's ESP32 FAQ on pin limits with Wi-Fi; the regulator's datasheet (the 500 mA peak is Adafruit's statement).
