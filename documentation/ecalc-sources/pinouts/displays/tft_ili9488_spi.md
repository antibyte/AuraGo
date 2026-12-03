# tft_ili9488_spi — ILI9488 SPI TFT 3.5" (14-pin) / ILI9488 SPI TFT 3.5" (14-polig)

Kind: maker documents of the module maker (LCDWiki / QDtech MSP3520 wiki page, manual and schematic) plus the controller maker's datasheet (Ilitek ILI9488) for the signals, the SPI colour formats and the limits
Pins: 18; types: power 1, ground 1, signal 7, data 9

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VCC | Supply, 3.3 to 5 V (vendor data) | Versorgung, 3,3 bis 5 V (Anbieterangabe) | power |
| 2 | GND | Ground | Masse | ground |
| 3 | CS | Display chip select, active low | Chip-Select des Displays, aktiv low | signal |
| 4 | RESET | Display reset, active low | Reset des Displays, aktiv low | signal |
| 5 | DC | Data/command select (also printed DC/RS): low = command, high = data | Daten/Befehl-Auswahl (auch DC/RS beschriftet): low = Befehl, high = Daten | signal |
| 6 | SDI(MOSI) | SPI data into the display | SPI-Daten in das Display | data |
| 7 | SCK | SPI clock of the display | SPI-Takt des Displays | data |
| 8 | LED | Backlight control: high = on | Steuerung der Hintergrundbeleuchtung: high = an | signal |
| 9 | SDO(MISO) | SPI data out of the display; may stay open if nothing is read | SPI-Daten aus dem Display; darf offen bleiben, wenn nichts gelesen wird | data |
| 10 | T_CLK | Touch controller SPI clock | SPI-Takt des Touch-Controllers | data |
| 11 | T_CS | Touch controller chip select, active low | Chip-Select des Touch-Controllers, aktiv low | signal |
| 12 | T_DIN | Touch controller SPI data in | SPI-Dateneingang des Touch-Controllers | data |
| 13 | T_DO | Touch controller SPI data out | SPI-Datenausgang des Touch-Controllers | data |
| 14 | T_IRQ | Touch interrupt output, low while touched | Touch-Interrupt-Ausgang, low bei Berührung | signal |
| SD_CS | SD_CS | SD card chip select (pad with the square outline) | Chip-Select der SD-Karte (Pad mit quadratischem Umriss) | signal |
| SD_MOSI | SD_MOSI | SD card SPI data in | SPI-Dateneingang der SD-Karte | data |
| SD_MISO | SD_MISO | SD card SPI data out | SPI-Datenausgang der SD-Karte | data |
| SD_SCK | SD_SCK | SD card SPI clock | SPI-Takt der SD-Karte | data |

## View
Written for the module seen from the back (component side with the SD slot and the printed pin names), header at the left edge, pin 1 (VCC) at the bottom and pin 14 (T_IRQ) at the top, the four SD pads at the right edge. `board` shape with `left` 14 to 1 and `right` as in item tft_ili9341_spi. Basis: LCDWiki MSP3520 user manual page 3 "Pin silkscreen picture" (rendered and read: red board, T_IRQ ... VCC from top to bottom at the left, SD_SCK, SD_MISO, SD_MOSI, SD_CS at the right, SD slot in the middle).

## Sources
1. LCDWiki (QDtech), "3.5inch SPI Module ILI9488 SKU:MSP3520": https://www.lcdwiki.com/3.5inch_SPI_Module_ILI9488_SKU:MSP3520 — wiki page of 21 August 2025: parameters (ILI9488, 480*320, 4-wire SPI, module PCB 56.34x98 mm, -20 to 60 °C, VCC 3.3V~5V, logic IO port voltage 3.3V(TTL), power 0.62 W, RGB 65K) and the interface definition 1 VCC ... 14 T_IRQ. Page text read. Accessed 2026-12-03.
2. LCDWiki, "3.5inch SPI Module MSP3520 User Manual", CR2018-MI3128 Rev1.0: https://www.lcdwiki.com/res/MSP3520/3.5inch_SPI_Module_MSP3520_User_Manual_EN.pdf — pages 2 to 4 (parameters, pin silkscreen picture, pin table, hardware configuration). Pages rendered and read. Accessed 2026-12-03.
3. LCDWiki, schematic of the 3.5 inch SPI module, 2018-08-06: https://www.lcdwiki.com/res/MSP3520/3.5%E5%AF%B8SPI%E6%A8%A1%E5%9D%97%E5%8E%9F%E7%90%86%E5%9B%BE.pdf — XC6206 regulator with bridge J1 ("external VCC 5 V: J1 open, 3.3 V: J1 closed"), 1 kΩ in series with SD_CS, SD_MOSI and SD_CLK, XPT2046, backlight transistor S8050 with 5.6 Ω, header J2 of 14 pins and J4 of 4 pins. Page text read. Accessed 2026-12-03.
4. LCDWiki, "4.0inch SPI Module MSP4020 & MSP4021 User Manual", CR2019-MI5027 Rev1.0: https://www.lcdwiki.com/res/MSP4021/4.0inch_SPI_Module_MSP4020&MSP4021_User_Manual_EN.pdf — page 3 (DC/RS: high level data, low level command). Accessed 2026-12-03.
5. Ilitek (ILI Technology), "ILI9488 a-Si TFT LCD Single Chip Driver 320RGB x 480 Resolution and 16.7M-color", Version 100 (copy hosted by LCDWiki): https://www.lcdwiki.com/res/MSP3520/ILI9488%20Data%20Sheet.pdf — page 17 (features: IOVCC = 1.65 to 3.3 V, VCI = 2.5 to 3.3 V), page 26 (power pins), page 43 (DBI Type C serial interface, 3-line and 4-line SPI), pages 119 to 122 (SPI data for 3-bit/pixel and 18-bit/pixel only), page 322 (absolute maximum ratings: VCI and IOVCC -0.3 to +3.3 V). Text layer read. Accessed 2026-12-03.

## Cross-check
- The 14-pin assignment of LCDWiki's MSP3520 is the same as for the ILI9341 module (item tft_ili9341_spi) and the 4.0 inch MSP4020/4021 (item tft_st7796_spi, resistive variant).
- DC polarity: Ilitek (4-line SPI, D/CX low = command) agrees with LCDWiki's MSP4020 manual; LCDWiki's MSP3520 table says the reverse, as for the ILI9341 pages (see tft_ili9341_spi).
- Colour: LCDWiki states RGB 65K; the ILI9488 datasheet allows only 3-bit and 18-bit pixels over 3-line and 4-line SPI.
- Logic level: LCDWiki 3.3 V (TTL); Ilitek limits IOVCC to 3.3 V.

## Choices
- Board shape copied from tft_ili9341_spi (14 pins at the left, four SD pads at the right edge), `connector: none`, no views (a board has one fixed view).
- Pin names as in the LCDWiki table (SDI(MOSI), SDO(MISO), T_CLK ...), DC named DC with RS in the function text.
- The chip limits are given as vsupply specs with chip conditions (VCI, IOVCC); the module range 3.3 to 5 V has its own condition.

## Specs
Values are quoted as in the maker document; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| controller | ILI9488 |  | LCDWiki MSP3520 user manual page 2, Driver IC ILI9488 |
| resolution | 480 × 320 |  | LCDWiki MSP3520 user manual page 2, Resolution 480*320; Ilitek ILI9488 page 17, 320 (RGB) x 480 |
| size | 3.5 inch |  | LCDWiki MSP3520 user manual page 2, Screen Size 3.5 (inch) |
| interface | 4-wire SPI |  | LCDWiki MSP3520 user manual page 2, Module Interface 4-wire SPI interface; page 3 and 4 pin table |
| touch | Resistive (XPT2046) on MSP3520, none on MSP3521 |  | LCDWiki MSP3520 user manual page 2, SKU: have touch screen MSP3520, no touch screen MSP3521; schematic U2 XPT2046 |
| colour | RGB 65K colours (LCDWiki); over SPI the ILI9488 takes 18 bit per pixel (262K) |  | LCDWiki MSP3520 user manual page 2, Display Color RGB 65K color; Ilitek ILI9488 pages 119 to 122, SPI data for 3-bit and 18-bit/pixel |
| vsupply | min 3.3 V, max 5 V | VCC, module with regulator | LCDWiki MSP3520 user manual page 3, 1 VCC LCD power supply is positive (3.3V~5V); schematic U1 XC6206, J1 |
| vio | typ 3.3 V | logic I/O level (TTL) | LCDWiki wiki page MSP3520, Logic IO port voltage 3.3V(TTL) |
| vsupply | min 2.5 V, max 3.3 V | ILI9488 chip alone, analog supply VCI | Ilitek ILI9488 page 17 (VCI = 2.5 to 3.3V) and page 26 pin description |
| vsupply | min 1.65 V, max 3.3 V | ILI9488 chip alone, I/O supply IOVCC | Ilitek ILI9488 page 17 (IOVCC = 1.65 to 3.3V) and page 26 pin description |
| pcons | typ 0.62 W |  | LCDWiki MSP3520 user manual page 3, Power Consumption 0.62w |
| top | min -20 °C, max 60 °C |  | LCDWiki MSP3520 user manual page 3, Operating Temperature -20℃~60℃ |

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| - | 1 | VCC | power | LCDWiki MSP3520 user manual page 3, 1 = VCC LCD power supply is positive (3.3V~5V), and the pin silkscreen picture (VCC at the bottom of the left header) |
| - | 5 | DC | signal | LCDWiki MSP3520 user manual page 3, 5 = DC/RS LCD register / data selection control signal |
| - | 6 | SDI(MOSI) | data | LCDWiki MSP3520 user manual page 3, 6 = SDI(MOSI) LCD SPI bus write data signal |
| - | 9 | SDO(MISO) | data | LCDWiki MSP3520 user manual page 3, 9 = SDO(MISO) (can not be connected if not needed) |
| - | 11 | T_CS | signal | LCDWiki MSP3520 user manual page 4, 11 = T_CS touch screen chip select |
| - | 14 | T_IRQ | signal | LCDWiki MSP3520 user manual page 4, 14 = T_IRQ touch screen interrupt detection pin |
| - | SD_CS | SD_CS | signal | LCDWiki MSP3520 schematic: SD_CS with 1K in series; pin silkscreen picture, pad SD_CS (square) |

UNVERIFIED: the module's behaviour with RGB565 data (the datasheet says it is not supported over SPI; modules with a different driver chip behind the same silkscreen were not checked); clones with other board revisions.
