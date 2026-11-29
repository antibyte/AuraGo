# feather_rp2040 — Adafruit Feather RP2040 / Adafruit Feather RP2040

Kind: authoritative maker document (Adafruit learn guide, Adafruit pinout diagram, Adafruit schematic) plus Raspberry Pi's RP2040 datasheet for the electrical limits
Pins: 28; types: power 4; ground 1; signal 2; data 0; io 21; nc 0
Status: complete for the two headers (16 and 12 pins) of the Feather RP2040, Adafruit product 4884

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| JP1.16 | RST | Reset (RUN of the RP2040); ground it to reset | Reset (RUN des RP2040); an Masse setzt zurück | signal |
| JP1.15 | 3.3V | 3.3 V regulator output, 500 mA peak | 3,3-V-Reglerausgang, 500 mA Spitze | power |
| JP1.14 | 3.3V | 3.3 V regulator output, 500 mA peak | 3,3-V-Reglerausgang, 500 mA Spitze | power |
| JP1.13 | GND | Ground | Masse | ground |
| JP1.12 | A0 | GP26; ADC0; I2C1 SDA; SPI1 SCK; 3.3 V max | GP26; ADC0; I2C1 SDA; SPI1 SCK; max. 3,3 V | io |
| JP1.11 | A1 | GP27; ADC1; I2C1 SCL; SPI1 TX; 3.3 V max | GP27; ADC1; I2C1 SCL; SPI1 TX; max. 3,3 V | io |
| JP1.10 | A2 | GP28; ADC2; I2C0 SDA; SPI1 RX; UART0 TX; 3.3 V max | GP28; ADC2; I2C0 SDA; SPI1 RX; UART0 TX; max. 3,3 V | io |
| JP1.9 | A3 | GP29; ADC3; I2C0 SCL; SPI1 CSn; UART0 RX; 3.3 V max | GP29; ADC3; I2C0 SCL; SPI1 CSn; UART0 RX; max. 3,3 V | io |
| JP1.8 | D24 | GP24; I2C0 SDA; UART1 TX; SPI1 RX (silk 24) | GP24; I2C0 SDA; UART1 TX; SPI1 RX (Aufdruck 24) | io |
| JP1.7 | D25 | GP25; I2C0 SCL; UART1 RX; SPI1 CSn (silk 25) | GP25; I2C0 SCL; UART1 RX; SPI1 CSn (Aufdruck 25) | io |
| JP1.6 | SCK | GP18; main SPI SCK (SPI0 SCK); I2C1 SDA | GP18; Haupt-SPI SCK (SPI0 SCK); I2C1 SDA | io |
| JP1.5 | MOSI | GP19; main SPI MOSI (SPI0 TX); I2C1 SCL (silk MO) | GP19; Haupt-SPI MOSI (SPI0 TX); I2C1 SCL (Aufdruck MO) | io |
| JP1.4 | MISO | GP20; main SPI MISO (SPI0 RX); I2C0 SDA; UART1 TX (silk MI) | GP20; Haupt-SPI MISO (SPI0 RX); I2C0 SDA; UART1 TX (Aufdruck MI) | io |
| JP1.3 | RX | GP1; main UART RX (UART0 RX); I2C0 SCL; SPI0 CSn | GP1; Haupt-UART RX (UART0 RX); I2C0 SCL; SPI0 CSn | io |
| JP1.2 | TX | GP0; main UART TX (UART0 TX); I2C0 SDA; SPI0 RX | GP0; Haupt-UART TX (UART0 TX); I2C0 SDA; SPI0 RX | io |
| JP1.1 | D4 | GP6; SPI0 SCK; I2C1 SDA | GP6; SPI0 SCK; I2C1 SDA | io |
| JP3.1 | BAT | LiPoly battery plus, to and from the JST socket | LiPoly-Akku-Plus, von und zur JST-Buchse | power |
| JP3.2 | EN | Enable of the 3.3 V regulator, pulled up; ground it to switch 3.3 V off | Freigabe des 3,3-V-Reglers, hochgezogen; an Masse schaltet 3,3 V ab | signal |
| JP3.3 | USB | USB VBUS: 5 V to and from the USB-C socket when connected | USB-VBUS: 5 V von und zur USB-C-Buchse, wenn angeschlossen | power |
| JP3.4 | D13 | GP13; red LED; SPI1 CSn; UART0 RX; I2C0 SCL (silk 13) | GP13; rote LED; SPI1 CSn; UART0 RX; I2C0 SCL (Aufdruck 13) | io |
| JP3.5 | D12 | GP12; SPI1 RX; UART0 TX; I2C0 SDA (silk 12) | GP12; SPI1 RX; UART0 TX; I2C0 SDA (Aufdruck 12) | io |
| JP3.6 | D11 | GP11; SPI1 TX; I2C1 SCL (silk 11) | GP11; SPI1 TX; I2C1 SCL (Aufdruck 11) | io |
| JP3.7 | D10 | GP10; SPI1 SCK; I2C1 SDA (silk 10) | GP10; SPI1 SCK; I2C1 SDA (Aufdruck 10) | io |
| JP3.8 | D9 | GP9; SPI1 CSn; UART1 RX; I2C0 SCL (silk 9) | GP9; SPI1 CSn; UART1 RX; I2C0 SCL (Aufdruck 9) | io |
| JP3.9 | D6 | GP8; SPI1 RX; UART1 TX; I2C0 SDA (silk 6) | GP8; SPI1 RX; UART1 TX; I2C0 SDA (Aufdruck 6) | io |
| JP3.10 | D5 | GP7; SPI0 TX; I2C1 SCL (silk 5) | GP7; SPI0 TX; I2C1 SCL (Aufdruck 5) | io |
| JP3.11 | SCL | GP3; main I2C SCL (I2C1 SCL), also on the STEMMA QT socket; SPI0 TX | GP3; Haupt-I2C SCL (I2C1 SCL), auch an der STEMMA-QT-Buchse; SPI0 TX | io |
| JP3.12 | SDA | GP2; main I2C SDA (I2C1 SDA), also on the STEMMA QT socket; SPI0 SCK | GP2; Haupt-I2C SDA (I2C1 SDA), auch an der STEMMA-QT-Buchse; SPI0 SCK | io |

## View
Board from the component side (RP2040, flash, reset and BOOTSEL buttons, NeoPixel, JST battery socket), portrait, USB-C socket at the top and the STEMMA QT socket at the bottom (`connector: top`). Basis:
- Adafruit's pinout diagram "Feather RP2040" (PDF page rendered and read; the labels are also in the text layer): USB-C and JST socket up. Left header from the top RESET, 3.3V, 3.3V, GND, A0 (GPIO26), A1 (GPIO27), A2 (GPIO28), A3 (GPIO29), D24 (GPIO24), D25 (GPIO25), SCK (GPIO18), MOSI (GPIO19), MISO (GPIO20), RX (GPIO1), TX (GPIO0), D4 (GPIO6); right header from the top VBAT, EN, VBUS, D13 (GPIO13), D12 (GPIO12), D11 (GPIO11), D10 (GPIO10), D9 (GPIO9), D6 (GPIO8), D5 (GPIO7), SCL (GPIO3), SDA (GPIO2). VBAT is level with A0 and SDA with D4, so the right header starts four positions below the left one. Silk as drawn: Rst, 3.3V, 3.3V, GND, A0 … A3, 24, 25, SCK, MO, MI, RX, TX, D4 and Bat, En, USB, 13, 12, 11, 10, 9, 6, 5, SCL, SDA. The diagram also shows the NeoPixel on GPIO16 and the STEMMA QT socket (GND, 3.3V, SDA GPIO2, SCL GPIO3).

Lists (USB at the top):
- left (top to bottom): JP1.16 … JP1.1
- right (top to bottom): four empty positions, then JP3.1 … JP3.12

## Header numbers
Schematic "Feather RP2040 rev D" (24/10/22): JP1: 16 RESET, 15 +3V3, 14 +3V3, 13 GND, 12 A0, 11 A1, 10 A2, 9 A3, 8 D24, 7 D25, 6 SCK, 5 MOSI, 4 MISO, 3 RX, 2 TX, 1 D4. JP3: 1 VBAT, 2 EN, 3 VBUS, 4 D13, 5 D12, 6 D11, 7 D10, 8 D9, 9 D6, 10 D5, 11 SCL, 12 SDA. At the chip: GPIO0 TX, GPIO1 RX, GPIO2 SDA, GPIO3 SCL, GPIO4 USBBOOT, GPIO6 D4, GPIO7 D5, GPIO8 D6, GPIO9 D9, GPIO10 D10, GPIO11 D11, GPIO12 D12, GPIO13 D13, GPIO16 NEOPIX, GPIO18 SCK, GPIO19 MOSI, GPIO20 MISO, GPIO24 D24, GPIO25 D25, GPIO26 to GPIO29 A0 to A3.

## Sources
1. Adafruit, learn guide "Introducing Adafruit Feather RP2040", pages "Overview", "Pinouts" and "Power Management", https://learn.adafruit.com/adafruit-feather-rp2040-pico/pinouts — "3.3V logic and power", "21 x GPIO pins", "Pin #13 red LED", "3.3V regulator with 500mA peak current output", "Built in 200mA lipoly charger", the power pins (BAT, USB, EN, 3.3V), the list of logic pins with their GP numbers, "The RST pin is can be used to reset the board. Tie to ground manually to reset the board.", "On Revision D and later of the Feather RP2040, the BOOTSEL button is connected to GPIO4", the STEMMA QT socket on SCL/SDA ("the RP2040's I2C1 peripheral"), the SWD footprint and the SWCLK/SWDIO pads on the back, "we do not have an ADC connected to a battery monitor", PWM slices. Page text read. Accessed 2026-11-29
2. Adafruit, pinout diagram, https://github.com/adafruit/Adafruit-Feather-RP2040-PCB (file "Adafruit Feather RP2040 pinout.pdf", linked from the guide) — positions, GPIO numbers and the I2C, SPI, UART and PWM function of all pins. Rendered and read. Accessed 2026-11-29
3. Adafruit, schematic "Feather RP2040 rev D", https://cdn-learn.adafruit.com/assets/assets/000/116/896/original/adafruit_products_FeatherRP2040_sch.png — JP1 and JP3 with pin numbers, the GPIO nets, VBUS through D4 MBR0540 to the 3.3 V regulator with Q3 from VBAT, EN with pull-up, RESET to /RUN, the red LED on D13, the WS2812B on NEOPIX, the MCP73831 charger. Looked at. Accessed 2026-11-29
4. Raspberry Pi Ltd, RP2040 Datasheet, release 13, https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf — table 643 (voltage at IO at most IOVDD + 0.5 V), section 4.9 (ADC inputs must not exceed IOVDD). Text extracted and read. Accessed 2026-11-29

## Cross-check
Diagram (2), schematic (3) and the guide's pin list (1) give the same GPIO for every pin: the diagram's left header from the top equals JP1.16 down to JP1.1, its right header JP3.1 down to JP3.12. Match on all 28. The number of GPIO pins (21) equals the guide's "21 x GPIO pins".
The functions in `function` follow the diagram; they equal the RP2040 function table as reproduced in Seeed's XIAO RP2040 pinout sheet (read for the item `xiao_rp2040`).

Differences found:
- The guide's text has slips against the diagram and the chip's function table: "TX/GP00 … I2C0 SCL" and "RX/GP01 … I2C0 SDA" (the diagram and the table say GP0 I2C0 SDA, GP1 I2C0 SCL), "A2/GP28 … I2C1 SDA" (diagram: SDA0), "SCL/GP03 … SPI0 MOSI, I2C1 SCL". The item follows the diagram.
- The diagram writes SPI roles as RX, TX, SCK, CSn with the bus number; the item writes "SPI0 RX" and so on and adds MOSI/MISO only for the three labelled main SPI pins.

## Choices
- Header ids JP1 and JP3 from the schematic; the right header is offset by four positions, as in the diagram.
- Names follow the diagram's names (D4, D5, D6 … as on the Feather), with the bare silk number in `function` where the silk prints only a number; the GP number comes first in `function` because the D names do not equal the GPIO numbers (D4 = GP6, D5 = GP7, D6 = GP8).
- RST and EN are `signal`; all 21 GPIOs `io`.
- PWM slices are not listed per pin.

## Spot-check
| pin | catalog | source |
|---|---|---|
| JP1.16 | RST, top left | schematic JP1.16 RESET; diagram RESET |
| JP1.15 | 3.3V | schematic +3V3; diagram 3.3V |
| JP1.12 | A0 = GP26 | schematic A0, GPIO26/AD0; diagram |
| JP1.6 | SCK = GP18 | schematic; diagram |
| JP1.2 | TX = GP0 | schematic; diagram |
| JP1.1 | D4 = GP6, bottom left | schematic; diagram |
| JP3.1 | BAT | schematic VBAT; diagram VBAT |
| JP3.3 | USB | schematic VBUS; diagram VBUS |
| JP3.9 | D6 = GP8 | schematic; diagram |
| JP3.12 | SDA = GP2, bottom right | schematic; diagram |

UNVERIFIED: nothing among the 28 pins. Not read: the regulator's datasheet (the 500 mA peak is Adafruit's statement). Board revisions before D were not compared; the guide describes the revision D change as the new BOOTSEL button and its link to GPIO4 only.
