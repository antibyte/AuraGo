# tft_ili9341_spi — 2.4 / 2.8 / 3.2 inch ILI9341 SPI TFT module with optional touch (14-pin header and SD pads) / ILI9341-SPI-TFT-Modul 2,4 / 2,8 / 3,2 Zoll mit optionalem Touch (14-polige Stiftleiste und SD-Pads)

Kind: cross-checked reproductions (LCDWiki, the wiki of the module maker QDtech: wiki pages, user manual, schematic; AZ-Delivery datasheet; PJRC product page) plus the chip maker's datasheet (Ilitek ILI9341) for the signals and levels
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

The board prints names only. 1 to 14 are LCDWiki's numbers (interface definition and "Header 14" of the schematic); the SD pads have no numbers in the table and are named by their silkscreen.

## View
Written for the module seen from the back (component side: SD card slot, XPT2046, the printed pin names) with the 14-pin header at the left edge, as in LCDWiki's "Pin silkscreen picture": from top to bottom T_IRQ (14), T_DO, T_DIN, T_CS, T_CLK, SDO(MISO), LED, SCK, SDI(MOSI), DC, RESET, CS, GND, VCC (1). The four SD pads are at the right edge, from top to bottom SD_SCK, SD_MISO, SD_MOSI, SD_CS, opposite pins 9 to 6. Shape `board` with `connector: none` (pads on two edges of one board), with the `left` and `right` lists; its view is the component side by definition. Seen from the display side the board is mirrored (header at the right).

Basis:
- LCDWiki user manual, page 3 "Pin silkscreen picture": the back of the board ("2.8 TFT SPI 240X320 V1.1") in exactly this orientation, header at the left with T_IRQ at the top and VCC at the bottom, the pads SD_SCK, SD_MISO, SD_MOSI, SD_CS at the right from top to bottom, level with SDO(MISO), LED, SCK and SDI(MOSI).
- AZ-Delivery datasheet, page 3 "Pin Definition": photo of the back of the board ("V1.2") turned by 90 degrees, header at the top with VCC at the left and T_IRQ at the right, the pads SD_CS (square), SD_MOSI, SD_MISO, SD_SCK at the bottom below pins 6 to 9. Turned so that the header is at the left it is the LCDWiki picture.

## Sources
1. LCDWiki (wiki of the module maker QDtech), "2.8inch SPI Module ILI9341 SKU:MSP2807": http://www.lcdwiki.com/2.8inch_SPI_Module_ILI9341_SKU:MSP2807 — product parameters (ILI9341, 4-wire SPI, VCC 3.3V~5V, logic IO port voltage 3.3V(TTL)), interface definition 1 VCC ... 14 T_IRQ. User manual CR2018-MI3028 Rev1.0: https://www.lcdwiki.com/res/MSP2807/2.8inch_SPI_Module_MSP2807_User_Manual_EN.pdf (page 3 rendered and read: pin silkscreen picture and pin table; page 4: "When DCX is low, the command is written. When it is high, the data is written."). Schematic https://www.lcdwiki.com/res/MSP2807/MSP2807-2.8-SPI.pdf (dated 2019-06-15, text layer read): "Header 14" 1 VCC, 2 GND, 3 TFT_CS, 4 TFT_RESET, 5 TFT_RS, 6 TFT_SDI, 7 TFT_SCK, 8 TFT_BL, 9 TFT_SDO, 10 TP_CLK, 11 TP_CS, 12 TP_DIN, 13 TP_OUT, 14 TP_IRQ; "Header 4" 1 SD_CS, 2 SD_MOSI, 3 SD_MISO, 4 SD_CLK; XC6206 from VCC to VCC3.3 and the 0R bridge J1; XPT2046; S8050 transistor on TFT_BL; 1K in SD_CS, SD_MOSI and SD_CLK. Accessed 2026-11-29.
2. LCDWiki, "2.4inch SPI Module ILI9341 SKU:MSP2402" (http://www.lcdwiki.com/2.4inch_SPI_Module_ILI9341_SKU:MSP2402) and "3.2inch SPI Module ILI9341 SKU:MSP3218" (http://www.lcdwiki.com/3.2inch_SPI_Module_ILI9341_SKU:MSP3218) — the same interface definition 1 VCC ... 14 T_IRQ, VCC 3.3V~5V, logic 3.3V(TTL). Accessed 2026-11-29.
3. AZ-Delivery, "2.8 inch TFT Touch Display 240 x 320" datasheet (no date): https://cdn.shopify.com/s/files/1/1509/1638/files/2_8_TFTtouchDisplay_datasheet.pdf — page 2 (ILI9341, resistive touch, XPT2046, operating voltage 3.3V - 5V, IO logic voltage 3.3V), page 3 (photo "Pin Definition", rendered and read), page 4 (pin descriptions, SD card pins SD_CS, SD_MOSI, SD_MISO, SD_SCK). Accessed 2026-11-29.
4. PJRC, "Color 320x240 TFT Touchscreen, ILI9341 Controller Chip": https://www.pjrc.com/store/display_ili9341_touch.html — connection table in the order VCC, GND, CS, RESET, D/C, SDI (MOSI), SCK, LED, SDO (MISO), T_CLK, T_CS, T_DIN, T_DO, T_IRQ; VCC "Power: 3.6 to 5.5 volts"; LED to VIN, "Use 100 ohm resistor"; "Caution: Use only 3.3V signals with this display. CS, D/C, SDI, SCK, T_CLK, T_CS, T_DIN are NOT 5 volt tolerant."; touch pins on the same SPI pins as the display; "We do not recommend using the SD card socket on this display." Page text read. Accessed 2026-11-29.
5. ILI Technology Corp., "ILI9341 a-Si TFT LCD Single Chip Driver 240RGBx320 Resolution and 262K color, Specification", Version V1.11, copy hosted by Adafruit: https://cdn-shop.adafruit.com/datasheets/ILI9341.pdf — features (VDDI = 1.65V ~ 3.3V), pin descriptions (CSX low enable; D/CX: "When DCX = '1', data is selected"; RESX active low), section 18.1 (logic input voltage range -0.3 ~ VDDI + 0.3 V). Text layer read. Accessed 2026-11-29.

## Cross-check
- Pin order 1 to 14: LCDWiki (three module sizes, manual picture, schematic), AZ-Delivery (photo) and PJRC (table) agree.
- SD pads: LCDWiki's picture and schematic and AZ-Delivery's photo agree on SD_CS, SD_MOSI, SD_MISO, SD_SCK (LCDWiki's schematic calls the last one SD_CLK).
- SD series resistors: LCDWiki's schematic has 1 kΩ (R1, R2, R3) in SD_CS, SD_MOSI and SD_CLK only; SD_MISO goes straight from the pad to DAT0 of the slot. Both board photos show three resistors R1 to R3 beside the slot. The notes said "through 1 kΩ series resistors" for all four pads until the review of 2026-11-29.
- DC polarity: LCDWiki's wiki table and AZ-Delivery's table say "high level: register, low level: data". Ilitek's datasheet and LCDWiki's own manual (page 4) say low = command, high = data. Ilitek was followed and the notes name the conflict.
- Supply: LCDWiki and AZ-Delivery 3.3 to 5 V; PJRC 3.6 to 5.5 V; LCDWiki's manual table says operating voltage 5V. The pin text gives 3.3 to 5 V as vendor data.
- LED pin: LCDWiki says a control input (high = on, 3.3 V for always on) and its schematic has a transistor; PJRC feeds LED from VIN through 100 Ω. Both are in the notes.

## Choices
- Shape `board` with `connector: none`: the 14-pin header on the `left` list and the four SD pads on the `right` list, padded with gaps so that they sit opposite pins 9 to 6 as in both pictures. `left` and `right` were chosen instead of `top` and `bottom` because the drawing makes every pad as wide as the longest pin number (SD_MOSI), which would overlap on a horizontal edge. A `rows` shape would draw the SD pads as a second row of the same connector.
- The view is the back of the module because the pin names are printed there; the notes say that the display side is mirrored.
- Chip selects, RESET, DC, LED and T_IRQ are `signal`; SPI clock and data lines are `data`.
- Names follow the silkscreen; pin 5 is named DC (AZ-Delivery photo), LCDWiki's table calls it DC/RS.
- Not covered: the modules with a capacitive touch panel, parallel (8/16-bit) ILI9341 modules and Arduino shields, Adafruit's and Waveshare's ILI9341 boards (other layouts).

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | VCC | power | LCDWiki MSP2807 interface definition 1 = VCC, schematic Header 14 pin 1 = VCC, manual page 3 picture: lowest pin VCC; AZ-Delivery datasheet page 3 photo, VCC at the end of the header |
| 3 | CS | signal | LCDWiki interface definition 3 = CS, low level enable; schematic pin 3 = TFT_CS; AZ-Delivery photo CS; Ilitek ILI9341 V1.11 CSX low enable |
| 5 | DC | signal | LCDWiki interface definition 5 = DC/RS, schematic pin 5 = TFT_RS; AZ-Delivery photo DC; Ilitek: DCX = 1 selects data |
| 8 | LED | signal | LCDWiki interface definition 8 = LED backlight control, schematic pin 8 = TFT_BL; AZ-Delivery photo LED; PJRC table LED |
| 9 | SDO(MISO) | data | LCDWiki interface definition 9 = SDO(MISO), schematic pin 9 = TFT_SDO; AZ-Delivery photo SDO(MISO) |
| 14 | T_IRQ | signal | LCDWiki interface definition 14 = T_IRQ, schematic pin 14 = TP_IRQ, manual page 3 picture: top pin T_IRQ; AZ-Delivery photo, T_IRQ at the other end of the header |
| SD_CS | SD_CS | signal | LCDWiki manual page 3 picture, pad SD_CS, and schematic Header 4 pin 1 = SD_CS; AZ-Delivery page 3 photo, square pad SD_CS |
| SD_SCK | SD_SCK | data | LCDWiki manual page 3 picture, pad SD_SCK (schematic Header 4 pin 4 = SD_CLK); AZ-Delivery page 3 photo SD_SCK |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| controller | ILI9341 |  | LCDWiki MSP2807 wiki page, Driver IC ILI9341 |
| resolution | 320 × 240 |  | LCDWiki MSP2807 wiki page, Resolution 320*240 (Pixel) |
| size | 2.8 inch (2.4 and 3.2 inch modules have the same 14 pins) |  | LCDWiki MSP2807 wiki page, Screen Size 2.8 (inch); MSP2402 and MSP3218 pages |
| interface | 4-wire SPI |  | LCDWiki MSP2807 wiki page, Module Interface 4-wire SPI interface |
| touch | Resistive (XPT2046) on MSP2807, none on MSP2806 |  | LCDWiki MSP2807 wiki page, SKU: have touch screen MSP2807, no touch screen MSP2806 |
| colour | RGB 65K colours |  | LCDWiki MSP2807 wiki page, Display Color RGB 65K color |
| vsupply | min 3.3 V, max 5 V | VCC, module with regulator | LCDWiki MSP2807 wiki page, VCC power voltage 3.3V~5V; AZ-Delivery datasheet page 2: 3.3V - 5V |
| vio | typ 3.3 V | logic I/O level (TTL) | LCDWiki MSP2807 wiki page, Logic IO port voltage 3.3V(TTL); AZ-Delivery datasheet page 2: IO logic voltage 3.3V |
| pcons | typ 0.31 W |  | LCDWiki MSP2807 wiki page, Power Consumption 0.31W |
| top | min -20 °C, max 60 °C |  | LCDWiki MSP2807 wiki page, Operating Temperature -20℃~60℃ |

UNVERIFIED: the layout of other board revisions and clones (LCDWiki shows V1.1, AZ-Delivery V1.2); how the LED pin is wired on a given revision (transistor input or direct to the LEDs); whether the SD slot works on a shared SPI bus; the exact position of the SD pads relative to the header was read off one photo.
