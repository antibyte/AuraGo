# xiao_esp32s3 — Seeed Studio XIAO ESP32S3 and XIAO ESP32S3 Sense / Seeed Studio XIAO ESP32S3 und XIAO ESP32S3 Sense

Kind: authoritative maker document (Seeed Studio wiki with pin figures, pinout sheet, KiCad symbol) plus Espressif's ESP32-S3 datasheet for the chip's pin behaviour
Pins: 14; types: power 2; ground 1; signal 0; data 0; io 11; nc 0
Status: complete for the 14 edge pins of the XIAO ESP32S3 and the Sense; underside pads and the Sense's board-to-board connector are described in the notes, not drawn. The XIAO ESP32S3 Plus is not covered.

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| 1 | D0 | GPIO1; A0 (ADC1_CH0); TOUCH1 | GPIO1; A0 (ADC1_CH0); TOUCH1 | io |
| 2 | D1 | GPIO2; A1 (ADC1_CH1); TOUCH2 | GPIO2; A1 (ADC1_CH1); TOUCH2 | io |
| 3 | D2 | GPIO3; A2 (ADC1_CH2); TOUCH3; strapping pin (JTAG source) | GPIO3; A2 (ADC1_CH2); TOUCH3; Strapping-Pin (JTAG-Quelle) | io |
| 4 | D3 | GPIO4; A3 (ADC1_CH3); TOUCH4 | GPIO4; A3 (ADC1_CH3); TOUCH4 | io |
| 5 | D4 | GPIO5; I2C SDA; A4 (ADC1_CH4); TOUCH5 | GPIO5; I2C SDA; A4 (ADC1_CH4); TOUCH5 | io |
| 6 | D5 | GPIO6; I2C SCL; A5 (ADC1_CH5); TOUCH6 | GPIO6; I2C SCL; A5 (ADC1_CH5); TOUCH6 | io |
| 7 | D6 | GPIO43; UART TX (U0TXD) | GPIO43; UART TX (U0TXD) | io |
| 8 | D7 | GPIO44; UART RX (U0RXD) | GPIO44; UART RX (U0RXD) | io |
| 9 | D8 | GPIO7; SPI SCK; A8 (ADC1_CH6); TOUCH7; Sense: microSD SCK | GPIO7; SPI SCK; A8 (ADC1_CH6); TOUCH7; Sense: microSD SCK | io |
| 10 | D9 | GPIO8; SPI MISO; A9 (ADC1_CH7); TOUCH8; Sense: microSD MISO | GPIO8; SPI MISO; A9 (ADC1_CH7); TOUCH8; Sense: microSD MISO | io |
| 11 | D10 | GPIO9; SPI MOSI; A10 (ADC1_CH8); TOUCH9; Sense: microSD MOSI | GPIO9; SPI MOSI; A10 (ADC1_CH8); TOUCH9; Sense: microSD MOSI | io |
| 12 | 3V3 | 3.3 V output of the on-board regulator | 3,3-V-Ausgang des Reglers auf der Platine | power |
| 13 | GND | Ground | Masse | ground |
| 14 | 5V | USB VBUS: 5 V out while USB is plugged in; input only through a diode | USB-VBUS: 5 V, solange USB steckt; Einspeisen nur über eine Diode | power |

## View
Board from the component side (shield can, U.FL antenna connector, buttons R and B next to the USB socket), portrait, USB-C socket at the top (`connector: top`). Basis:
- Seeed's front pinout figure `XIAO_ESP32-S3_front_pinout.png` (looked at): USB-C up; left column from the top D0 / T (GPIO1, ADC1/A0), D1 / T (GPIO2, A1), D2 / T (GPIO3, A2), D3 / T (GPIO4, A3), D4 / T (GPIO5, A4, I2C1_SDA), D5 / T (GPIO6, A5, I2C1_SCL), D6 (GPIO43, UART0_TX); right column from the top VBUS, GND, 3.3V-OUT, D10 / T (A10, GPIO9, SPI0_MOSI), D9 / T (A9, GPIO8, SPI0_MISO), D8 / T (A8, GPIO7, SPI0_SCK), D7 (GPIO44, UART0_RX). Callouts: USER_LED = GPIO21, BOOT = GPIO0, RESET = CHIP_PU.
- Seeed's back pinout figure `XIAO_ESP32-S3_back_pinout.png` (looked at): the mirror image, with the pads MTDO, MTDI, GND, EN, MTCK, MTMS, D+ (USB_D+), D- (USB_D-), BAT-, BAT+.
- Seeed's Sense front figure `XIAO_ESP32-S3_Sense_front_pinout.png` (looked at): the same board with the plug-in board and the 30-pin board-to-board connector; connector pins GPIO7 "D8/A8/SD_SCK", GPIO8 "D9/A9/SD_MISO", GPIO9 "D10/A10/SD_MOSI", GPIO21 "SD_CS" and "USER LED", GPIO41 PDM_DATA, GPIO42 PDM_CLK, camera on GPIO10 to GPIO18, GPIO38, GPIO39, GPIO40, GPIO47, GPIO48; pads D11 (GPIO42) and D12 (GPIO41) on the plug-in board.

Lists (USB at the top):
- left (top to bottom): 1, 2, 3, 4, 5, 6, 7
- right (top to bottom): 14, 13, 12, 11, 10, 9, 8

## Sources
1. Seeed Studio, "Getting Started with Seeed Studio XIAO ESP32S3 Series" (wiki), https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/ — pin maps of the XIAO ESP32S3 and the Sense (the Sense table repeats the rows 5V, GND, 3V3, D0 to D10 and adds the microphone, SD card and camera rows), strapping pin list ("Chip boot mode – GPIO0 and GPIO46", "VDD_SPI voltage – GPIO45", "JTAG signal source – GPIO3"), "5V - This is 5v out from the USB port" with the diode rule, "3V3 - This is the regulated output from the onboard regulator. You can draw 700mA", "When you use battery power, there will be no voltage on the 5V pin", "The LED will only turn off when the user LED pin on the XIAO ESP32-S3 is set to a high level". Accessed 2026-11-29
2. Seeed Studio, pinout figures, https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/img/XIAO_ESP32-S3_front_pinout.png, …/XIAO_ESP32-S3_back_pinout.png, …/XIAO_ESP32-S3_Sense_front_pinout.png — looked at. Accessed 2026-11-29
3. Seeed Studio, pinout sheet, https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/res/XIAO_ESP32S3_Sense_Pinout.xlsx — one row per chip pin: GPIO1 = D0/A0/TOUCH1 … GPIO6 = D5/A5/TOUCH6/SCL, GPIO7 = D8/A8/SCK, GPIO8 = D9/A9/MISO, GPIO9 = D10/A10/MOSI, GPIO43 = D6/TX, GPIO44 = D7/RX, GPIO21 User_LED, GPIO19/20 USB D-/D+, GPIO39 MTCK, GPIO40 MTDO, GPIO41 MTDI/D12/PDM_DATA, GPIO42 MTMS/D11/PDM_CLK. Cell text read. Accessed 2026-11-29
4. Seeed Studio, OPL KiCad library, file `Seeed_Studio_XIAO_Series.kicad_sym`, symbol `XIAO-ESP32-S3-SMD`, https://github.com/Seeed-Studio/OPL_Kicad_Library — pin numbers: 1 D0 … 7 D6, 8 D7, 9 D8, 10 D9, 11 D10, 12 3V3_OUT, 13 GND, 14 VBUS, then the underside pads 15 MTDI, 16 MTDO, 17 EN, 18 GND, 19 MTMS, 20 MTCK, 21 USB_DN, 22 USB_DP, 23 VBAT, 24 GND. File read. Accessed 2026-11-29
5. Espressif, ESP32-S3 Series Datasheet v2.2, https://documentation.espressif.com/esp32-s3_datasheet_en.pdf — section 3 (strapping pins GPIO0, GPIO3, GPIO45, GPIO46; GPIO3 floating by default, JTAG signal source), table 5-1 (3.6 V supply maximum), DC characteristics (VIH maximum VDD + 0.3 V). Text extracted and read. Accessed 2026-11-29

Downloaded but not used as evidence: the schematics of the XIAO ESP32S3 v1.4 and the Sense V1.51 (not opened).

## Cross-check
Front figure (2), wiki pin map (1) and pinout sheet (3) give the same GPIO for every D pin; the KiCad symbol (4) gives the numbers 1 to 14 in the order of the figure. Match on all 14.
Sense: the wiki's Sense pin map and the Sense figure show the same edge signals; the figure labels the connector pins of GPIO7, GPIO8 and GPIO9 with both the D name and the SD card signal, which is why D8 to D10 are marked as shared.

Differences found:
- The wiki's JTAG rows give MTDI = GPIO41 and MTMS = GPIO42 and also D12 = GPIO41, D11 = GPIO42: the same two signals under two names (underside pads and plug-in board pads).
- ADC channel names (ADC1_CH0 …) come from the sheet; the figure only says "ADC1 / A0" and so on.

## Choices
- One item for the XIAO ESP32S3 and the Sense, because the 14 edge pins are the same; the Sense's additional connector is in the notes.
- Numbers 1 to 14 from Seeed's KiCad symbol; names are the D labels, GPIO first in `function`.
- D2 carries the strapping note from the ESP32-S3 datasheet.
- Underside pads (JTAG, EN, USB D+/D-, BAT) are not drawn.

## Spot-check
| pin | catalog | source |
|---|---|---|
| 1 | D0 = GPIO1 | figure top left; sheet row GPIO1; symbol pin 1 |
| 3 | D2 = GPIO3, strapping | figure third left; sheet row GPIO3; datasheet section 3 |
| 7 | D6 = GPIO43 TX | figure bottom left; sheet row U0TXD |
| 8 | D7 = GPIO44 RX | figure bottom right; sheet row U0RXD |
| 11 | D10 = GPIO9 MOSI | figure; sheet row GPIO9; Sense figure "D10/A10/SD_MOSI" |
| 12 | 3V3 | figure "3.3V-OUT"; symbol pin 12 |
| 14 | 5V = VBUS | figure top right; symbol pin 14 |

UNVERIFIED: nothing among the 14 pins. Not read: the board schematics (the 5V pin's wiring to VBUS rests on the wiki text and the figure's name VBUS); a current limit for the pins.
