# rp2040_zero — Waveshare RP2040-Zero / Waveshare RP2040-Zero

Kind: authoritative maker document (Waveshare wiki with pin figure, Waveshare schematic) plus Raspberry Pi's RP2040 datasheet for the electrical limits
Pins: 23; types: power 2; ground 1; signal 0; data 0; io 20; nc 0
Status: complete for the 23 castellated edge pads; the ten pads on the underside are described in the notes, not drawn

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| 1 | GP0 | SPI0 RX; I2C0 SDA; UART0 TX (silk 0) | SPI0 RX; I2C0 SDA; UART0 TX (Aufdruck 0) | io |
| 2 | GP1 | SPI0 CSn; I2C0 SCL; UART0 RX (silk 1) | SPI0 CSn; I2C0 SCL; UART0 RX (Aufdruck 1) | io |
| 3 | GP2 | SPI0 SCK; I2C1 SDA (silk 2) | SPI0 SCK; I2C1 SDA (Aufdruck 2) | io |
| 4 | GP3 | SPI0 TX; I2C1 SCL (silk 3) | SPI0 TX; I2C1 SCL (Aufdruck 3) | io |
| 5 | GP4 | SPI0 RX; I2C0 SDA; UART1 TX (silk 4) | SPI0 RX; I2C0 SDA; UART1 TX (Aufdruck 4) | io |
| 6 | GP5 | SPI0 CSn; I2C0 SCL; UART1 RX (silk 5) | SPI0 CSn; I2C0 SCL; UART1 RX (Aufdruck 5) | io |
| 7 | GP6 | SPI0 SCK; I2C1 SDA (silk 6) | SPI0 SCK; I2C1 SDA (Aufdruck 6) | io |
| 8 | GP7 | SPI0 TX; I2C1 SCL (silk 7) | SPI0 TX; I2C1 SCL (Aufdruck 7) | io |
| 9 | GP8 | SPI1 RX; I2C0 SDA; UART1 TX (silk 8) | SPI1 RX; I2C0 SDA; UART1 TX (Aufdruck 8) | io |
| 10 | GP9 | SPI1 CSn; I2C0 SCL; UART1 RX (silk 9) | SPI1 CSn; I2C0 SCL; UART1 RX (Aufdruck 9) | io |
| 11 | GP10 | SPI1 SCK; I2C1 SDA (silk 10) | SPI1 SCK; I2C1 SDA (Aufdruck 10) | io |
| 12 | GP11 | SPI1 TX; I2C1 SCL (silk 11) | SPI1 TX; I2C1 SCL (Aufdruck 11) | io |
| 13 | GP12 | SPI1 RX; I2C0 SDA; UART0 TX (silk 12) | SPI1 RX; I2C0 SDA; UART0 TX (Aufdruck 12) | io |
| 14 | GP13 | SPI1 CSn; I2C0 SCL; UART0 RX (silk 13) | SPI1 CSn; I2C0 SCL; UART0 RX (Aufdruck 13) | io |
| 15 | GP14 | SPI1 SCK; I2C1 SDA (silk 14) | SPI1 SCK; I2C1 SDA (Aufdruck 14) | io |
| 16 | GP15 | SPI1 TX; I2C1 SCL (silk 15) | SPI1 TX; I2C1 SCL (Aufdruck 15) | io |
| 17 | GP26 | ADC0; I2C1 SDA; 3.3 V max (silk 26) | ADC0; I2C1 SDA; max. 3,3 V (Aufdruck 26) | io |
| 18 | GP27 | ADC1; I2C1 SCL; 3.3 V max (silk 27) | ADC1; I2C1 SCL; max. 3,3 V (Aufdruck 27) | io |
| 19 | GP28 | ADC2; 3.3 V max (silk 28) | ADC2; max. 3,3 V (Aufdruck 28) | io |
| 20 | GP29 | ADC3; 3.3 V max (silk 29) | ADC3; max. 3,3 V (Aufdruck 29) | io |
| 21 | 3V3 | 3.3 V output of the on-board regulator (RT9013-33) | 3,3-V-Ausgang des Reglers auf der Platine (RT9013-33) | power |
| 22 | GND | Ground | Masse | ground |
| 23 | 5V | USB VBUS, direct (net VSYS); 5 V supply input when USB is not used | USB-VBUS, direkt (Netz VSYS); 5-V-Versorgungseingang, wenn USB nicht genutzt wird | power |

Underside pads (not in the catalog as pins, named in the item notes): one row of ten, from the USB end GND, GP25, GP24, GP23, GP22, GP21, GP20, GP19, GP18, GP17. In the schematic they are P2 (1 GPIO17, 2 GPIO18, 3 GPIO19, 4 GPIO20, 5 GPIO21) and P3 (1 GPIO22, 2 GPIO23, 3 GPIO24, 4 GPIO25, 5 GND).

## View
Board from the component side (USB-C socket, BOOT and RESET buttons, RGB LED, flash; the RP2040 itself is on the underside), portrait, USB-C socket at the top (`connector: top`). Basis:
- Waveshare's pinout figure (looked at, the board enlarged): top view with the USB-C socket up and the silk at each pad. Left edge from the top 5V, GND, 3V3, 29, 28, 27, 26, 15, 14; right edge from the top 0, 1, 2, 3, 4, 5, 6, 7, 8; bottom edge from the left 13, 12, 11, 10, 9. Callouts: 5V, GND, 3V3, GP29/ADC3, GP28/ADC2, GP27/ADC1/I2C1 SCL, GP26/ADC0/I2C1 SDA, GP15, GP14 on the left; GP0 to GP13 on the right with their SPI, I2C and UART functions.
- The same figure shows the underside (USB-C up) with the ten pads and their callouts GND, GP25 … GP17 from the USB end, and the box "WS2812 RGB LED used pin: GP16 DIN".

Lists (USB at the top):
- left (top to bottom): 23, 22, 21, 20, 19, 18, 17, 16, 15
- right (top to bottom): 1, 2, 3, 4, 5, 6, 7, 8, 9
- bottom (left to right): 14, 13, 12, 11, 10

## Sources
1. Waveshare, "RP2040-Zero" wiki, https://www.waveshare.com/wiki/RP2040-Zero — features ("29 GPIO pins of RP2040 (20 can be led out through pin headers, the rest can be led out only by soldering)", "Castellated module allows soldering directly to carrier boards", Type-C), FAQ ("The VSYS pin of the RP2040 is connected to the VUSB pin directly in RP2040-zero (named Pin23)", "If you do not use USB for power supply, you can use the 5V pin for power supply", "This board doesn't pin out the SWD pins", the BOOT/RESET flashing sequence). Accessed 2026-11-29
2. Waveshare, pinout figure, https://www.waveshare.com/w/upload/1/1f/900px-RP2040-Zero-details-7.jpg — top and underside view with silk and callouts; looked at and enlarged. Accessed 2026-11-29
3. Waveshare, schematic "RP2040_Zero", https://files.waveshare.com/upload/4/4c/RP2040_Zero.pdf (one page) — block "Pin Out": P1 Header 23 (1 GPIO0 … 16 GPIO15, 17 GPIO26, 18 GPIO27, 19 GPIO28, 20 GPIO29, 21 3V3, 22 GND, 23 VSYS), P2 and P3 Header 5; block "Type-C": VBUS on net VSYS; block "Power": U1 RT9013-33 from VSYS to 3V3; block "RGB": WS2812B DIN on GPIO16; block "Key": Key1 to QSPI_SS_N through R2 1 k, Key2 to RUN. Page rendered and read, text layer read. Accessed 2026-11-29
4. Raspberry Pi Ltd, RP2040 Datasheet, release 13 (build date 19/11/2026), https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf — section 5.5.2.1 pin types (fault tolerant: little current flows into the pin while it is below 3.63 V and IOVDD is 0 V), table 643 absolute maximum ratings (voltage at IO: IOVDD + 0.5 V), section 4.9 (ADC inputs must not exceed IOVDD). Text extracted and read. Accessed 2026-11-29

## Cross-check
Schematic P1 against the figure: P1.1 to P1.9 = GPIO0 to GPIO8 are the nine pads of the right edge from the top (silk 0 to 8); P1.10 to P1.14 = GPIO9 to GPIO13 are the bottom edge from right to left (silk 9 to 13); P1.15 and P1.16 = GPIO14, GPIO15 and P1.17 to P1.20 = GPIO26 to GPIO29 run up the left edge (silk 14, 15, 26, 27, 28, 29); P1.21 3V3, P1.22 GND, P1.23 VSYS are the silk 3V3, GND, 5V at the top left. The count is 23 in both, and the wiki FAQ calls the 5V pad "Pin23". Match on all 23.
P2 and P3 (ten nets: GPIO17 to GPIO25 and GND) match the ten underside callouts of the figure.

Differences found:
- The schematic calls the 5 V net VSYS, the silk says 5V, the FAQ VUSB: one net, the Type-C VBUS, with nothing in between.
- GP28 and GP29 carry I2C0 and UART0 functions in the RP2040's function table; Waveshare's figure shows only ADC2 and ADC3 for them. The item follows the figure.

## Choices
- Numbers are the P1 pin numbers of Waveshare's schematic (1 to 23), not invented side prefixes; the doc says how they run. Short numbers also keep the pads of the bottom edge narrow enough for the drawing.
- Names are GP0 … GP29 as in Waveshare's callouts; the silk number is in `function`.
- The underside pads are not drawn: the board shape has no layer for the other side, and placing them as an inner block would suggest they are reachable from above. They are listed in the notes in the order of the figure.
- 5V and 3V3 are `power`, all GPIOs `io`. No `signal` pin: RUN and the boot signal are on buttons only.
- No current figure for 3V3: the RT9013 datasheet was not read.

## Spot-check
| pin | catalog | source |
|---|---|---|
| 1 | GP0, top right | schematic P1.1 GPIO0; figure silk 0 top right, callout GP0 |
| 10 | GP9, bottom edge right | schematic P1.10 GPIO9; figure silk 9, rightmost bottom pad |
| 14 | GP13, bottom edge left | schematic P1.14 GPIO13; figure silk 13, leftmost bottom pad |
| 15 | GP14, left edge bottom | schematic P1.15 GPIO14; figure silk 14 |
| 17 | GP26 | schematic P1.17 GPIO26; figure silk 26, callout GP26 ADC0 I2C1 SDA |
| 21 | 3V3 | schematic P1.21 3V3; figure silk 3V3 |
| 23 | 5V | schematic P1.23 VSYS; figure silk 5V; FAQ "Pin23" |

UNVERIFIED: nothing among the 23 pins. Not read: the RT9013 datasheet (no current limit is stated). The exact position of the underside pads relative to the edge pads was seen only in the figure and is not drawn.
