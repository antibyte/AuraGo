# tft_st7796_spi — ST7796 SPI TFT 3.5" / 4.0" (14-pin) / ST7796 SPI TFT 3.5" / 4.0" (14-polig)

Kind: maker documents of the module maker (LCDWiki / QDtech: MSP4020/MSP4021 and MSP3525/MSP3526 wiki pages, manuals, schematics) plus the controller maker's datasheet (Sitronix ST7796S)
Pins (resistive_14p): 14; types: power 1, ground 1, signal 6, data 6
Pins (capacitive_14p): 14; types: power 1, ground 1, signal 7, data 5

## Pins

Variant `resistive_14p` (4.0" MSP4020/MSP4021, resistive touch (XPT2046)):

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

Variant `capacitive_14p` (3.5" IPS MSP3525/MSP3526, capacitive touch (FT6336U)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VCC | Supply, 3.3 to 5 V; LCDWiki recommends 5 V (at 3.3 V the on-board 3.3 V rail drops and the backlight dims) | Versorgung, 3,3 bis 5 V; LCDWiki empfiehlt 5 V (bei 3,3 V sinkt die 3,3-V-Schiene der Platine und die Beleuchtung wird dunkler) | power |
| 2 | GND | Ground | Masse | ground |
| 3 | LCD_CS | Display chip select, active low | Chip-Select des Displays, aktiv low | signal |
| 4 | LCD_RST | Display reset, active low | Reset des Displays, aktiv low | signal |
| 5 | LCD_RS | Data/command select: low = command, high = data | Daten/Befehl-Auswahl: low = Befehl, high = Daten | signal |
| 6 | SDI(MOSI) | SPI data into the display and the SD card (shared) | SPI-Daten in das Display und die SD-Karte (gemeinsam) | data |
| 7 | SCK | SPI clock of the display and the SD card (shared) | SPI-Takt von Display und SD-Karte (gemeinsam) | data |
| 8 | LED | Backlight control (may stay open if not switched, the board pulls it up) | Steuerung der Hintergrundbeleuchtung (darf offen bleiben, wenn nicht geschaltet) | signal |
| 9 | SDO(MISO) | SPI data out of the display and the SD card (shared) | SPI-Daten aus Display und SD-Karte (gemeinsam) | data |
| 10 | CTP_SCL | Capacitive touch I2C clock (modules without touch: not connected) | I2C-Takt des kapazitiven Touch (Module ohne Touch: nicht angeschlossen) | data |
| 11 | CTP_RST | Capacitive touch reset, active low | Reset des kapazitiven Touch, aktiv low | signal |
| 12 | CTP_SDA | Capacitive touch I2C data | I2C-Daten des kapazitiven Touch | data |
| 13 | CTP_INT | Capacitive touch interrupt, low while touched | Interrupt des kapazitiven Touch, low bei Berührung | signal |
| 14 | SD_CS | SD card chip select, active low (may stay open without the SD function) | Chip-Select der SD-Karte, aktiv low (darf ohne SD-Funktion offen bleiben) | signal |

## View
Written for the module seen from the back (component side), header at the left edge, pin 1 (VCC) at the bottom and pin 14 at the top. `board` shape with `left` 14 to 1 only. Basis: LCDWiki MSP4021 manual page 3 "Picture1. Pin silkscreen picture" (red board, T_IRQ at the top, VCC at the bottom of the left header, four SD pads at the right) and MSP3525 manual page 4 (black board, silkscreen SD_CS at the top to VCC at the bottom of the left header, micro SD slot in the middle, 14-pin FPC socket at the right, touch flex at the top); both rendered and read.

## Sources
1. LCDWiki (QDtech), "4.0inch SPI Module ST7796": https://www.lcdwiki.com/4.0inch_SPI_Module_ST7796 — wiki page of 3 September 2025: parameters (MSP4021 with touch, MSP4020 without, ST7796S, 480*320, module PCB 61.74x108.04 mm, resistive touch XPT2046, VCC 3.3V~5V, power 0.78 W with and 0.93 W without touch) and the interface definition 1 VCC ... 14 T_IRQ (DC/RS: high level command per the page, the manual says data). Page text read. Accessed 2026-12-03.
2. LCDWiki, "4.0inch SPI Module MSP4020 & MSP4021 User Manual", CR2019-MI5027 Rev1.0: https://www.lcdwiki.com/res/MSP4021/4.0inch_SPI_Module_MSP4020&MSP4021_User_Manual_EN.pdf — pages 2 and 3 (parameters: -10 to 60 °C, 3.3V / 5V; pin silkscreen picture; pins 1 to 7). Pages rendered and read. Schematic: https://www.lcdwiki.com/res/MSP4021/4.0inch_SPI_Schematic.pdf (2019-09-27, same as the MSP3520 schematic: XC6206 with J1, XPT2046, SD with 1 kΩ). Accessed 2026-12-03.
3. LCDWiki, "3.5inch IPS SPI Module ST7796": https://www.lcdwiki.com/3.5inch_IPS_SPI_Module_ST7796 — wiki page of 19 May 2025: IPS, 320xRGBx480, driver IC listed as ST7796U, on-board level conversion circuit (compatible with 5V and 3.3V MCU), capacitive touch FT6336U over I2C, working voltage 5.0 V, backlight current 95 mA, 0.5 W, operation temperature -30 to 80 °C, pin definition 1 VCC ... 14 SD_CS, 14-pin header and 14-pin FPC. Page text read. Accessed 2026-12-03.
4. LCDWiki, "3.5inch SPI module MSP3525_MSP3526 User Manual", CR2023-MI2418: https://www.lcdwiki.com/res/MSP3525_MSP3526/3.5inch_SPI_Module_MSP3525_MSP3526_User_Manual_EN.pdf — page 4 and 5 (interface description, pin table and picture of the back), page 5 (ST7796S controller), page 7 (VCC 5 V or 3.3 V, 5 V recommended), pages 8 to 11 (SD slot, backlight, level conversion circuits). Pages rendered and read. Schematic: https://www.lcdwiki.com/res/MSP3525_MSP3526/3.5inch_SPI_Module_MSP3525_MSP3526_Schematic.pdf (2023/3/27: XC6206, 74LVC245PW, BSS138 stages, header J2/P2 of 14 pins). Accessed 2026-12-03.
5. Sitronix, "ST7796S" datasheet V1.0, 2014/11 (copy hosted by LCDWiki): https://www.lcdwiki.com/res/MSP4021/ST7796S-Sitronix.pdf — page 9 (features: VDDI 1.65 to 3.3 V, VDD 2.5 to 3.3 V, operating temperature -30 to +85 °C). Text layer read. Accessed 2026-12-03.

## Cross-check
- Pins 1 to 9 agree between the two families; pins 10 to 14 differ (resistive: T_CLK, T_CS, T_DIN, T_DO, T_IRQ; capacitive: CTP_SCL, CTP_RST, CTP_SDA, CTP_INT, SD_CS), which is why two variants exist.
- The resistive family's pin table equals the ILI9341 and ILI9488 modules; the capacitive family has an own table.
- Controller name: manuals and datasheet say ST7796S; the 3.5 inch wiki page's parameter table says ST7796U.
- DC/RS: both manuals say high = data, low = command, as Sitronix's D/CX; the 4.0 inch wiki page's table text says the reverse (the manual was followed).

## Choices
- Two variants `resistive_14p` (headline, 4.0 inch) and `capacitive_14p` (3.5 inch IPS) with the same pin numbers 1 to 14.
- Because the variants share one shape and the 3.5 inch board has no SD pads at the other edge, the shape lists the 14 header pins only; the four SD pads of the resistive board are mentioned in the notes.
- The 3.5 inch board's SD chip select at pin 14 is a normal `signal` pin; CTP_SCL and CTP_SDA are `data`, CTP_RST and CTP_INT `signal`.
- Item-level specs are the chip's (resolution, controller) and the chip limits; module values are variant-level.

## Specs
Values are quoted as in the maker document; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| controller | ST7796S |  | LCDWiki MSP4021 user manual page 2, Driver IC ST7796S; MSP3525 user manual page 5, Introduction to ST7796S Controller |
| resolution | 480 × 320 |  | LCDWiki MSP4021 user manual page 2, Resolution 480*320; LCDWiki wiki page MSP3525, 320xRGBx480 |
| interface | 4-wire SPI |  | LCDWiki MSP4021 user manual page 2 and MSP3525 wiki page, 4-wire SPI interface |
| colour | RGB 65K colours (LCDWiki); the ST7796S supports 262K and 16.7M |  | LCDWiki MSP4021 user manual page 2, Display Color RGB 65K color; MSP3525 user manual page 5 |
| vsupply | min 2.5 V, max 3.3 V | ST7796S chip alone, VDD | Sitronix ST7796S V1.0 page 9, Voltage for Digital Circuit (VDD to DGND): 2.5V ~ 3.3V |
| vsupply | min 1.65 V, max 3.3 V | ST7796S chip alone, I/O supply VDDI | Sitronix ST7796S V1.0 page 9, I/O Voltage (VDDI to DGND): 1.65V ~ 3.3V |
| resistive_14p: size | 4.0 inch |  | LCDWiki MSP4021 user manual page 2, Screen Size 4.0 (inch) |
| resistive_14p: touch | Resistive (XPT2046) on MSP4021, none on MSP4020 |  | LCDWiki MSP4021 user manual pages 2 and 3, SKU, Touch IC XPT2046 |
| resistive_14p: vsupply | min 3.3 V, max 5 V | VCC, module with regulator | LCDWiki MSP4021 user manual page 3, Operating Voltage 3.3V / 5V; schematic U1 XC6206 |
| resistive_14p: pcons | typ 0.78 W | with touch (MSP4021) | LCDWiki 4.0inch SPI Module wiki page, Power Consumption 0.78W(have touch) |
| resistive_14p: pcons | typ 0.93 W | without touch (MSP4020) | LCDWiki 4.0inch SPI Module wiki page, 0.93W(no touch) |
| resistive_14p: top | min -10 °C, max 60 °C |  | LCDWiki MSP4021 user manual page 3, Operating Temperature -10℃~60℃ |
| capacitive_14p: size | 3.5 inch (IPS) |  | LCDWiki 3.5inch IPS SPI Module wiki page, Screen Size 3.5 inch, Screen Type IPS |
| capacitive_14p: touch | Capacitive (FT6336U, I²C) on MSP3526, none on MSP3525 |  | LCDWiki 3.5inch IPS SPI Module wiki page, Touch Screen Parameters; SKU |
| capacitive_14p: vsupply | min 3.3 V, typ 5 V, max 5 V | VCC, 5 V recommended | LCDWiki MSP3525/MSP3526 user manual page 7, 4.2: VCC can be connected to 5V or 3.3V, recommended 5V; wiki page Working Voltage 5.0 V |
| capacitive_14p: vio | min 3.3 V, max 5 V | on-board level conversion | LCDWiki 3.5inch IPS SPI Module wiki page, On board level conversion circuit, compatible with 5V and 3.3V MCU; schematic 74LVC245PW |
| capacitive_14p: ibl | typ 95 mA |  | LCDWiki 3.5inch IPS SPI Module wiki page, Backlight Current 95 mA |
| capacitive_14p: pcons | typ 0.5 W |  | LCDWiki 3.5inch IPS SPI Module wiki page, Power 0.5 W |
| capacitive_14p: top | min -30 °C, max 80 °C | LCD panel | LCDWiki 3.5inch IPS SPI Module wiki page, LCD Parameters, Operation Temperature -30 ~ 80 °C |

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| resistive_14p | 1 | VCC | power | LCDWiki MSP4021 user manual page 3, 1 = VCC LCD power supply is positive (3.3V~5V), and the pin silkscreen picture |
| resistive_14p | 5 | DC | signal | LCDWiki MSP4021 user manual page 3, 5 = DC/RS (high level: data, low level: command) |
| resistive_14p | 6 | SDI(MOSI) | data | LCDWiki MSP4021 user manual page 3, 6 = SDI(MOSI) |
| resistive_14p | 8 | LED | signal | LCDWiki MSP4021 user manual page 3, 8 = LED backlight control |
| resistive_14p | 11 | T_CS | signal | LCDWiki 4.0inch SPI Module wiki page, 11 = T_CS touch screen chip select |
| resistive_14p | 14 | T_IRQ | signal | LCDWiki 4.0inch SPI Module wiki page, 14 = T_IRQ touch screen interrupt |
| capacitive_14p | 1 | VCC | power | LCDWiki MSP3525/MSP3526 user manual page 4, 1 = VCC LCD power positive, and the module picture (VCC at the bottom of the left header) |
| capacitive_14p | 3 | LCD_CS | signal | LCDWiki MSP3525/MSP3526 user manual page 4, 3 = LCD_CS low level active |
| capacitive_14p | 5 | LCD_RS | signal | LCDWiki MSP3525/MSP3526 user manual page 4, 5 = LCD_RS (high level: data, low level: command) |
| capacitive_14p | 10 | CTP_SCL | data | LCDWiki MSP3525/MSP3526 user manual page 4, 10 = CTP_SCL capacitive touch IIC clock |
| capacitive_14p | 12 | CTP_SDA | data | LCDWiki MSP3525/MSP3526 user manual page 4, 12 = CTP_SDA |
| capacitive_14p | 14 | SD_CS | signal | LCDWiki MSP3525/MSP3526 user manual page 5, 14 = SD_CS SD card selection, low level active |

UNVERIFIED: whether other makers' ST7796 modules (3.5, 4.0 inch) use these pin orders; the SD pad pinout of the resistive board (not read in the manual, only the schematic's four SD nets); the logic-level tolerance of the resistive module (LCDWiki's 4.0 inch page does not state it; it uses the same schematic as the MSP3520, which does not level-shift).
