# esp12f — ESP-12F / ESP-12E (ESP8266) module, 22 pads / Modul ESP-12F / ESP-12E (ESP8266), 22 Pads

Kind: authoritative maker documents (Ai-Thinker, maker of the modules) plus the chip maker's datasheet (Espressif) for the chip signals
Pins: 22; types: power 1, ground 1, signal 3, data 6, io 11

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | RST | Reset, active low | Reset, aktiv low | signal |
| 2 | ADC | Analog input, 0 to 1 V (reads 0 to 1024) | Analogeingang, 0 bis 1 V (Wert 0 bis 1024) | signal |
| 3 | EN | Chip enable (CH_PD), active high | Chip-Freigabe (CH_PD), aktiv high | signal |
| 4 | IO16 | GPIO16; connect to RST to wake from deep sleep | GPIO16; zum Aufwecken aus dem Deep Sleep mit RST verbinden | io |
| 5 | IO14 | GPIO14; HSPI_CLK | GPIO14; HSPI_CLK | io |
| 6 | IO12 | GPIO12; HSPI_MISO | GPIO12; HSPI_MISO | io |
| 7 | IO13 | GPIO13; HSPI_MOSI; UART0_CTS | GPIO13; HSPI_MOSI; UART0_CTS | io |
| 8 | VCC | Supply 3.0 to 3.6 V (3.3 V typical); not 5 V | Versorgung 3,0 bis 3,6 V (typisch 3,3 V); nicht 5 V | power |
| 9 | CS0 | Flash chip select (GPIO11, SD_CMD); leave free | Flash-Chipauswahl (GPIO11, SD_CMD); frei lassen | data |
| 10 | MISO | Flash data, slave out (GPIO7, SD_DATA0); leave free | Flash-Daten, Slave-Ausgang (GPIO7, SD_DATA0); frei lassen | data |
| 11 | IO9 | GPIO9 (SD_DATA2), a flash line of the chip; leave free | GPIO9 (SD_DATA2), eine Flash-Leitung des Chips; frei lassen | data |
| 12 | IO10 | GPIO10 (SD_DATA3), a flash line of the chip; leave free | GPIO10 (SD_DATA3), eine Flash-Leitung des Chips; frei lassen | data |
| 13 | MOSI | Flash data, master out (GPIO8, SD_DATA1); leave free | Flash-Daten, Master-Ausgang (GPIO8, SD_DATA1); frei lassen | data |
| 14 | SCLK | Flash clock (GPIO6, SD_CLK); leave free | Flash-Takt (GPIO6, SD_CLK); frei lassen | data |
| 15 | GND | Ground | Masse | ground |
| 16 | IO15 | GPIO15 (MTDO); HSPI_CS; UART0_RTS; must be low at boot | GPIO15 (MTDO); HSPI_CS; UART0_RTS; muss beim Start low sein | io |
| 17 | IO2 | GPIO2; UART1_TXD; must be high at boot | GPIO2; UART1_TXD; muss beim Start high sein | io |
| 18 | IO0 | GPIO0; low at boot = download (flash) mode, high = run mode | GPIO0; low beim Start = Download-(Flash-)Modus, high = Normalbetrieb | io |
| 19 | IO4 | GPIO4 | GPIO4 | io |
| 20 | IO5 | GPIO5 | GPIO5 | io |
| 21 | RXD | UART0 receive (GPIO3), used for flashing | UART0-Empfang (GPIO3), zum Flashen genutzt | io |
| 22 | TXD | UART0 transmit (GPIO1), used for flashing; not low at power-up | UART0-Senden (GPIO1), zum Flashen genutzt; beim Einschalten nicht low | io |

## View
Written for the module seen from above (shield can facing you), PCB antenna at the top: `board`, `connector: none`. Left side top to bottom 1 to 8 (RST ... VCC), bottom edge left to right 9 to 14 (CS0, MISO, IO9, IO10, MOSI, SCLK), right side top to bottom 22 down to 15 (TXD, RXD, IO5, IO4, IO0, IO2, IO15, GND).

Basis:
- Series manual V1.3, page 4, "Figure 2.6 ESP-12F pin dimensions" (image, extracted from the PDF and viewed): outline 16 × 24 mm with "天线区域" (antenna area) at the top, pin-1 dot at the upper left; left pads from the top RST, ADC, EN, IO16, IO14, IO12, IO13, VCC; right pads from the top TXD, RXD, IO5, IO4, IO0, IO2, IO15, GND; six unlabelled pads along the bottom edge; pad pitch 2 mm.
- ESP-12E specification V1.0, "Table 2 ESP-12E Pin design" (image, viewed): top view with the antenna and the shield, the same side pads, and the bottom pads labelled from the left CS0, MISO, GPIO9, GPIO10, MOSI, SCLK.
- ESP-12F datasheet V1, "Figure 2.1 ESP-12F Pin diagram" (image, viewed): the module from below (silk screen "ESP-12-F QIO L4"), so everything is mirrored: TXD0 ... GND on the left, RST ... VCC on the right, and the silk box names the bottom pads from the left SCLK, MOSI, GPIO10, GPIO9, MISO, CS0. Mirrored, that is the order of the ESP-12E figure.

## Sources
1. Shenzhen Ai-Thinker Technology Co., Ltd, "ESP-01/07/12 Series Modules User's Manual", version 1.3, copy at https://home-assistant-guide.com/wp-content/uploads/2021/04/ESP-01_ESP-07_ESP-12_Series_User_Manual_V1.3.pdf — page 4 (figure 2.6), page 6 (table 2.2, column "12F": 1 RST, 2 ADC, 3 EN, 4 IO16, 5 IO14, 6 IO12, 7 IO13, 8 VCC, 9 CS0 "Flash chip select signal", 10 MISO, 11 IO9 and 12 IO10 "Only ESP-01M Can", 13 MOSI, 14 SCLK, 15 GND, 16 IO15, 17 IO2, 18 IO0, 19 IO4, 20 IO5, 21 RXD, 22 TXD), page 7 (table 2.3 boot modes: download = EN high, RST high, GPIO15 low, GPIO0 low, GPIO2 high, TXD0 high; running = GPIO0 high), page 8 (tables 3.1 to 3.3: supply 3.0 to 3.6 V, typ 3.3 V), page 9 (table 3.4: transmit 802.11b 170 mA typical). Text layer and extracted figure read. Accessed 2026-11-29.
2. Shenzhen Ai-Thinker Technology Co., Ltd, "ESP-12F Datasheet", version V1 (copyright 2018), linked from Ai-Thinker's document centre (docs.ai-thinker.com/esp8266/, "Datasheets"): https://aithinker-static.oss-cn-shenzhen.aliyuncs.com/docs/Public%20Document%20Center/WiFi/esp8266/Specification/ESP-12F%20Specification-20220807.pdf — page 5 (table 1.1: package SMD22, size 24 × 16 × 3 mm, "Power Supply Voltage 3.0V ~ 3.6V, Typical 3.3V, Current >500mA"), page 6 (figure 2.1 and table 2.2, which numbers only the 16 side pads: 1 RST ... 8 VCC, 9 GND, 10 IO15, 11 IO2, 12 IO0, 13 IO4, 14 IO5, 15 RXD, 16 TXD), page 7 (table 2.3 boot modes, the same levels as the manual). Text layer and extracted figure read. Accessed 2026-11-29.
3. Shenzhen Anxinke (Ai-Thinker) Technology, "ESP-12E WiFi Module", version 1.0, linked from the same page: https://aithinker-static.oss-cn-shenzhen.aliyuncs.com/docs/Public%20Document%20Center/WiFi/esp8266/Specification/ESP-12E%20Specification-20220807.pdf — section 2 ("There are altogether 22 pin counts"; pin design figure; table 3 with the 22 pins, the same numbers and names as source 1; table 4: UART mode GPIO15 low, GPIO0 low, GPIO2 high; flash boot GPIO0 high). Text layer and extracted figures read. Accessed 2026-11-29.
4. Espressif Systems, "ESP8266EX Datasheet", version 7.1 (2025.11, NRND), https://documentation.espressif.com/0a-esp8266ex_datasheet_en.pdf — table 2-1 (SDIO_DATA_2 = SPIHD = GPIO9; SDIO_DATA_3 = SPIWP = GPIO10; SDIO_CMD = SPI_CS0 = GPIO11; SDIO_CLK = SPI_CLK = GPIO6; SDIO_DATA_0 = SPI_MISO = GPIO7; SDIO_DATA_1 = SPI_MOSI = GPIO8; note: "U0TXD should not be pulled externally to a low logic level during the powering-up"), table 5-1 (working voltage 2.5 / 3.3 / 3.6 V, VIH max 3.6 V, IMAX 12 mA). Text layer read. Accessed 2026-11-29.

## Cross-check
- Names and order of the 16 side pads agree in all three Ai-Thinker documents.
- Numbering: the series manual (column 12F) and the ESP-12E specification count 22 pads, counter-clockwise from RST, the bottom row 9 to 14. The ESP-12F datasheet V1 says "The ESP-12 module leads to 16 pins" and numbers the side pads 1 to 16 without the bottom row. The 22-pad numbering is used, and the item note names the difference.
- Order of the bottom pads: labelled in the ESP-12E top view and in the ESP-12F bottom view (mirrored); both agree with the numbers 9 to 14 of the two tables.
- GPIO numbers of the bottom pads: Ai-Thinker names them CS0, MISO, IO9, IO10, MOSI, SCLK; the GPIO and SD_ names in the function texts are Espressif's (table 2-1).
- Supply: 3.0 to 3.6 V in all Ai-Thinker documents; Espressif gives 2.5 to 3.6 V for the chip. The module range is used.

## Choices
- Shape `board` with `left`, `bottom`, `right`, `connector: none`, drawn from above with the antenna at the top.
- Names as printed in figure 2.6 of the manual (IO16, IO14 ...); the bottom pads as in table 2.2 (CS0, MISO, IO9, IO10, MOSI, SCLK).
- Types: GPIO pads `io`, including RXD and TXD (a microcontroller module; the brief's rule for free GPIOs). RST, EN and ADC `signal`. The six bottom pads `data` with "leave free", like the flash lines of the other ESP items (judgement call in SUMMARY.md); IO9 and IO10 carry a pin note that Ai-Thinker marks them usable on the ESP-01M only.
- The boot levels are those of table 2.3; whether the module has its own pull resistors is not stated here, because the schematic was not evaluated (the datasheet only says that some pins are pulled inside the module).
- "More than 500 mA" is the supply requirement of the ESP-12F datasheet's table 1.1; "about 170 mA" is the typical transmit current of table 3.4.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | RST | signal | Manual V1.3 figure 2.6 (pin 1 dot) and table 2.2 "1 RST Reset Pin, Active Low"; ESP-12E table 3 "1 RST" |
| 8 | VCC | power | figure 2.6 lower left; table 2.2 "8 VCC ... 3.0 ~ 3.6V" |
| 9 | CS0 | data | table 2.2 "9 CS0 Flash chip select signal"; ESP-12E table 3 "9 CS0" and pin design figure |
| 14 | SCLK | data | table 2.2 "14 SCLK Clock"; ESP-12E table 3 "14 SCLK" |
| 15 | GND | ground | figure 2.6 lower right; table 2.2 "15 GND" |
| 18 | IO0 | io | table 2.2 "18 IO0 GPIO0"; table 2.3 |
| 22 | TXD | io | figure 2.6 upper right; table 2.2 "22 TXD GPIO1" |

UNVERIFIED: nothing for the pins. Not evaluated: the module schematic (internal pull resistors), and clone modules of other makers.
