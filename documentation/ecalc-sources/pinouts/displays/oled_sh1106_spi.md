# oled_sh1106_spi — SH1106 OLED 1.3" SPI (7-pin) / SH1106 OLED 1.3" SPI (7-polig)

Kind: maker document of the module maker (LCDWiki / QDtech MSP130X manual in Chinese, wiki page and schematic) plus the chip datasheet (SH1106 V2.3); no second independent module source (UNVERIFIED)
Pins: 7; types: power 1, ground 1, signal 3, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | VCC | Supply, 3.3 to 5 V (vendor data) | Versorgung, 3,3 bis 5 V (Anbieterangabe) | power |
| 3 | CLK | SPI clock (D0 in the schematic); SCL in I2C mode | SPI-Takt (D0 im Schaltplan); SCL im I2C-Betrieb | data |
| 4 | MOSI | SPI data into the display (D1 in the schematic); SDA in I2C mode | SPI-Daten in das Display (D1 im Schaltplan); SDA im I2C-Betrieb | data |
| 5 | RES | Reset, active low | Reset, aktiv low | signal |
| 6 | DC | Data/command select: low = command, high = data | Daten/Befehl-Auswahl: low = Befehl, high = Daten | signal |
| 7 | CS | Chip select, active low | Chip-Select, aktiv low | signal |

## View
Written for the module seen from the front (display facing you), header at the top edge, pins 1 to 7 from left to right (GND first). `drawn: plug`. Basis: the LCDWiki product photographs (File:1.3-OLED-4.jpg, front views of the blue board with the seven pads at the top edge and the silkscreen GND VCC CLK MOSI RES DC CS; the back view shows the yellow 7-pin header and the resistor marks "4W-SPI: R6, IIC: R1 R5"); the manual's pin table 1 GND ... 7 CS (rendered and read).

## Sources
1. LCDWiki (QDtech), "1.3inch SPI OLED Module SH1106 SKU:MSP130X": https://www.lcdwiki.com/1.3inch_SPI_OLED_Module_SH1106_SKU:MSP130X — parameters (SH1106, 128*64, 4-wire SPI interface, module size 33.50x35.40 mm, operating voltage 3.3V~5V, logic IO port voltage 3.3V(TTL), operating temperature -20 to 70 °C, white/blue SKU MSP130W / MSP130B) and the interface definition. Page text read. Accessed 2026-12-03.
2. LCDWiki, "1.3inch SPI OLED Module MSP130X User Manual" (Chinese), CR2018-MI2155 Rev1.0: https://www.lcdwiki.com/res/MSP130W/1.3inch_SPI_OLED_Module_MSP130X_User_Manual_CN.pdf — page 3 (parameters: working temperature -40 to 70 °C, power about 25 mA all on and 1.5 mA all off, pin table 1 GND, 2 VCC, 3 CLK, 4 MOSI, 5 RES, 6 DC, 7 CS), page 4 (hardware configuration: four control pins CS, DC, MOSI, CLK). Pages rendered and read. Accessed 2026-12-03.
3. LCDWiki, "1.3inch SPI OLED Module Schematic" of 2018/9/8: https://www.lcdwiki.com/res/MSP130W/1.3inch_SPI_OLED_Module_Schematic.pdf — header P1 of 7 pins (GND VCC D0 D1 RESET DC CS), XC6206, SPI/IIC select with BS1. Page text read. Accessed 2026-12-03.
4. SH1106 datasheet V2.3 (see oled_sh1106_i2c): page 1 (VDD1 1.65 to 3.5 V), page 15 (column address). Accessed 2026-12-03.

## Cross-check
- Manual table (CLK, MOSI), schematic (D0, D1) and the silkscreen in the photograph (CLK, MOSI) agree on the order GND, VCC, clock, data, RES, DC, CS.
- Same order as the 0.96 inch SSD1306 SPI board of item oled_ssd1306_spi (which prints D0 and D1).
- Operating temperature: manual -40 to 70 °C against wiki page -20 to 70 °C; the spec states the manual value with the conflict in its condition.

## Choices
- No variants; `rows` with one row of 7, front view, header at the top edge.
- Pin names CLK and MOSI (as printed on the board and in the manual); the schematic names D0 and D1 are in the function texts.
- Current figures (25 mA all on, 1.5 mA all off) are two icc specs with the pixel state in the condition.

## Specs
Values are quoted as in the maker document; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| controller | SH1106 |  | LCDWiki MSP130X user manual CR2018-MI2155 page 3, driver chip SH1106 |
| resolution | 128 × 64 |  | LCDWiki manual page 3, Resolution 128*64; SH1106 V2.3 page 1, Embedded 132 X 64 bits SRAM |
| size | 1.3 inch |  | LCDWiki manual page 3, Screen Size 1.3 (inch) |
| colour | White or blue (monochrome) |  | LCDWiki manual page 3, Display Color black white / black blue (I2C: MC130GW, MC130GB, MC130VW, MC130VB) or white/blue (SPI: MSP130W, MSP130B) |
| interface | 4-wire SPI |  | LCDWiki MSP130X user manual page 3, Module Interface 4-wire SPI interface; schematic: SPI/IIC select |
| vsupply | min 3.3 V, max 5 V | module with regulator | LCDWiki MSP130X user manual page 3, Operating voltage 3.3V / 5V; schematic U1 XC6206 |
| vsupply | min 1.65 V, max 3.5 V | SH1106 chip alone, logic supply VDD1 | SH1106 V2.3 page 1, Logic voltage supply: VDD1 = 1.65V - 3.5V |
| icc | typ 25 mA | all pixels on | LCDWiki MSP130X user manual page 3, power: about 25 mA all on |
| icc | typ 1.5 mA | all pixels off | LCDWiki MSP130X user manual page 3, power: about 1.5 mA all off |
| top | min -40 °C, max 70 °C | per the user manual (the wiki page says -20 °C to 70 °C) | LCDWiki MSP130X user manual page 3, working temperature -40℃~70℃ |

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| - | 1 | GND | ground | LCDWiki MSP130X user manual page 3, 1 = GND; schematic header P1 pin 1 GND; product photo silkscreen GND VCC CLK MOSI RES DC CS |
| - | 3 | CLK | data | LCDWiki MSP130X user manual page 3, 3 = CLK OLED SPI bus clock signal; schematic D0 |
| - | 4 | MOSI | data | LCDWiki MSP130X user manual page 3, 4 = MOSI OLED SPI bus write data signal; schematic D1 |
| - | 6 | DC | signal | LCDWiki MSP130X user manual page 3, 6 = DC command/data select |
| - | 7 | CS | signal | LCDWiki MSP130X user manual page 3, 7 = CS chip select |

UNVERIFIED: other makers' 7-pin SH1106 boards (their order and names were not read); whether clones have the regulator; the front view rests on LCDWiki's photographs, which were read as images only.
