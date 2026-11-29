# xiao_rp2040 — Seeed Studio XIAO RP2040 / Seeed Studio XIAO RP2040

Kind: authoritative maker document (Seeed Studio wiki with pin figures, pinout sheet, schematic, KiCad symbol) plus Raspberry Pi's RP2040 datasheet for the electrical limits
Pins: 14; types: power 2; ground 1; signal 0; data 0; io 11; nc 0
Status: complete for the 14 edge pins; underside pads are described in the notes, not drawn. The XIAO RP2040 Plus is not covered.

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| 1 | D0 | GP26; A0 (ADC0); 3.3 V max | GP26; A0 (ADC0); max. 3,3 V | io |
| 2 | D1 | GP27; A1 (ADC1); 3.3 V max | GP27; A1 (ADC1); max. 3,3 V | io |
| 3 | D2 | GP28; A2 (ADC2); 3.3 V max | GP28; A2 (ADC2); max. 3,3 V | io |
| 4 | D3 | GP29; A3 (ADC3); 3.3 V max | GP29; A3 (ADC3); max. 3,3 V | io |
| 5 | D4 | GP6; I2C SDA (chip function I2C1 SDA) | GP6; I2C SDA (Chipfunktion I2C1 SDA) | io |
| 6 | D5 | GP7; I2C SCL (chip function I2C1 SCL) | GP7; I2C SCL (Chipfunktion I2C1 SCL) | io |
| 7 | D6 | GP0; UART TX (UART0 TX) | GP0; UART TX (UART0 TX) | io |
| 8 | D7 | GP1; UART RX (UART0 RX); SPI0 CSn | GP1; UART RX (UART0 RX); SPI0 CSn | io |
| 9 | D8 | GP2; SPI SCK (SPI0 SCK) | GP2; SPI SCK (SPI0 SCK) | io |
| 10 | D9 | GP4; SPI MISO (SPI0 RX) | GP4; SPI MISO (SPI0 RX) | io |
| 11 | D10 | GP3; SPI MOSI (SPI0 TX) | GP3; SPI MOSI (SPI0 TX) | io |
| 12 | 3V3 | 3.3 V output of the on-board regulator | 3,3-V-Ausgang des Reglers auf der Platine | power |
| 13 | GND | Ground | Masse | ground |
| 14 | 5V | USB VBUS, direct; 5 V supply input when USB is not used | USB-VBUS, direkt; 5-V-Versorgungseingang, wenn USB nicht genutzt wird | power |

## View
Board from the component side (shield can, RGB LED between the buttons R and B at the end opposite the USB socket), portrait, USB-C socket at the top (`connector: top`). Basis:
- Seeed's front pinout figure `XIAO_RP2040_front_pinout.png` (looked at): USB-C up; left column from the top D0 (A0, GPIO26), D1 (A1, GPIO27), D2 (A2, GPIO28), D3 (A3, GPIO29), D4 (GPIO6, I2C0_SDA), D5 (GPIO7, I2C0_SCL), D6 (GPIO0, UART0_TX); right column from the top VBUS, GND, 3.3V-OUT, D10 (GPIO3, SPI0_MOSI), D9 (GPIO4, SPI0_MISO), D8 (GPIO2, SPI0_SCK), D7 (GPIO1, UART0_RX). Callouts: RESET = RUN, BOOT = QSPI_CSN, RGB LED = GPIO12, RGB-G = GPIO16, RGB-B = GPIO25.
- Seeed's back pinout figure `XIAO_RP2040_back_pinout.png` (looked at): the mirror image; silk 0 … 6 on one side, VCC, GND, 3V3, 10, 9, 8, 7 on the other; pads SWCLK, SWDIO, GND, RST near the USB end and two pads with the silk GND and VIN at the other end.

Lists (USB at the top):
- left (top to bottom): 1, 2, 3, 4, 5, 6, 7
- right (top to bottom): 14, 13, 12, 11, 10, 9, 8

## Sources
1. Seeed Studio, "Getting Started with Seeed Studio XIAO RP2040" (wiki), https://wiki.seeedstudio.com/XIAO-RP2040/ — pin map (D0 to D10 with GPIO numbers; USER_LED_R GPIO17, USER_LED_G GPIO16, blue GPIO25), "For general I/O pins: Working voltage of MCU is 3.3V. Voltage input connected to general I/O pins may cause chip damage if it's higher than 3.3V.", "For power supply pins: The built-in DC-DC converter circuit able to change 5V voltage into 3.3V allows to power the device with a 5V supply via VIN-PIN and 5V-PIN.", LED polarity ("the pin has to be pulled low to enable"). Accessed 2026-11-29
2. Seeed Studio, pinout figures, https://files.seeedstudio.com/wiki/XIAO-RP2040/img/XIAO_RP2040_front_pinout.png and …/XIAO_RP2040_back_pinout.png — looked at. Accessed 2026-11-29
3. Seeed Studio, pinout sheet, https://files.seeedstudio.com/wiki/XIAO-RP2040/res/XIAO-RP2040-pinout_sheet.xlsx — one row per GPIO with the RP2040 functions F1 to F9 and the XIAO name: 0 = D6 (UART0 TX), 1 = D7 (UART0 RX, CSn), 2 = D8 (SCK), 3 = D10 (MOSI), 4 = D9 (MISO), 6 = D4 (I2C1 SDA), 7 = D5 (I2C1 SCL), 11 NEOPIXEL_POWER, 12 PIN_NEOPIXEL, 16 PIN_LED_G, 17 PIN_LED_R, 25 PIN_LED_B, 26 to 29 = A0/D0 to A3/D3. Cell text read. Accessed 2026-11-29
4. Seeed Studio, schematic "Seeed Studio XIAO RP2040 v1.3", https://files.seeedstudio.com/wiki/XIAO-RP2040/res/Seeed-Studio-XIAO-RP2040-v1.3.pdf — J2: 1 A0, 2 A1, 3 A2, 4 A3, 5 SDA, 6 SCL, 7 TX; J4: 1 RX, 2 SCK, 3 MISO, 4 MOSI, 5 3V3, 6 (no net label, the ground pad of the figure), 7 VBUS; USB VBUS → D2 (Schottky) → VIN pad → U4 RS3236-3.3 → 3V3; NEO_PWR on GPIO11, NEOPIX on GPIO12, IO16_RGB-G, IO17_RGB-R, IO25_RGB-B. Page rendered and text layer read. Accessed 2026-11-29
5. Seeed Studio, OPL KiCad library, file `Seeed_Studio_XIAO_Series.kicad_sym`, symbol `XIAO-RP2040-SMD`, https://github.com/Seeed-Studio/OPL_Kicad_Library — pin numbers 1 D0 … 7 D6, 8 D7 … 11 D10, 12 3V3_OUT, 13 GND, 14 VBUS, underside 15 SWDIO, 16 SWCLK, 17 EN, 18 GND, 19 VIN, 20 GND. File read. Accessed 2026-11-29
6. Raspberry Pi Ltd, RP2040 Datasheet, release 13, https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf — table 643 (voltage at IO at most IOVDD + 0.5 V), section 4.9 (ADC inputs must not exceed IOVDD). Text extracted and read. Accessed 2026-11-29

## Cross-check
Figure (2), wiki pin map (1), pinout sheet (3) and schematic (4) agree on the GPIO of every D pin. The schematic's J2.1 to J2.7 are the symbol's pins 1 to 7 and J4.1 to J4.7 its pins 8 to 14. Match on all 14.

Differences found:
- I2C: the figure writes I2C0_SDA and I2C0_SCL at GPIO6 and GPIO7; the RP2040 function table in Seeed's own sheet has I2C1 SDA and I2C1 SCL there. The item writes "I2C SDA (chip function I2C1 SDA)" and names the difference in the notes.
- Underside power pads: the back figure's callouts read VBUS next to the silk GND and GND next to the silk VIN (they look crossed), while the schematic has a VIN node behind the diode. The notes tell the reader to follow the silk; nothing is drawn.
- The top right pin is VBUS in the figure, schematic and symbol and "5V" in the wiki text. Name `5V`.

## Choices
- Numbers 1 to 14 from Seeed's KiCad symbol, with the schematic's J2/J4 numbers named in the doc.
- Names are the D labels; the GP number comes first in `function`.
- The 5V pin note says VBUS direct, from the schematic (J4.7 on net VBUS, the diode sits between VBUS and the regulator input).
- Underside pads are not drawn.

## Spot-check
| pin | catalog | source |
|---|---|---|
| 1 | D0 = GP26 | figure top left; sheet row 26 "A0 / D0"; schematic J2.1 A0 |
| 5 | D4 = GP6 SDA | figure; sheet row 6; schematic J2.5 SDA |
| 7 | D6 = GP0 TX | figure bottom left; schematic J2.7 TX |
| 8 | D7 = GP1 RX | figure bottom right; schematic J4.1 RX |
| 10 | D9 = GP4 MISO | figure; sheet row 4; schematic J4.3 MISO |
| 12 | 3V3 | figure; schematic J4.5 3V3 |
| 14 | 5V = VBUS | figure top right; schematic J4.7 VBUS |

UNVERIFIED: nothing among the 14 pins. Weak: the direction and place of the diode D2 was read from a small render of the schematic (VBUS → D2 → VIN node → regulator); the layout of the underside pads is not drawn because Seeed's back figure and the silk disagree.
