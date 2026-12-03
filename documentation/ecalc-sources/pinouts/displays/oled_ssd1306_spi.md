# oled_ssd1306_spi — 0.96 inch SSD1306 OLED module, SPI (7-pin) / 0,96-Zoll-OLED-Modul mit SSD1306, SPI (7-polig)

Kind: cross-checked reproductions (LCDWiki, the wiki of the module maker QDtech: wiki page and schematic; Last Minute Engineers figure; components101 pin table) plus the chip maker's datasheet (Solomon Systech SSD1306) for the signals and levels
Pins: 7; types: power 1, ground 1, signal 3, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | VCC | Supply, 3.3 to 5 V (vendor data) | Versorgung, 3,3 bis 5 V (Anbieterangabe) | power |
| 3 | D0 | SPI clock (SCLK); SCL in I2C mode | SPI-Takt (SCLK); SCL im I2C-Betrieb | data |
| 4 | D1 | SPI data into the display (SDIN, MOSI); SDA in I2C mode | SPI-Daten in das Display (SDIN, MOSI); SDA im I2C-Betrieb | data |
| 5 | RES | Reset, active low | Reset, aktiv low | signal |
| 6 | DC | Data/command select: low = command, high = data (unused in 3-wire SPI) | Daten/Befehl-Auswahl: low = Befehl, high = Daten (bei 3-Draht-SPI unbenutzt) | signal |
| 7 | CS | Chip select, active low | Chip-Select, aktiv low | signal |

The board prints names only; 1 to 7 are LCDWiki's numbers (interface definition, P1 "Header 7" of the schematic) and the numbers of the figure of Last Minute Engineers.

## View
Written for the module seen from the front (display facing you), header at the top edge: GND, VCC, D0, D1, RES, DC, CS from left to right. `drawn: plug`; the mirror image is the back of the module.

Basis: Last Minute Engineers, figure "SPI OLED Display Pinout": front view of the blue board, seven pads at the top with the silkscreen GND, VCC, D0, D1, RES, DC, CS from left to right, numbered 1 to 7. LCDWiki's interface table and schematic give the same numbers; LCDWiki's own pin pictures (MSP096X-001.png, MSP096X-002.png) were not opened.

## Sources
1. LCDWiki (wiki of the module maker QDtech), "0.96inch SPI OLED Module": https://www.lcdwiki.com/0.96inch_SPI_OLED_Module — product parameters (SSD1306, 128x64, 3-line SPI, 4-line SPI or IIC, 3.3V to 5V, "compatible with 3.3V and 5V logic levels, no level shifting chip required"), interface definition 1 GND, 2 VCC, 3 D0, 4 D1, 5 RES, 6 DC, 7 CS, bus mode selection with 4.7K resistors. Schematic https://www.lcdwiki.com/res/MSP096X/0.96inch_OLED_SPI_schematic.pdf (dated 2019-09-11, text layer read): P1 "Header 7" 1 GND, 2 VCC, 3 D0, 4 D1, 5 RESET, 6 DC, 7 CS; XC6206 from VCC to VCC3.3; table "R3R4 4-wire SPI, R2R3 3-wire SPI, R1R4R6R7R8 IIC". Accessed 2026-11-29.
2. Last Minute Engineers, "Interface OLED Graphic Display Module with Arduino": https://lastminuteengineers.com/oled-display-arduino-tutorial/ — SPI module pins GND, VCC, D0 / CLK, D1 / MOSI, RES, DC, CS; figure https://lastminuteengineers.com/wp-content/uploads/arduino/SPI-OLED-Display-Pinout.png (image read). Accessed 2026-11-29.
3. components101, "SSD1306 OLED Display": https://components101.com/displays/oled-display-ssd1306 — pin configuration 1 Ground, 2 Supply (Vdd, Vcc, 5V), 3 SCK (D0, SCL, CLK), 4 SDA (D1, MOSI), 5 RES (RST, RESET), 6 DC (A0), 7 Chip Select (CS). Page text read. Accessed 2026-11-29.
4. Solomon Systech, "SSD1306 Advance Information", Rev 1.1, April 2008, copy hosted by Adafruit: https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf — section 8.1.3 (4-wire SPI: "D0 acts as SCLK, D1 acts as SDIN"; "SDIN is shifted into an 8-bit shift register on every rising edge of SCLK in the order of D7, D6, ... D0"), section 8.1.4 (3-wire SPI without D/C#), section 8.1.5 (I2C: D/C# acts as SA0), pin description (D/C# low = command; CS# active low), section 2 (VDD 1.65 to 3.3 V), Table 11-1 (input voltage VSS-0.3 to VDD+0.3 V). Accessed 2026-11-29.

## Cross-check
- Pin order GND, VCC, D0, D1, RES, DC, CS: LCDWiki (table and schematic), the figure of Last Minute Engineers and the components101 table agree.
- Signal meaning: LCDWiki's table (DC high = data, low = command; CS and RES active low) agrees with Solomon's datasheet.
- Logic level: the same conflict as in `oled_ssd1306_i2c`: LCDWiki says 5 V logic is fine, Solomon's Table 11-1 limits the inputs to VDD + 0.3 V. Both are in the notes.

## Choices
- `rows` with one row of 7, `outline: rect`, `contact: square`, `drawn: plug`, front view, numbers 1 to 7.
- D0 and D1 are `data`; RES, DC and CS are `signal`.
- The I2C and 3-wire options are described in the notes and in the function texts of D0, D1 and DC; they are not variants because the pins are the same.
- Not covered: any 7-pin board with another pin order, 1.3 inch SH1106 SPI modules, Adafruit's and Waveshare's boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | GND | ground | LCDWiki 0.96inch SPI OLED Module interface definition 1 = GND, schematic Header 7 pin 1 = GND; Last Minute Engineers SPI pinout figure, pin 1 GND |
| 3 | D0 | data | LCDWiki interface definition 3 = D0 (clock), schematic pin 3 = D0; Last Minute Engineers figure, pin 3 D0 / CLK; Solomon SSD1306 Rev 1.1 section 8.1.3, D0 acts as SCLK |
| 4 | D1 | data | LCDWiki interface definition 4 = D1 (data), schematic pin 4 = D1; Last Minute Engineers figure, pin 4 D1 / MOSI; Solomon: D1 acts as SDIN |
| 5 | RES | signal | LCDWiki interface definition 5 = RES, schematic pin 5 = RESET; Last Minute Engineers figure, pin 5 RES |
| 6 | DC | signal | LCDWiki interface definition 6 = DC (high data, low command), schematic pin 6 = DC; Last Minute Engineers figure, pin 6 DC |
| 7 | CS | signal | LCDWiki interface definition 7 = CS, schematic pin 7 = CS; Last Minute Engineers figure, pin 7 CS; components101 pin 7 Chip Select |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| controller | SSD1306 |  | LCDWiki 0.96inch SPI OLED Module page, Driver IC SSD1306 |
| resolution | 128 × 64 |  | LCDWiki 0.96inch SPI OLED Module page, Resolution 128*64 (Pixel) |
| size | 0.96 inch |  | LCDWiki 0.96inch SPI OLED Module page, Screen Size 0.96 (inch) |
| interface | 4-wire SPI |  | LCDWiki 0.96inch SPI OLED Module page, Module Interface and bus mode resistors R1 to R8 |
| colour | White, blue, or yellow and blue (monochrome) |  | LCDWiki 0.96inch SPI OLED Module page, Display Color White, blue, yellow and blue (MSP096W, B, Y) |
| vsupply | min 3.3 V, max 5 V | module with regulator | LCDWiki 0.96inch SPI OLED Module page, Operating Voltage 3.3V ~ 5V; schematic XC6206 |
| vsupply | min 1.65 V, max 3.3 V | SSD1306 chip alone, logic supply VDD | Solomon SSD1306 Rev 1.1 section 2, VDD = 1.65 V to 3.3 V for IC logic |
| top | min -20 °C, max 60 °C |  | LCDWiki 0.96inch SPI OLED Module page, Operating Temperature -20℃~60℃ |

UNVERIFIED: whether 7-pin boards with another pin order are on sale was not checked; whether a given clone has a regulator and the mode resistors in the positions LCDWiki names; LCDWiki's own pin pictures were not opened (the view rests on the figure of Last Minute Engineers).
