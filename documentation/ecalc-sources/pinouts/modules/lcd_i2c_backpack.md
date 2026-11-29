# lcd_i2c_backpack — PCF8574 I2C backpack for HD44780 LCDs (4-pin) / PCF8574-I2C-Adapter für HD44780-LCDs (4-polig)

Kind: cross-checked reproductions (Handson Technology user guide with reference schematic and photo, ProtoSupplies product description, Last Minute Engineers) plus the chip maker's datasheet (NXP PCF8574/PCF8574A); no document of the original board maker exists
Pins: 4; types: power 1, ground 1, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| GND | GND | Ground | Masse | ground |
| VCC | VCC | Supply, 5 V (feeds the PCF8574, the LCD and the backlight) | Versorgung, 5 V (speist PCF8574, LCD und Hintergrundbeleuchtung) | power |
| SDA | SDA | I2C data | I2C-Daten | data |
| SCL | SCL | I2C clock | I2C-Takt | data |

The board prints no pin numbers; the pin "numbers" are the printed names, as in `hc_sr04`.

## View
Written for the adapter seen from its component side while it sits on the back of the LCD: the 16-pin row along the top edge, the angled 4-pin header at the right edge, from top to bottom GND, VCC, SDA, SCL. The shape is four rows of one pin (a vertical header), `drawn: plug`. The mirror image has the same order from top to bottom with the header at the left.

Basis: Handson Technology user guide, page 3, photo "LCD display to Arduino wiring": the black adapter on the back of a green LCD, the 16-pin row at the top (pin "16" printed at its left end), the 4-pin header at the right with the silkscreen GND, VCC, SDA, SCL from top to bottom and the wires labelled GND, 5V, ADC4, ADC5; the blue trimmer left of the header, the jumper marked "LED" at the left end, the pads A0, A1, A2 at the bottom.

## Sources
1. Handson Technology, "User Guide: I2C Serial Interface 1602 LCD Module", SKU DSP-1182 (no date): http://www.handsontec.com/dataspecs/module/I2C_1602_LCD.pdf — page 1 (I2C address 0x38-0x3F, 0x3F default; supply voltage 5V; contrast by built-in potentiometer; backlight control by firmware or jumper), page 2 (PCF8574T default address 0x27, PCF8574AT 0x3F; pads A0 to A2 open = pulled up to VDD, soldered = pulled down to VSS), page 3 (reference circuit diagram: PCF8574 pin 4 P0 = RS, pin 5 P1 = RW, pin 6 P2 = E, pin 7 P3 = BT to the backlight transistor, pins 9 to 12 P4 to P7 = D4 to D7; LCD header 1 VSS ... 16 LED-; V0 from a potentiometer; photo of the board). Pages 1 to 3 rendered and read. Accessed 2026-11-29.
2. ProtoSupplies, "LCD I2C Interface Adapter" (product page): https://protosupplies.com/product/lcd-i2c-interface-adapter/ — 1x4 header GND, VCC, SDA, SCL; P0 = RS, P1 = RW, P2 = E, P3 = backlight transistor, P4 to P7 = D4 to D7, D0 to D3 not connected; default address 0x27, range 0x20 to 0x27 with the A0 to A2 pads; backlight jumper; contrast potentiometer. Page text read. Accessed 2026-11-29.
3. Last Minute Engineers, "Interfacing an I2C LCD with Arduino": https://lastminuteengineers.com/i2c-lcd-arduino-tutorial/ — adapter pinout GND, VCC, SDA, SCL; 5 V supply; addresses 0x20 to 0x27 (default 0x27) and 0x38 to 0x3F (default 0x3F), which the page attributes to the chip's maker instead of to the PCF8574 and PCF8574A types; trimmer and backlight jumper. Page text read. Accessed 2026-11-29.
4. NXP Semiconductors, "PCF8574; PCF8574A Remote 8-bit I/O expander for I2C-bus with interrupt", Product data sheet Rev. 5, 27 May 2013: https://www.nxp.com/docs/en/data-sheet/PCF8574_PCF8574A.pdf — section 1 (2.5 V to 6 V, 100 kHz I2C-bus, quasi-bidirectional ports), section 2 ("non-overvoltage tolerant I/O held to VDD"), section 7.1 and Fig 6 (PCF8574 0100 A2 A1 A0, PCF8574A 0111 A2 A1 A0), Tables 4 and 5 (20h to 27h, 38h to 3Fh), static characteristics (VIH 0.7 VDD). Text layer read. Accessed 2026-11-29.

## Cross-check
- Header order GND, VCC, SDA, SCL: Handson's photo, ProtoSupplies and Last Minute Engineers agree.
- Port mapping P0 RS, P1 RW, P2 E, P3 backlight, P4 to P7 D4 to D7: Handson's schematic and ProtoSupplies agree; Handson's sketch uses the same numbers (en 2, rw 1, rs 0, d4 to d7 = 4 to 7, bl 3).
- Address: NXP's tables give 0x20 to 0x27 for the PCF8574 and 0x38 to 0x3F for the PCF8574A; Handson and ProtoSupplies agree. Last Minute Engineers attributes the two ranges to Texas Instruments and NXP as makers; NXP's datasheet shows that the range depends on the type (PCF8574 or PCF8574A), so that attribution was not followed.
- Supply: Handson 5 V; ProtoSupplies quotes the chip's 2.5 to 6 V (5 V typical). The item says 5 V because the LCD and backlight are fed from the same pin.

## Choices
- `rows` with four rows of one pin: the header is vertical in the stated view. `outline: rect`, `contact: square`, `drawn: plug`.
- Pin numbers are the printed names GND, VCC, SDA, SCL.
- SDA and SCL are `data`.
- The remark about 3.3 V buses follows from NXP's VIH of 0.7 VDD; whether the adapter has pull-ups on SDA and SCL was not verified (Handson's reference diagram shows none) and is not stated.
- The 16-pin side of the adapter is the LCD header of item `lcd1602` and is not repeated.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| GND | GND | ground | Handson Technology user guide page 3, photo: top pin of the 4-pin header, silkscreen GND, wire GND; ProtoSupplies 1x4 header GND; Last Minute Engineers pinout |
| VCC | VCC | power | Handson page 3, photo: second pin VCC, wire 5V; page 1 supply voltage 5V; ProtoSupplies VCC |
| SDA | SDA | data | Handson page 3, photo: third pin SDA, wire ADC4, and schematic PCF8574 pin 15 SDA; ProtoSupplies SDA; NXP PCF8574 Rev. 5 pinning |
| SCL | SCL | data | Handson page 3, photo: fourth pin SCL, wire ADC5, and schematic PCF8574 pin 14 SCL; ProtoSupplies SCL |

UNVERIFIED: no document of the original board maker was found; whether a given clone has pull-up resistors on SDA and SCL, which chip type (PCF8574 or PCF8574A) it carries and whether it uses the port mapping given here.
