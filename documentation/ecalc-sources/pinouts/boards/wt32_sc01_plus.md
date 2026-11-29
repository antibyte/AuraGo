# wt32_sc01_plus — Wireless-Tag WT32-SC01 Plus connectors and on-board GPIOs / Wireless-Tag WT32-SC01 Plus Steckverbinder und GPIOs der Platine

Kind: maker datasheet with pin tables, a figure of the board with pin-1 marks and the full schematic (one document, read in a distributor's copy), cross-checked with three independent board definitions (RIOT-OS, openHASP, Arduino_GFX)
Board: WT32-SC01 Plus of Wireless-Tag Technology Co., Limited (also sold as Smart Panlee SC01 Plus), board ZX3D50CE02S-USRC V1.3 of 2022-05-11; 3.5 inch 480x320 panel with ST7796UI controller on an 8-bit 8080 bus, capacitive touch FT6336U, ESP32-S3 module WT32-S3-WROVER (N16R2 in the feature list), USB-C on the chip's own USB pins, microSD slot, RS-485 transceiver, I2S amplifier NS4168
Pins: 48; types: power 4; ground 3; signal 12; data 21; io 8; nc 0 (21 on the connectors J3, J4, J5 and J7, 27 on-board assignments)
Status: complete

## View
The rear of the board (the side with the parts), upright, USB-C socket at the bottom edge. Basis:
- Maker datasheet, Fig. 1 "Hardware Interface" (two embedded images of 800x600, extracted and zoomed): the rear of the board, landscape, silk "Panlee" and "ZX3D50CE02S-V13 -USRC 220511" readable (a true view); "USB Interface" at the upper end of the right edge, "RS485 Interface" (J7, silk "485") below it on the same edge, "SD Card Slot" below that; "LCD Interface" on the left; along the bottom edge from the left "Extended IO Interface" (J5, silk "I/O"), "Debug Interface" (J3, silk "DEBUG"), "Speaker Interface" (J4, silk "SPK"); the reset button SW1 (silk RST) above J3.
- Pin-1 marks of that figure (a circled 1): at the left end of J5, at the left end of J3 and at the lower end of J7. Silk beside J5: "+" over pin 1 and "-" over pin 2; beside J7 from the top "+", "-", "B", "A", the circled 1 at A. J4 carries no mark.
- These marks agree with the tables: Tab. 2 (J5: 1 +5V, 2 GND), Tab. 6 (J7: 1 RS485-A, 2 RS485-B, 3 GND, 4 +5V).
- openHASP's photo of the back of a board (`sc01-plus-back.png`, 800x600) shows the same arrangement on a real board (USB-C upper right, 485 socket below it, card slot, I/O, DEBUG and SPK along the bottom); its silk is too small to read pin by pin.
- Turned by 90 degrees clockwise (USB-C down): J5 and J3 are on the left edge with pin 1 at the top, J5 above J3, J4 below J3; J7 is on the bottom edge left of the USB-C socket, from the left A (1), B (2), GND (3), +5V (4).

Lists in the upright view (`connector: bottom`):
- left (top to bottom): J5.1 to J5.8, gap, J3.1 to J3.7
- J7 as the `inner` block "J7" in the order on the board, pin 1 on the left (pads on a bottom list would overlap in the drawing)
- J4 as the `inner` block "J4" in pin-number order: it sits on the left edge below J3, but the figure does not mark which of its two contacts is pin 1.

## Pins
| position | label | function en | function de | type |
|---|---|---|---|---|
| J5.1 | +5V | 5 V rail: supply input or output (5 V ±5 %); behind the diode of the USB supply | 5-V-Schiene: Versorgungseingang oder -ausgang (5 V ±5 %); hinter der Diode der USB-Versorgung | power |
| J5.2 | GND | Ground | Masse | ground |
| J5.3 | GPIO10 | Free GPIO (maker's name EXT_IO1), 0 to 3.3 V | Freier GPIO (Herstellername EXT_IO1), 0 bis 3,3 V | io |
| J5.4 | GPIO11 | Free GPIO (maker's name EXT_IO2), 0 to 3.3 V | Freier GPIO (Herstellername EXT_IO2), 0 bis 3,3 V | io |
| J5.5 | GPIO12 | Free GPIO (maker's name EXT_IO3), 0 to 3.3 V | Freier GPIO (Herstellername EXT_IO3), 0 bis 3,3 V | io |
| J5.6 | GPIO13 | Free GPIO (maker's name EXT_IO4), 0 to 3.3 V | Freier GPIO (Herstellername EXT_IO4), 0 bis 3,3 V | io |
| J5.7 | GPIO14 | Free GPIO (maker's name EXT_IO5), 0 to 3.3 V | Freier GPIO (Herstellername EXT_IO5), 0 bis 3,3 V | io |
| J5.8 | GPIO21 | Free GPIO (maker's name EXT_IO6), 0 to 3.3 V | Freier GPIO (Herstellername EXT_IO6), 0 bis 3,3 V | io |
| J3.1 | +5V | 5 V rail of the board | 5-V-Schiene der Platine | power |
| J3.2 | +3.3V | 3.3 V output of the regulator: for reference, not a supply input | 3,3-V-Ausgang des Reglers: nur als Referenz, kein Versorgungseingang | power |
| J3.3 | GPIO43 | UART0 TX of the ESP32-S3 (ESP_TXD, U0TXD), 3.3 V | UART0 TX des ESP32-S3 (ESP_TXD, U0TXD), 3,3 V | io |
| J3.4 | GPIO44 | UART0 RX of the ESP32-S3 (ESP_RXD, U0RXD), 3.3 V | UART0 RX des ESP32-S3 (ESP_RXD, U0RXD), 3,3 V | io |
| J3.5 | EN | Chip enable: low resets the ESP32-S3; 10 kΩ pull-up, RST button to GND | Chip Enable: low setzt den ESP32-S3 zurück; 10-kΩ-Pull-up, RST-Taster nach GND | signal |
| J3.6 | GPIO0 | BOOT: strapping pin, low at reset enters download mode; on the board also the command/data line of the panel | BOOT: Strapping-Pin, low beim Reset startet den Download-Modus; auf der Platine zugleich die Command/Data-Leitung des Panels | signal |
| J3.7 | GND | Ground | Masse | ground |
| J4.1 | SPK+ | Speaker positive: output VOP of the NS4168 amplifier (bridge-tied); speaker between J4.1 and J4.2, never to GND | Lautsprecher Plus: Ausgang VOP des Verstärkers NS4168 (Brückenendstufe); Lautsprecher zwischen J4.1 und J4.2, nie gegen GND | signal |
| J4.2 | SPK- | Speaker negative: output VON of the NS4168 amplifier (bridge-tied); speaker between J4.1 and J4.2, never to GND | Lautsprecher Minus: Ausgang VON des Verstärkers NS4168 (Brückenendstufe); Lautsprecher zwischen J4.1 und J4.2, nie gegen GND | signal |
| J7.1 | RS485-A | RS-485 bus line A of the on-board transceiver (silk A) | RS-485-Busleitung A des Transceivers auf der Platine (Aufdruck A) | data |
| J7.2 | RS485-B | RS-485 bus line B of the on-board transceiver (silk B) | RS-485-Busleitung B des Transceivers auf der Platine (Aufdruck B) | data |
| J7.3 | GND | Ground (silk -) | Masse (Aufdruck -) | ground |
| J7.4 | +5V | 5 V rail: supply input or output (silk +); behind the diode of the USB supply | 5-V-Schiene: Versorgungseingang oder -ausgang (Aufdruck +); hinter der Diode der USB-Versorgung | power |
| LCD.RS | GPIO0 | ST7796 command/data select (LCD_RS); also the BOOT strapping pin, on J3.6 | ST7796 Command/Data-Auswahl (LCD_RS); zugleich der BOOT-Strapping-Pin, an J3.6 | signal |
| LCD.WR | GPIO47 | ST7796 write clock of the 8-bit parallel bus (LCD_WR) | ST7796 Schreibtakt des 8-Bit-Parallelbusses (LCD_WR) | data |
| LCD.TE | GPIO48 | ST7796 frame sync output (LCD_TE) | ST7796 Frame-Sync-Ausgang (LCD_TE) | signal |
| LCD.RST | GPIO4 | Panel reset (LCD_RESET), shared with the touch reset; 10 kΩ pull-down | Panel-Reset (LCD_RESET), gemeinsam mit dem Touch-Reset; 10-kΩ-Pull-down | signal |
| LCD.BL | GPIO45 | Backlight (BL_PWM), active high; strapping pin (VDD_SPI voltage) | Hintergrundbeleuchtung (BL_PWM), high-aktiv; Strapping-Pin (VDD_SPI-Spannung) | signal |
| LCD.D0 | GPIO9 | ST7796 data bit 0 (LCD_DB0) | ST7796 Datenbit 0 (LCD_DB0) | data |
| LCD.D1 | GPIO46 | ST7796 data bit 1 (LCD_DB1); strapping pin (boot mode, ROM log) | ST7796 Datenbit 1 (LCD_DB1); Strapping-Pin (Boot-Modus, ROM-Log) | data |
| LCD.D2 | GPIO3 | ST7796 data bit 2 (LCD_DB2); strapping pin (JTAG source) | ST7796 Datenbit 2 (LCD_DB2); Strapping-Pin (JTAG-Quelle) | data |
| LCD.D3 | GPIO8 | ST7796 data bit 3 (LCD_DB3) | ST7796 Datenbit 3 (LCD_DB3) | data |
| LCD.D4 | GPIO18 | ST7796 data bit 4 (LCD_DB4) | ST7796 Datenbit 4 (LCD_DB4) | data |
| LCD.D5 | GPIO17 | ST7796 data bit 5 (LCD_DB5) | ST7796 Datenbit 5 (LCD_DB5) | data |
| LCD.D6 | GPIO16 | ST7796 data bit 6 (LCD_DB6) | ST7796 Datenbit 6 (LCD_DB6) | data |
| LCD.D7 | GPIO15 | ST7796 data bit 7 (LCD_DB7) | ST7796 Datenbit 7 (LCD_DB7) | data |
| CTP.SDA | GPIO6 | FT6336U touch I2C data (TP_SDA), 4.7 kΩ pull-up to 3.3 V | FT6336U Touch-I2C-Daten (TP_SDA), 4,7-kΩ-Pull-up nach 3,3 V | data |
| CTP.SCL | GPIO5 | FT6336U touch I2C clock (TP_SCL), 4.7 kΩ pull-up to 3.3 V | FT6336U Touch-I2C-Takt (TP_SCL), 4,7-kΩ-Pull-up nach 3,3 V | data |
| CTP.INT | GPIO7 | FT6336U touch interrupt (TP_INT) | FT6336U Touch-Interrupt (TP_INT) | signal |
| CTP.RST | GPIO4 | Touch reset (TP_RST), the same GPIO as the panel reset | Touch-Reset (TP_RST), derselbe GPIO wie der Panel-Reset | signal |
| SD.CS | GPIO41 | microSD chip select (SD_CS), 10 kΩ pull-up | microSD-Chipauswahl (SD_CS), 10-kΩ-Pull-up | signal |
| SD.MOSI | GPIO40 | microSD SPI data in (SD_DI, MOSI), 10 kΩ pull-up | microSD SPI-Dateneingang (SD_DI, MOSI), 10-kΩ-Pull-up | data |
| SD.CLK | GPIO39 | microSD SPI clock (SD_CLK) | microSD SPI-Takt (SD_CLK) | data |
| SD.MISO | GPIO38 | microSD SPI data out (SD_DO, MISO), 10 kΩ pull-up | microSD SPI-Datenausgang (SD_DO, MISO), 10-kΩ-Pull-up | data |
| I2S.LRC | GPIO35 | NS4168 amplifier I2S word clock (LRCK) | Verstärker NS4168 I2S-Worttakt (LRCK) | data |
| I2S.BCLK | GPIO36 | NS4168 amplifier I2S bit clock (BCLK) | Verstärker NS4168 I2S-Bittakt (BCLK) | data |
| I2S.DOUT | GPIO37 | NS4168 amplifier I2S data (DOUT of the ESP32-S3) | Verstärker NS4168 I2S-Daten (DOUT des ESP32-S3) | data |
| 485.RXD | GPIO1 | RS-485 receive: output RO of the transceiver (RXD) | RS-485-Empfang: Ausgang RO des Transceivers (RXD) | data |
| 485.RTS | GPIO2 | RS-485 direction (RTS): tied to DE and /RE of the transceiver, high = transmit | RS-485-Richtung (RTS): an DE und /RE des Transceivers, high = Senden | signal |
| 485.TXD | GPIO42 | RS-485 transmit: input DI of the transceiver (TXD) | RS-485-Senden: Eingang DI des Transceivers (TXD) | data |

## Sources
1. Wireless-Tag Technology Co., Limited (Smart Panlee), "WT32-SC01 Plus Datasheet", revision history August 1, 2022 and September 22, 2022, 14 pages, read in the copy https://www.antratek.de/media/wysiwyg/pdf/WT32-SC01-Plus-V1.3-EN.pdf (a distributor's copy of the maker's PDF) — text layer and rendered pages: Tab. 1 Debug Interface (1 +5V, 2 +3.3V "For reference, not for power input", 3 ESP_TXD / TXD0, 4 ESP_RXD / RXD0, 5 EN "Chip enable", 6 BOOT / GPIO 0, 7 GND), Tab. 2 Extended IO Interface (1 +5V "Power supply or output voltage", 2 GND, 3 EXT_IO1 GPIO 10, 4 EXT_IO2 GPIO 11, 5 EXT_IO3 GPIO 12, 6 EXT_IO4 GPIO 13, 7 EXT_IO5 GPIO 14, 8 EXT_IO6 GPIO 21, 0-3.3V), Tab. 3 Speaker Interface (1 SPK+, 2 SPK-), Tab. 4 SD card (SD_CS 41, SD_DI/MOSI 40, SD_CLK 39, SD_DO/MISO 38), Tab. 5 LCD (BL_PWM 45 active high, LCD_RESET 4 multiplexed with touch reset, LCD_RS 0, LCD_WR 47, LCD_TE 48, LCD_DB0 to DB7 9, 46, 3, 8, 18, 17, 16, 15, TP_INT 7, TP_SDA 6, TP_SCL 5, TP_RST 4), Tab. 6 RS485 Interface (1 RS485-A, 2 RS485-B, 3 GND, 4 +5V), Tab. 7 audio (LRCK 35, BCLK 36, DOUT 37), Tab. 8 RS485 (RXD 1, RTS 2, TXD 42), Tab. 9 (operating voltage 4.7 to 5.5 V, operating current 175 mA typical, 190 mA maximum at full backlight), Tab. 10 and 11 (ST7796UI, 480*320, MCU8080 8 bit; FT6336U, I2C); Fig. 1 as described under View; the firmware section names the downloader ZXACC-ESPDB and an MX1.25-7P cable for the debug socket; accessed 2026-11-29
2. Same document, page "Schematic": embedded image 1918x1356, sheet "ZX3D50CE02S-V13-USRC", file WT32-35-UART.kicad_sch, Rev V1.3, 2022-05-11, Smart Panlee — extracted and zoomed: J5 Conn_01x08 (1 +5V, 2 GND, 3 to 8 EXT_IO1 to EXT_IO6), J3 Conn_01x07 "DEBUG PORT" (1 +5V, 2 +3V3, 3 TX0, 4 RX0, 5 EN, 6 IO0, 7 GND), J4 Conn_01x02 (1 SPK1 = VOP, 2 SPK2 = VON of U3 NS4168), J7 Conn_01x04 (1 RS485_A, 2 RS485_B, 3 GND, 4 +5V); "IO MAP": USB_DN IO19, USB_DP IO20, SD_CS IO41, SD_DI IO40, SD_CLK IO39, SD_DO IO38, LRCK IO35, BCLK IO36, DOUT IO37, RXD_IO IO1, RTS_IO IO2, TXD_IO IO42, BL_PWM IO45, LCD_RESET and TP_RST IO4, LCD1_RS IO0, LCD1_WR&CLK IO47, LCD_TE IO48, LCD_DB0 to DB7 IO9, IO46, IO3, IO8, IO18, IO17, IO16, IO15, TP_INT IO7, TP_SDA IO6, TP_SCL IO5, EXT_IO1 to EXT_IO6 IO10, IO11, IO12, IO13, IO14, IO21; J1 USB-C with 5.1 kΩ on CC1 and CC2, VBUS through D1 1N5819WS to +5V, U2 1117-33 to +3V3; U4 RS-485 transceiver on +3V3 (RO to RXD_IO, /RE and DE to RTS_IO, DI to TXD_IO; 10 kΩ bias R15, R16; R17 "NC"); EN with R8 10 kΩ, C6 and SW1; LCD port J6 with CS to GND and RD to +3V3, R12 10 kΩ from LCD_RESET to GND, R6 and R7 4.7 kΩ on TP_SCL and TP_SDA; backlight Q1 S8050 with BL_PWM through R14; accessed 2026-11-29
3. RIOT-OS, board documentation `boards/esp32s3-wt32-sc01-plus/doc.md` (Gunar Schorcht, 2023), https://github.com/RIOT-OS/RIOT/tree/master/boards/esp32s3-wt32-sc01-plus — read as text: the three connector tables (EXT 1 5V, 2 GND, 3 EXT_IO1 (GPIO10) to 8 EXT_IO6 (GPIO21); RS485 1 A, 2 B, 3 GND, 4 5V; DEBUG 1 5V, 2 3V3, 3 TxD, 4 RxD, 5 RESET (EN), 6 BOOT (GPIO0), 7 GND) and the GPIO table (I2C SCL GPIO5, SDA GPIO6; SPI CLK GPIO39, MISO GPIO38, MOSI GPIO40, CS GPIO41; UART0 TxD GPIO43, RxD GPIO44 on the DEBUG interface; backlight GPIO45; LCD reset GPIO4, RS GPIO0, WR GPIO47, TE GPIO48, DB0 to DB7 GPIO9, 46, 3, 8, 18, 17, 16, 15; TP INT GPIO7); it states that the board has no USB-to-serial chip; accessed 2026-11-29
4. openHASP, `user_setups/esp32s3/wt32-sc01-plus.ini`, https://github.com/HASwitchPlate/openHASP — read as text: TFT_WR 47, TFT_RS 0, TFT_D0 to D7 9, 46, 3, 8, 18, 17, 16, 15, TFT_RST 4, TFT_BCKL 45, TOUCH_SDA 6, TOUCH_SCL 5, touch driver 0x6336 at address 0x38; and its documentation page `docs/hardware/wireless-tag/wt32-sc01-plus.md` with the photo `images/sc01-plus-back.png` (looked at), https://github.com/HASwitchPlate/openHASP-docs; accessed 2026-11-29
5. moononournation, Arduino_GFX, `examples/PDQgraphicstest/Arduino_GFX_dev_device.h`, block ZX3D50CE02S ("or called WT32-SC01 PLUS") — read as text: GFX_BL 45; Arduino_ESP32LCD8(0 /* DC */, CS not defined, 47 /* WR */, RD not defined, 9, 46, 3, 8, 18, 17, 16, 15); Arduino_ST7796 with 4 /* RST */; accessed 2026-11-29
6. Espressif, ESP32-S3 Series Datasheet Version 2.2, https://documentation.espressif.com/esp32-s3_datasheet_en.pdf — text layer: strapping pins GPIO0, GPIO3, GPIO45, GPIO46, GPIO19/GPIO20 USB_D-/USB_D+, U0TXD = GPIO43, U0RXD = GPIO44, VIH max VDD + 0.3 V; accessed 2026-11-29

## Cross-check
- Connectors: the maker's tables, the maker's schematic and the RIOT-OS documentation agree pin by pin for J5, J3 and J7; the tables and the schematic agree for J4. The pin-1 marks of Fig. 1 agree with the silk "+ -" at J5 and "+ - B A" at J7.
- Display: maker tables, schematic, RIOT-OS, openHASP and Arduino_GFX agree on RS 0, WR 47, D0 to D7 9, 46, 3, 8, 18, 17, 16, 15, reset 4, backlight 45.
- Touch: maker tables, schematic, RIOT-OS and openHASP agree on SDA 6, SCL 5; INT 7 in the maker's documents and RIOT-OS.
- Card slot: maker tables, schematic and RIOT-OS agree on CS 41, MOSI 40, CLK 39, MISO 38.
- Audio and RS-485 GPIOs: maker tables and schematic only (no independent definition read).
- UART on J3: the maker names TXD0/RXD0; the GPIO numbers 43 and 44 come from Espressif's datasheet and RIOT-OS.

Differences found:
- Tab. 1 prints "GPIO 14" in the module-pin column of pin 7 (GND), and Tab. 6 prints "SD card data input" as the remark of RS485-B: copy errors of the document. The schematic has GND on J3 pin 7 and RS485_B on J7 pin 2.
- Module: the feature list names WT32-S3-WROVER-N16R2, the schematic symbol "ESP32-S3-N8R2"; openHASP offers builds for 8 MB and 16 MB flash. The flash size does not affect the pinout.

## Choices
- Shape `board`, `connector: bottom`, upright as the sibling display boards. J5 and J3 on the left list; J7 and J4 as `inner` blocks labelled with their designators; on-board assignments as the blocks "LCD", "FT6336U", "microSD", "AUDIO", "RS485".
- Numbers are the maker's designators and pin numbers (J5.1, J3.6). The on-board RS-485 lines carry the prefix "485." to keep them apart from the socket J7.
- J5.3 to J5.8 are `io` and called free: nothing else on the schematic uses GPIO10 to GPIO14 and GPIO21, and none is a strapping pin. J3.3 and J3.4 are `io` like the UART pins of the sibling boards.
- J3.5 (EN) and J3.6 (GPIO0) are `signal`: they are the reset and boot lines of the downloader, and GPIO0 is in use by the panel.
- J7.1 and J7.2 are `data` (bus lines of the transceiver, not GPIOs); the J4 contacts are `signal`.
- Types of the on-board lines: parallel data, write clock, I2C, SPI, I2S and the two UART lines of the transceiver `data`; RS, TE, resets, backlight, interrupt, chip select and the RS-485 direction line `signal`.
- Connector type: the datasheet's flashing instructions connect the downloader ZXACC-ESPDB to the debug interface J3 with an "MX1.25-7P cable", the only place where a 1.25 mm type is named; the catalog notes keep it for J3 only. The earlier statement "the sockets have 1.25 mm pitch" for J4, J5 and J7 was removed, since the datasheet names no type for them.
- Not covered: the LCD connector J6 pin by pin, the test points TP1 to TP8, GPIO19/GPIO20 (USB-C socket only).

## Spot checks
1. J5.1 = +5V — Tab. 2 pin 1 +5V; schematic J5 pin 1 +5V; Fig. 1: circled 1 and "+" at the left end of J5.
2. J5.3 = GPIO10 — Tab. 2 pin 3 EXT_IO1 GPIO 10; schematic EXT_IO1 = IO10; RIOT-OS EXT pin 3 EXT_IO1 (GPIO10).
3. J5.8 = GPIO21 — Tab. 2 pin 8 EXT_IO6 GPIO 21; schematic EXT_IO6 = IO21.
4. J3.2 = +3.3V — Tab. 1 pin 2 +3.3V "For reference, not for power input"; schematic J3 pin 2 +3V3.
5. J3.6 = GPIO0 — Tab. 1 pin 6 BOOT GPIO 0; schematic J3 pin 6 IO0 and LCD1_RS = IO0.
6. J7.1 = RS485-A — Tab. 6 pin 1 RS485-A; schematic J7 pin 1 RS485_A; Fig. 1: circled 1 at the silk A.
7. J4.1 = SPK+ — Tab. 3 pin 1 SPK+; schematic J4 pin 1 SPK1 = VOP of the NS4168.
8. LCD.WR = GPIO47 — Tab. 5 LCD_WR GPIO 47; schematic LCD1_WR&CLK = IO47; openHASP TFT_WR 47; Arduino_GFX 47 /* WR */.
9. LCD.BL = GPIO45 — Tab. 5 BL_PWM GPIO 45; openHASP TFT_BCKL 45; Arduino_GFX GFX_BL 45.
10. CTP.SDA = GPIO6 — Tab. 5 TP_SDA GPIO 6; schematic TP_SDA = IO6; openHASP TOUCH_SDA 6; RIOT-OS SDA GPIO6.
11. SD.CS = GPIO41 — Tab. 4 SD_CS GPIO 41; schematic SD_CS = IO41; RIOT-OS CS0 GPIO41.
12. 485.RTS = GPIO2 — Tab. 8 RTS GPIO 2; schematic RTS_IO = IO2 to /RE and DE of U4.

UNVERIFIED: which contact of J4 is pin 1 (the figure marks none); the type of the RS-485 transceiver (the schematic names it IC485 only); whether boards exist without the RS-485 parts (the maker's figure and the photo read both show the socket); the maker's own download location of the datasheet was not opened, the distributor's copy was. The silk of a real board was not read pin by pin: the pin-1 ends rest on the maker's figure, a render.
