# oled_sh1106_i2c — SH1106 OLED 1.3" I2C (4-pin) / SH1106 OLED 1.3" I2C (4-polig)

Kind: maker document of the module maker (LCDWiki / QDtech manual for MC130GX and MC130VX, both orders, plus the schematic of the VCC-first board) and the chip datasheet (SH1106 V2.3); the GND-first order has no independent second source
Pins (vcc_gnd): 4; types: power 1, ground 1, data 2
Pins (gnd_vcc): 4; types: power 1, ground 1, data 2

## Pins

Variant `vcc_gnd` (VCC-GND-SCL-SDA):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VCC | Supply, 3.3 to 5 V (vendor data) | Versorgung, 3,3 bis 5 V (Anbieterangabe) | power |
| 2 | GND | Ground | Masse | ground |
| 3 | SCL | I2C clock (D0 of the SH1106) | I2C-Takt (D0 des SH1106) | data |
| 4 | SDA | I2C data (SDAIN/D1 for input together with SDAOUT/D2 for output of the SH1106) | I2C-Daten (SDAIN/D1 als Eingang zusammen mit SDAOUT/D2 als Ausgang des SH1106) | data |

Variant `gnd_vcc` (GND-VCC-SCL-SDA):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | VCC | Supply, 3.3 to 5 V (vendor data) | Versorgung, 3,3 bis 5 V (Anbieterangabe) | power |
| 3 | SCL | I2C clock (D0 of the SH1106) | I2C-Takt (D0 des SH1106) | data |
| 4 | SDA | I2C data (SDAIN/D1 for input together with SDAOUT/D2 for output of the SH1106) | I2C-Daten (SDAIN/D1 als Eingang zusammen mit SDAOUT/D2 als Ausgang des SH1106) | data |

## View
Written for the module seen from the front (display facing you), header at the top edge, pins 1 to 4 from left to right. `drawn: plug`. Basis: LCDWiki MC130GX&MC130VX user manual page 4, picture 1 ("1 pin is GND": silkscreen GND VCC SCL SDA) and page 5, picture 2 ("1 pin is VCC": VCC GND SCL SDA), both front photographs with the four pads at the top edge (rendered and read).

## Sources
1. LCDWiki (QDtech), "1.3inch IIC OLED Module MC130GX&MC130VX User Manual", CR2019-MI4601 Rev1.0: https://www.lcdwiki.com/res/MC130GX_VX/1.3inch_IIC_OLED_Module_MC130GX&MC130VX_User_Manual_EN.pdf — page 2 (SH1106, features, normal display 0.06 W), page 3 (parameters: 128*64, module size 33.50x35.40 mm, -20 to 60 °C, 3.3V / 5V, SKU MC130GW, MC130GB, MC130VW, MC130VB), pages 4 and 5 (pictures 1 and 2), page 6 (rear view and the address note: solder the 0x78 side resistance = default, 0x7A side = 0x7A). Pages rendered and read. Accessed 2026-12-03.
2. LCDWiki, "1.3inch IIC OLED Module SKU:MC130VX" and "... SH1106 SKU:MC130GX" pages: https://www.lcdwiki.com/1.3inch_IIC_OLED_Module_SKU:MC130VX — parameters and the links to the manual, the schematic and the SH1106 datasheet. Page text read. Accessed 2026-12-03.
3. LCDWiki, "1.3inch OLED MC130VX Schematic" (title 1.3IIC_VCC, 2019-08-12): https://www.lcdwiki.com/res/MC130GX_VX/1.3inch_OLED_MC130VX_Schematic.pdf — XC6206 regulator, 4.7 kΩ pull-ups on SCL and SDA, header P1 of 4 pins, the address select "solder R7, disconnect R6: 0x78; solder R6, disconnect R7: 0x7A". Page text read. Accessed 2026-12-03.
4. SH1106 datasheet V2.3 (maker not named on the pages; version history from Feb. 2012; copy hosted by LCDWiki): https://www.lcdwiki.com/res/MC130GX_VX/SH1106_V2.3.pdf — page 1 (132 x 64 bit SRAM, VDD1 1.65 to 3.5 V, VDD2 3.0 to 4.2 V, operating temperature -40 to +85 °C), page 13 (7-bit slave addresses 0111100 and 0111101, SA0), page 15 (page address and column address: the column address does not continue on the next page). Text layer read. Accessed 2026-12-03.

## Cross-check
- The manual shows both orders on two pictures of the same 1.3 inch board; the schematic file (named for the VCC-first MC130VX, "1.3IIC_VCC") has VCC at header pin 1 only if read as the VCC-first board; the pictures decide.
- LCDWiki's own pages mix up the pictures of the two SKUs (as for the 0.96 inch pair, see oled_ssd1306_i2c), so the variant names do not carry the SKU letters; the mapping GX = GND-first, VX = VCC-first is plausible but UNVERIFIED.
- Address: schematic note (R7 = 0x78, R6 = 0x7A) and the manual's rear-view note agree with the SH1106 slave addresses (0x3C and 0x3D shifted left by one).

## Choices
- Two variants `vcc_gnd` (headline, as in the brief) and `gnd_vcc` with the same pin numbers 1 to 4; `rows` with one row of 4, front view, header at the top edge, as item oled_ssd1306_i2c.
- Function texts as in oled_ssd1306_i2c except for the controller name; the position notes on VCC and GND as there.
- SKU letters are kept out of the variant names because of the mix-up.

## Specs
Values are quoted as in the maker document; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| controller | SH1106 |  | LCDWiki MC130GX&MC130VX user manual CR2019-MI4601 page 3, Driver IC SH1106 |
| resolution | 128 × 64 |  | LCDWiki manual page 3, Resolution 128*64; SH1106 V2.3 page 1, Embedded 132 X 64 bits SRAM |
| size | 1.3 inch |  | LCDWiki manual page 3, Screen Size 1.3 (inch) |
| colour | White or blue (monochrome) |  | LCDWiki manual page 3, Display Color black white / black blue (I2C: MC130GW, MC130GB, MC130VW, MC130VB) or white/blue (SPI: MSP130W, MSP130B) |
| interface | I²C |  | LCDWiki MC130GX&MC130VX user manual page 3, Module Interface IIC interface |
| i2c_addr | 0x3C (0x78 in 8-bit notation) as delivered, 0x3D (0x7A) with the resistor moved |  | LCDWiki MC130GX&MC130VX user manual page 6, note 1; schematic: solder R7 = 0x78, R6 = 0x7A; SH1106 V2.3 page 13 |
| vsupply | min 3.3 V, max 5 V | module with regulator | LCDWiki MC130GX&MC130VX user manual page 3, Operating Voltage 3.3V / 5V; schematic U1 XC6206 |
| vsupply | min 1.65 V, max 3.5 V | SH1106 chip alone, logic supply VDD1 | SH1106 V2.3 page 1, Logic voltage supply: VDD1 = 1.65V - 3.5V |
| pcons | typ 0.06 W | normal display | LCDWiki MC130GX&MC130VX user manual page 2, Ultra-low power consumption: normal display is only 0.06W |
| top | min -20 °C, max 60 °C |  | LCDWiki MC130GX&MC130VX user manual page 3, Operating Temperature -20℃~60℃ |

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| vcc_gnd | 1 | VCC | power | LCDWiki MC130GX&MC130VX user manual page 5, picture 2 (1 pin is VCC): silkscreen VCC GND SCL SDA; schematic 1.3IIC_VCC header P1 pin 1 = VCC |
| vcc_gnd | 2 | GND | ground | LCDWiki user manual page 5, picture 2, second pad GND |
| vcc_gnd | 3 | SCL | data | LCDWiki user manual pages 4 and 5, third pad SCL; SH1106 V2.3 page 13, I2C SCL |
| vcc_gnd | 4 | SDA | data | LCDWiki user manual pages 4 and 5, fourth pad SDA |
| gnd_vcc | 1 | GND | ground | LCDWiki MC130GX&MC130VX user manual page 4, picture 1 (1 pin is GND): silkscreen GND VCC SCL SDA |
| gnd_vcc | 2 | VCC | power | LCDWiki user manual page 4, picture 1, second pad VCC |
| gnd_vcc | 3 | SCL | data | LCDWiki user manual page 4, picture 1, third pad SCL |
| gnd_vcc | 4 | SDA | data | LCDWiki user manual page 4, picture 1, fourth pad SDA |

UNVERIFIED: the SKU letter to pin order mapping (GX/VX); an independent second source for the pin orders (only the module maker's manual was read); whether clones have the regulator and the pull-ups of the LCDWiki schematic.
