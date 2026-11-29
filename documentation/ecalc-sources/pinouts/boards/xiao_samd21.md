# xiao_samd21 — Seeed Studio XIAO SAMD21 (Seeeduino XIAO) / Seeed Studio XIAO SAMD21 (Seeeduino XIAO)

Kind: authoritative maker document (Seeed Studio wiki with pin figures, pinout sheet, schematic, KiCad symbol)
Pins: 14; types: power 2; ground 1; signal 0; data 0; io 11; nc 0
Status: complete for the 14 edge pins; underside pads are described in the notes, not drawn. The XIAO SAMD21 Plus is not covered.

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| 1 | D0 | PA02; A0; DAC output | PA02; A0; DAC-Ausgang | io |
| 2 | D1 | PA04; A1 | PA04; A1 | io |
| 3 | D2 | PA10; A2 | PA10; A2 | io |
| 4 | D3 | PA11; A3 | PA11; A3 | io |
| 5 | D4 | PA08; I2C SDA; A4 | PA08; I2C SDA; A4 | io |
| 6 | D5 | PA09; I2C SCL; A5 | PA09; I2C SCL; A5 | io |
| 7 | D6 | PB08; UART TX; A6 | PB08; UART TX; A6 | io |
| 8 | D7 | PB09; UART RX; A7 | PB09; UART RX; A7 | io |
| 9 | D8 | PA07; SPI SCK; A8 | PA07; SPI SCK; A8 | io |
| 10 | D9 | PA05; SPI MISO; A9 | PA05; SPI MISO; A9 | io |
| 11 | D10 | PA06; SPI MOSI; A10 | PA06; SPI MOSI; A10 | io |
| 12 | 3V3 | 3.3 V output of the on-board regulator | 3,3-V-Ausgang des Reglers auf der Platine | power |
| 13 | GND | Ground | Masse | ground |
| 14 | 5V | 5 V rail, behind a Schottky diode from USB VBUS; 5 V supply input | 5-V-Schiene, hinter einer Schottky-Diode von USB-VBUS; 5-V-Versorgungseingang | power |

## View
Board from the component side (shield can, LEDs and the two RST pads next to the USB socket), portrait, USB-C socket at the top (`connector: top`). Basis:
- Seeed's front pinout figure `XIAO_SAMD21_front_pinout.png` (looked at): USB-C up; left column from the top D0 (A0, 0, PA02, DAC), D1 (A1, PA04), D2 (A2, PA10), D3 (A3, PA11), D4 (A4, PA08, I2C_SDA), D5 (A5, PA09, I2C_SCL), D6 (A6, PB08, UART_TX); right column from the top VBUS, GND, 3.3V-OUT, D10 (A10, PA06, SPI_MOSI), D9 (A9, PA05, SPI_MISO), D8 (A8, PA07, SPI_SCK), D7 (A7, PB09, UART_RX). Callouts: USER_LED = PA17 (13), TX_LED = PA19 (11), RX_LED = PA18 (12), RESET = RESETN at the RST pads.
- Seeed's back pinout figure `XIAO_SAMD21_back_pinout.png` (looked at): the mirror image; pads SWCLK, SWDIO, GND, RST near the USB end and GND, VIN at the other end.

Lists (USB at the top):
- left (top to bottom): 1, 2, 3, 4, 5, 6, 7
- right (top to bottom): 14, 13, 12, 11, 10, 9, 8

## Sources
1. Seeed Studio, "Getting Started with Seeed Studio XIAO SAMD21" (wiki), https://wiki.seeedstudio.com/Seeeduino-XIAO/ — pin map (D0 PA02 … D10 PA06; TX_LED PA19, RX_LED PA18, USER_LED PA17, all active low; SWDIO PA31, SWCLK PA30), "Working voltage of MCU is 3.3V", "Voltage input connected to general I/O pins may cause chip damage if it' higher than 3.3V", "The built-in DC-DC converter circuit able to change 5V voltage into 3.3V allows to power the device with a 5V supply via VIN-PIN and 5V-PIN", "the VIN and GND pads on the back of the XIAO SAMD21 are not designed for directly connecting a battery", "The DAC is only available on the Arduino pin A0", "All pins on Seeed Studio XIAO SAMD21 support interrupts, but two pins cannot be used at the same time: 5 pin and 7 pin", "Use tweezers or short lines to short the RST pins", "The colors of LEDs(Power, L,RX,TX) are green, yellow, blue, and blue". Accessed 2026-11-29
2. Seeed Studio, pinout figures, https://files.seeedstudio.com/wiki/Seeeduino-XIAO/img/XIAO_SAMD21_front_pinout.png and …/XIAO_SAMD21_back_pinout.png — looked at. Accessed 2026-11-29
3. Seeed Studio, pinout sheet, https://files.seeedstudio.com/wiki/Seeeduino-XIAO/res/XIAO-SAMD21-pinout_sheet.xlsx — the SAMD21G multiplexing table with the XIAO names: PA02 = A0/D0 (DAC VOUT), PA04 = A1/D1, PA10 = A2/D2, PA11 = A3/D3, PA08 = A4/D4/SDA, PA09 = A5/D5/SCL, PB08 = A6/D6/TX, PB09 = A7/D7/RX, PA07 = A8/D8/SCK, PA05 = A9/D9/MISO, PA06 = A10/D10 (the sheet writes "MISI"), EXTINT[9] on both PA09 and PB09. Cell text read. Accessed 2026-11-29
4. Seeed Studio, schematic "Seeeduino XIAO v1.0" (2019-11-12), https://files.seeedstudio.com/wiki/Seeeduino-XIAO/res/Seeeduino-XIAO-v1.0-SCH-191112.pdf — U2 ATSAMD21G18 with the nets PA02_A0_D0, PA4_A1_D1, PA10_A2_D2, PA11_A3_D3, PA8_A4_D4_SDA, PA9_A5_D5_SCL, PB08_A6_D6_TX, PB09_A7_D7_RX, PA7_A8_D8_SCK, PA5_A9_D9_MISO, PA6_A10_D10_MOSI; J2.1 to J2.7 = D0 to D6, J4.1 to J4.7 = D7, D8, D9, D10, 3V3, GND, 5V; USB VBUS → D4 B0540WS-7 → net 5V → U1 XC6206P332MR → 3V3. Page rendered and text layer read. Accessed 2026-11-29
5. Seeed Studio, OPL KiCad library, file `Seeed_Studio_XIAO_Series.kicad_sym`, symbol `XIAO-SAMD21-SMD`, https://github.com/Seeed-Studio/OPL_Kicad_Library — pin numbers 1 D0 … 7 D6, 8 D7 … 11 D10, 12 3V3_OUT, 13 GND, 14 VBUS, underside 15 SWDIO, 16 SWCLK, 17 EN, 18 GND, 19 VIN, 20 GND. File read. Accessed 2026-11-29

## Cross-check
Figure (2), wiki pin map (1), pinout sheet (3) and schematic nets (4) agree on the port pin of every D pin. The schematic's J2.1 to J2.7 are the symbol's pins 1 to 7 and J4.1 to J4.7 its pins 8 to 14. Match on all 14.

Differences found:
- Top right pin: VBUS in the figure and the symbol, net 5V (behind diode D4 from VBUS) in the schematic v1.0, "5V" in the wiki text. The item follows the schematic and says which revision.
- D5 and D7 sharing an interrupt: the wiki says "5 pin and 7 pin"; the sheet shows EXTINT[9] on both PA09 (D5) and PB09 (D7), which explains it.

## Choices
- Numbers 1 to 14 from Seeed's KiCad symbol, with the schematic's J2/J4 numbers named in the doc.
- Names are the D labels; the port pin comes first in `function`. SERCOM, timer and touch functions are not listed.
- No Microchip datasheet was read: the 3.3 V limit is Seeed's own statement.
- Underside pads are not drawn.

## Spot-check
| pin | catalog | source |
|---|---|---|
| 1 | D0 = PA02, DAC | figure top left; sheet row PA02 VOUT; schematic net PA02_A0_D0 at J2.1 |
| 5 | D4 = PA08 SDA | figure; sheet row PA08; schematic net PA8_A4_D4_SDA |
| 7 | D6 = PB08 TX | figure bottom left; schematic net PB08_A6_D6_TX |
| 8 | D7 = PB09 RX | figure bottom right; schematic J4.1 |
| 11 | D10 = PA06 MOSI | figure; schematic J4.4 |
| 12 | 3V3 | figure; schematic J4.5 3V3 |
| 14 | 5V | figure top right "VBUS"; schematic J4.7 net 5V |

UNVERIFIED: nothing among the 14 pins. Weak: the diode between VBUS and the 5V pin rests on the v1.0 schematic of 2019 (text layer and a small render); a newer board revision (the wiki offers a v2.1 KiCad project) was not checked. No Microchip SAM D21 datasheet was read.
