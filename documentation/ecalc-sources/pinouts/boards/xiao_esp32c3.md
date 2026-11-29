# xiao_esp32c3 — Seeed Studio XIAO ESP32C3 / Seeed Studio XIAO ESP32C3

Kind: authoritative maker document (Seeed Studio wiki with pin figures, pinout sheet, schematic, KiCad symbol) plus Espressif's ESP32-C3 datasheet for the chip's pin behaviour
Pins: 14; types: power 2; ground 1; signal 0; data 0; io 11; nc 0
Status: complete for the 14 edge pins; the pads on the underside are described in the notes, not drawn

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| 1 | D0 | GPIO2; A0 (ADC1_CH2); strapping pin | GPIO2; A0 (ADC1_CH2); Strapping-Pin | io |
| 2 | D1 | GPIO3; A1 (ADC1_CH3) | GPIO3; A1 (ADC1_CH3) | io |
| 3 | D2 | GPIO4; A2 (ADC1_CH4); JTAG MTMS | GPIO4; A2 (ADC1_CH4); JTAG MTMS | io |
| 4 | D3 | GPIO5; A3 (ADC2_CH0, unreliable); JTAG MTDI | GPIO5; A3 (ADC2_CH0, unzuverlässig); JTAG MTDI | io |
| 5 | D4 | GPIO6; I2C SDA; JTAG MTCK | GPIO6; I2C SDA; JTAG MTCK | io |
| 6 | D5 | GPIO7; I2C SCL; JTAG MTDO | GPIO7; I2C SCL; JTAG MTDO | io |
| 7 | D6 | GPIO21; UART TX (U0TXD) | GPIO21; UART TX (U0TXD) | io |
| 8 | D7 | GPIO20; UART RX (U0RXD) | GPIO20; UART RX (U0RXD) | io |
| 9 | D8 | GPIO8; SPI SCK; strapping pin | GPIO8; SPI SCK; Strapping-Pin | io |
| 10 | D9 | GPIO9; SPI MISO; strapping pin; BOOT button to GND | GPIO9; SPI MISO; Strapping-Pin; BOOT-Taster gegen GND | io |
| 11 | D10 | GPIO10; SPI MOSI | GPIO10; SPI MOSI | io |
| 12 | 3V3 | 3.3 V output of the on-board regulator | 3,3-V-Ausgang des Reglers auf der Platine | power |
| 13 | GND | Ground | Masse | ground |
| 14 | 5V | USB VBUS: 5 V out while USB is plugged in; input only through a diode | USB-VBUS: 5 V, solange USB steckt; Einspeisen nur über eine Diode | power |

## View
Board from the component side (shield can with the Seeed label, U.FL antenna connector, buttons B and R at the end opposite the USB socket), portrait, USB-C socket at the top (`connector: top`). Basis:
- Seeed's front pinout figure `XIAO_ESP32-C3_front_pinout.png` (looked at): USB-C up; left column from the top D0 (GPIO2, ADC1/A0), D1 (GPIO3, ADC1/A1), D2 (GPIO4, ADC1/A2), D3 (GPIO5, ADC2/A3), D4 (GPIO6, I2C_SDA), D5 (GPIO7, I2C_SCL), D6 (GPIO21, U0TXD); right column from the top VBUS, GND, 3.3V-OUT, D10 (GPIO10, SPI_MOSI), D9 (GPIO9, SPI_MISO), D8 (GPIO8, SPI_SCK), D7 (GPIO20, U0RXD). Callouts for the buttons: BOOT = GPIO9, RESET = CHIP_EN.
- Seeed's back pinout figure `XIAO_ESP32-C3_back_pinout.png` (looked at): the mirror image, silk VUSB, GND, 3V3, D10, D9, D8, D7 on one side and D0 … D6 on the other; pads MTDO, MTDI, GND, EN, MTCK, MTMS and BAT-, BAT+.

Lists (USB at the top):
- left (top to bottom): 1, 2, 3, 4, 5, 6, 7
- right (top to bottom): 14, 13, 12, 11, 10, 9, 8

## Sources
1. Seeed Studio, "Getting Started with Seeed Studio XIAO ESP32C3" (wiki), https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/ — pin map (D0 to D10 with chip pins), "GPIO2, GPIO8 and GPIO9 in the chip are Strapping Pins", "A3(GP105) - Uses ADC2, which may become inoperative due to false sampling signals", "5V - This is 5v out from the USB port" and the diode rule for feeding it, "3V3 - This is the regulated output from the onboard regulator. You can draw 700mA", specification table "Max 3.3V Output Current: 500mA", battery section (3.7 V lithium cell on the BAT pads). Accessed 2026-11-29
2. Seeed Studio, front and back pinout figures, https://files.seeedstudio.com/wiki/XIAO_WiFi/XIAO_ESP32-C3_front_pinout.png and https://files.seeedstudio.com/wiki/XIAO_WiFi/XIAO_ESP32-C3_back_pinout.png — looked at. Accessed 2026-11-29
3. Seeed Studio, pinout sheet, https://files.seeedstudio.com/wiki/XIAO_WiFi/Resources/XIAO-ESP32C3-pinout_sheet.xlsx — one row per chip pin: GPIO2 = A0/D0, GPIO3 = A1/D1, GPIO4 (MTMS, ADC1_CH4) = A2/D2, GPIO5 (MTDI, ADC2_CH0) = A3/D3, GPIO6 (MTCK) = D4/SDA, GPIO7 (MTDO) = D5/SCL, GPIO8 = D8/SCK, GPIO9 = D9/MISO, GPIO10 = D10/MOSI, GPIO20 (U0RXD) = D7/RX, GPIO21 (U0TXD) = D6/TX, GPIO18/19 USB_D-/D+. Cell text read. Accessed 2026-11-29
4. Seeed Studio, schematic "XIAO ESP32-C3" Rev v1.3 (KiCad, 2026-01-15), https://files.seeedstudio.com/wiki/XIAO_WiFi/Resources/XIAO_ESP32C3_v1.3_SCH_260116.pdf — U4 ESP32-C3FH4 with the nets D0 … D10, TX_D6, RX_D7, ESP_USB_DP/DM; headers J1 (VUSB, GND, VCC_3V3, D10, D9, D8, RX_D7) and J2 (D0 … D5, TX_D6); BOOT0 button on D9; U2 TLV75733 regulator ("700mA"), F1 6 V 500 mA fuse, U1 charger. Page rendered and text layer read; the render is small, so net-to-pin detail rests on the text layer. Accessed 2026-11-29
5. Seeed Studio, OPL KiCad library, file `Seeed Studio XIAO Series Library/Seeed_Studio_XIAO_Series.kicad_sym`, symbol `XIAO-ESP32-C3-SMD`, https://github.com/Seeed-Studio/OPL_Kicad_Library — pin numbers: 1 D0, 2 D1, 3 D2, 4 D3, 5 D4, 6 D5, 7 D6, 8 D7, 9 D8, 10 D9/BOOT, 11 D10, 12 3V3_OUT, 13 GND, 14 VBUS, 15 D3/MTDI, 16 D5/MTDO, 17 EN, 18 GND, 19 D2/MTMS, 20 D4/MTCK, 21 VBAT, 22 GND. File read. Accessed 2026-11-29
6. Espressif, ESP32-C3 Series Datasheet v2.5, https://documentation.espressif.com/esp32-c3_datasheet_en.pdf — section 3 (strapping pins GPIO2, GPIO8, GPIO9; table 3-3 boot mode; footnote on GPIO2), table 5-1 and 5-4 (3.6 V supply maximum, VIH maximum VDD + 0.3 V), pin tables of section 2 (GPIO18 USB_D-, GPIO19 USB_D+). Text extracted and read. Accessed 2026-11-29

## Cross-check
Figure (2), wiki pin map (1), pinout sheet (3) and schematic nets (4) give the same GPIO for every D pin. The KiCad symbol (5) numbers the pads 1 to 7 down the left side and 8 to 14 up the right side; its names at 12 to 14 (3V3_OUT, GND, VBUS) are the figure's 3.3V-OUT, GND, VBUS. Match on all 14.

Differences found:
- 3V3 current: 700 mA in the wiki's pin text and on the schematic, 500 mA in the wiki's specification table. Both are in the notes; no figure is in `function`.
- The top right pin is VBUS in the figure and the symbol, VUSB on the back silk and in the schematic, 5V in the wiki text. Name `5V`, as on the other boards of the catalog.
- The wiki has a typo "A3(GP105)" for GPIO5.

## Choices
- Numbers 1 to 14 from Seeed's KiCad symbol (the board prints only names); the doc says so.
- Names are the D labels; the GPIO number comes first in `function`.
- The strapping behaviour of D0, D8 and D9 is in pin notes and the item notes, in the wording of the ESP32-C3 datasheet (GPIO2 does not decide the mode, but a pull-up is recommended).
- Underside pads (JTAG, EN, BAT) are not drawn; the notes name them.
- All D pins are `io`; 3V3 and 5V `power`.

## Spot-check
| pin | catalog | source |
|---|---|---|
| 1 | D0 = GPIO2 | figure top left; sheet row GPIO2 "A0 / D0"; symbol pin 1 |
| 4 | D3 = GPIO5, ADC2 | figure "ADC2 / A3"; sheet row MTDI GPIO5 ADC2_CH0 |
| 7 | D6 = GPIO21 TX | figure bottom left; sheet row U0TXD |
| 8 | D7 = GPIO20 RX | figure bottom right; sheet row U0RXD; symbol pin 8 |
| 10 | D9 = GPIO9, BOOT | figure D9 and BOOT callout; symbol "D9/BOOT"; datasheet table 3-3 |
| 12 | 3V3 | figure "3.3V-OUT"; symbol pin 12 |
| 14 | 5V = VBUS | figure top right "VBUS"; symbol pin 14; wiki "5v out from the USB port" |

UNVERIFIED: nothing among the 14 pins. Not established: the usable 3V3 current (Seeed states 700 mA and 500 mA). The schematic's pin numbers at J1 and J2 were too small to read in the render and are not used.
