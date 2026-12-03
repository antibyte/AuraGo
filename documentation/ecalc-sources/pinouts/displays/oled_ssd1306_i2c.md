# oled_ssd1306_i2c — 0.96 inch SSD1306 OLED module, I2C (4-pin) / 0,96-Zoll-OLED-Modul mit SSD1306, I2C (4-polig)

Kind: cross-checked reproductions (LCDWiki, the wiki of the module maker QDtech, for both pin orders; Velleman for the VCC-first order, Joy-IT and Last Minute Engineers for the GND-first order) plus the chip maker's datasheet (Solomon Systech) for the signals and levels
Pins: 4; types: power 1, ground 1, data 2 (first variant; every variant has the same pin numbers)

## Pins

Variant `vcc_gnd` (VCC-GND-SCL-SDA):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VCC | Supply, 3.3 to 5 V (vendor data) | Versorgung, 3,3 bis 5 V (Anbieterangabe) | power |
| 2 | GND | Ground | Masse | ground |
| 3 | SCL | I2C clock (D0 of the SSD1306) | I2C-Takt (D0 des SSD1306) | data |
| 4 | SDA | I2C data (SDAIN/D1 for input together with SDAOUT/D2 for output of the SSD1306) | I2C-Daten (SDAIN/D1 als Eingang zusammen mit SDAOUT/D2 als Ausgang des SSD1306) | data |

Variant `gnd_vcc` (GND-VCC-SCL-SDA):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | VCC | Supply, 3.3 to 5 V (vendor data) | Versorgung, 3,3 bis 5 V (Anbieterangabe) | power |
| 3 | SCL | I2C clock (D0 of the SSD1306) | I2C-Takt (D0 des SSD1306) | data |
| 4 | SDA | I2C data (SDAIN/D1 for input together with SDAOUT/D2 for output of the SSD1306) | I2C-Daten (SDAIN/D1 als Eingang zusammen mit SDAOUT/D2 als Ausgang des SSD1306) | data |

The boards print names, no numbers. The numbers 1 to 4 are the positions from the left in the front view; LCDWiki's interface tables use the same numbers (pin 1 is the square pad).

## View
Written for the module seen from the front (display facing you), header at the top, pins 1 to 4 from left to right. `drawn: plug` (the module carries the pin header); the mirror image is the back of the module.

Basis:
- LCDWiki size drawing (file `MC096GX-size-EN.jpg`, which shows the silkscreen of the VCC-first board): front view with the display window, the four pads at the top edge labelled VCC, GND, SCL, SDA from left to right, the left pad square.
- Velleman WPI438 manual, page 3, wiring figure: display facing the viewer, header at the top, silkscreen "VCC GND SCL SDA" from left to right, the red wire from 5V on the leftmost pin and the black wire from GND on the second.
- Joy-IT SBC-OLED01 manual, page 3, wiring figure: display facing the viewer, header at the top, silkscreen "GND VCC SCL SDA" from left to right.

## Sources
1. LCDWiki (wiki of the module maker QDtech, Shenzhen), "0.96inch OLED Module MC096VX": http://www.lcdwiki.com/0.96inch_OLED_Module_MC096VX — product parameters (driver SSD1306, "IIC, 4PIN", working voltage "3.3V / 5V", "Wide voltage supply (3V~5V), 3.3V and 5V level logic compatible"), interface definition (1 VCC, 2 GND, 3 SCL, 4 SDA), address 0x78 or 0x7A by a resistor. Schematic https://www.lcdwiki.com/res/MC096VX/0.96inch-OLED-MC096VX-schematic-diagram.pdf (dated 2018/6/11, read from the PDF text layer; the file is named for the MC096VX, but the link to it is on the MC096GX page, as that page's "Hardware schematic"; the MC096VX page links another file under /res/MC096VW/, which answered HTTP 404 on 2026-11-29): "Header 4" P1 with 1 VCC, 2 GND, 3 SCL, 4 SDA; XC6206 regulator from VCC to the net VCC3.3; 4.7K from SCL, SDA and RESET to VCC3.3; SA0 through 4.7K to VCC3.3 (0x7A) or GND (0x78). Size drawing https://www.lcdwiki.com/res/MC096GX/MC096GX-size-EN.jpg (image read). Accessed 2026-11-29.
2. LCDWiki, "0.96inch OLED Module MC096GX": http://www.lcdwiki.com/0.96inch_OLED_Module_MC096GX — interface definition (1 GND, 2 VCC "OLED VCC input(3.3V~5V)", 3 SCL, 4 SDA), "3.3V and 5V level logic compatible, no level shifter IC", address 0x78 or 0x7A by a resistor. Accessed 2026-11-29.
3. Velleman nv, "WPI438 – 0.96 inch OLED screen with I2C for Arduino", user manual V. 01 – 22/12/2021: https://cdn.velleman.eu/downloads/29/vma438_a4v01.pdf — page 3: overview (driver SSD1306, working voltage 3 to 5 V, I/O level 3.3-5 V), pin layout table (VCC "3.3-5 V power supply", Gnd, SCL, SDA) and the wiring figure. Page rendered and read. Accessed 2026-11-29.
4. Joy-IT (SIMAC Electronics GmbH), "OLED Display 128x64 SBC-OLED01", manual published 2024.03.22: https://joy-it.net/files/files/Produkte/SBC-OLED01/SBC-OLED01_Manual_2024-03-22.pdf — section 2 (address 0x3C on delivery, 0x3D after re-soldering the resistor on the back), section 3.1 (figure and table; "The SBC-OLED01 has a logic level of 3.3V. Therefore, when using an Arduino Uno, a voltage translator must be used, otherwise it may cause damage to the display."). Datasheet published 06.01.2022: https://joy-it.net/files/files/Produkte/SBC-OLED01/SBC-OLED01_Datasheet_2022-01-06.pdf (operating voltage 3.3 - 5 V, logic level 3.3 V, chip SSD1306, connection 4 pin 2.54 mm). Page 3 of the manual rendered and read, the rest from the text layer. Accessed 2026-11-29.
5. Last Minute Engineers, "Interface OLED Graphic Display Module with Arduino": https://lastminuteengineers.com/oled-display-arduino-tutorial/ — pin list of the I2C module (GND, VCC, SCL, SDA), supply 3.3 to 5 V, address usually 0x3C, some 0x3D. Page text read; the pinout image was opened by the review of 2026-11-29 (see cross-check). Accessed 2026-11-29.
6. Solomon Systech, "SSD1306 Advance Information, 128 x 64 Dot Matrix OLED/PLED Segment/Common Driver with Controller", Rev 1.1, April 2008, copy hosted by Adafruit: https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf — section 2 (VDD = 1.65 V to 3.3 V for IC logic), section 8.1.5 (I2C: SCL is D0, SDA is D1 with D2; slave address 0111100 or 0111101, the D/C# pin acts as SA0), Table 11-1 (input voltage VSS-0.3 to VDD+0.3 V; page 47 rendered and read). Accessed 2026-11-29.
7. LCDWiki, "1.3inch IIC OLED Module MC130GX&MC130VX User Manual", CR2019-MI4601, Rev1.0: https://www.lcdwiki.com/res/MC130GX_VX/1.3inch_IIC_OLED_Module_MC130GX&MC130VX_User_Manual_EN.pdf — driver SH1106, "Picture 1. Module pin silk screen (1 pin is GND)", "Picture 2. Module pin silk screen (1 pin is VCC)", pin table of the GND-first type, address 0x78 (default) or 0x7A. Text layer read. Accessed 2026-11-29.
8. Unnamed vendor document "OLED 4 Pin 128*64 Display Module 0.96 inch Blue Color", hosted by electronics-lab.com: https://electronics-lab.com/wp-content/uploads/2025/01/0.96_OLED_diplay.pdf — pin description 1 Vcc, 2 GND, 3 SCL, 4 SDA. Supporting only (publisher unknown). Accessed 2026-11-29.

## Cross-check
- VCC-first order: LCDWiki MC096VX (table, schematic, drawing) and the Velleman WPI438 figure agree; the unnamed document at electronics-lab.com lists the same order.
- GND-first order: LCDWiki MC096GX (table), the Joy-IT figure and table, and Last Minute Engineers agree.
- LCDWiki's MC096GX page is inconsistent with itself: its interface table, its wiring tables and its product photo (MC096G-02.jpg, silk "GND VCC SCL SDA") are GND-first, while the size drawing and the hardware schematic it links (the file named for the MC096VX, header pin 1 = VCC) show the VCC-first board; the pictures of the sister product were reused. The table and the photo were followed for the GND-first variant, the drawing only for the view, and the schematic only for the VCC-first variant and for the regulator and pull-ups. The MC096VX page itself shows the VCC-first order in its table, its photo (MC096-22.jpg) and its size drawing (MC096-015.jpg); its own schematic link was dead on 2026-11-29.
- SDA: Solomon's section 8.1.5 names the I2C data signal "SDA (SDAOUT/D2 for output and SDAIN/D1 for input)"; the function text follows it (an earlier version named D1 only).
- The pinout image of Last Minute Engineers (https://lastminuteengineers.com/wp-content/uploads/arduino/I2C-OLED-Display-Pinout.png), opened by the review of 2026-11-29, shows the front view with 1 GND, 2 VCC, 3 SCL, 4 SDA from the left.
- Address: Solomon gives the 7-bit addresses 0111100 and 0111101 (0x3C, 0x3D), Joy-IT 0x3C and 0x3D, LCDWiki 0x78 and 0x7A, which are the same addresses shifted left by the R/W bit.
- Logic level: LCDWiki ("3.3V and 5V level logic compatible, no level shifter IC") and Velleman ("I/O level: 3.3-5 V") against Joy-IT ("logic level of 3.3V", level shifter required at 5 V). Solomon's Table 11-1 limits the chip's inputs to VDD + 0.3 V and the LCDWiki schematic pulls SCL and SDA up to 3.3 V. The conflict is not resolved; the notes state both positions and the chip's limit.

## Choices
- Two `variants` with the same pin numbers 1 to 4, `rows` with one row, `outline: rect`, `contact: square`, `drawn: plug`, front view.
- The VCC-first variant is listed first only because the task named it first; neither order is the "standard".
- SCL and SDA are `data`. Pins 1 and 2 carry a pin note that names what the other variant has at that position.
- "3.3 to 5 V" at VCC is vendor data for boards with a regulator; the regulator and the pull-ups are verified only on the LCDWiki schematic, and the notes say so.
- The 1.3 inch SH1106 modules are mentioned in the notes only (one maker's manual documents both orders); they are no variants here because their controller differs.
- Not covered: SPI versions (item `oled_ssd1306_spi`), 0.91 inch 128 × 32 modules, modules of Adafruit, SparkFun, DFRobot or Waveshare, which have their own layouts.

## Spot-check

Variant `vcc_gnd`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | VCC | power | LCDWiki MC096VX interface definition 1 = VCC and schematic Header 4 pin 1 = VCC; Velleman WPI438 manual page 3 figure, leftmost pin VCC (red wire to 5V) |
| 2 | GND | ground | LCDWiki MC096VX interface definition 2 = GND and schematic pin 2 = GND; Velleman page 3 figure, second pin GND (black wire) |
| 3 | SCL | data | LCDWiki MC096VX interface definition 3 = SCL, schematic pin 3 = SCL; Velleman page 3 figure; Solomon SSD1306 Rev 1.1 section 8.1.5, SCL (D0) |
| 4 | SDA | data | LCDWiki MC096VX interface definition 4 = SDA, schematic pin 4 = SDA; Velleman page 3 figure; Solomon section 8.1.5, SDA |

Variant `gnd_vcc`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | GND | ground | LCDWiki MC096GX interface definition 1 = GND; Joy-IT SBC-OLED01 manual 2024-03-22 page 3 figure, leftmost pin GND |
| 2 | VCC | power | LCDWiki MC096GX interface definition 2 = VCC (3.3V~5V); Joy-IT manual page 3 figure, second pin VCC |
| 3 | SCL | data | LCDWiki MC096GX interface definition 3 = SCL; Joy-IT manual page 3 figure and table; Last Minute Engineers pin list |
| 4 | SDA | data | LCDWiki MC096GX interface definition 4 = SDA; Joy-IT manual page 3 figure and table; Last Minute Engineers pin list |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| controller | SSD1306 |  | LCDWiki MC096VX wiki page, product parameters, OLED driver chip SSD1306 |
| resolution | 128 × 64 |  | LCDWiki MC096VX wiki page, resolution 128*64 (Pixel) |
| size | 0.96 inch |  | LCDWiki MC096VX wiki page, size 0.96 (inch) |
| interface | I²C |  | LCDWiki MC096VX wiki page, Module interface IIC, 4PIN |
| i2c_addr | 0x3C (0x78 in 8-bit notation) as delivered, 0x3D (0x7A) with the resistor moved |  | Solomon SSD1306 Rev 1.1 section 8.1.5, 0111100 or 0111101; Joy-IT SBC-OLED01 manual section 2, 0x3C and 0x3D; LCDWiki 0x78 or 0x7A |
| colour | White, blue, or yellow and blue (monochrome) |  | LCDWiki MC096VX wiki page, display color white, blue, blue and yellow |
| vsupply | min 3.3 V, max 5 V | module with regulator | LCDWiki MC096VX wiki page, working voltage 3.3V / 5V; Velleman WPI438 manual page 3: 3 to 5 V |
| vsupply | min 1.65 V, max 3.3 V | SSD1306 chip alone, logic supply VDD | Solomon SSD1306 Rev 1.1 section 2, VDD = 1.65 V to 3.3 V for IC logic |
| pcons | typ 0.06 W | normal display | LCDWiki MC096VX wiki page, features: it's 0.06w in normal condition |
| top | min -20 °C, max 60 °C |  | LCDWiki MC096VX wiki page, working temperature -20℃~60℃ |

UNVERIFIED: which pin order a given unbranded board has (both are on sale; the silkscreen decides); whether a given clone has a regulator and tolerates 5 V bus levels (the vendors disagree, see the cross-check); the regulator and the pull-up values are verified for the one LCDWiki schematic only (named for the MC096VX, linked from the MC096GX page).
