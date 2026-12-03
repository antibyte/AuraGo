# nokia5110 — Nokia 5110 LCD module with PCD8544 (8-pin) / Nokia-5110-LCD-Modul mit PCD8544 (8-polig)

Kind: cross-checked reproductions (RST-first order: Last Minute Engineers, components101, raw.org photo; VCC-first order: kewl.org wiki, raw.org photo) plus the chip maker's datasheet (Philips PCD8544) for the signals and levels; no maker document for the boards was read
Pins: 8; types: power 2, ground 1, signal 3, data 2 (first variant; every variant has the same pin numbers)

## Pins

Variant `rst_first` (RST-CE-DC-DIN-CLK-VCC-BL-GND):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | RST | Reset, active low | Reset, aktiv low | signal |
| 2 | CE | Chip enable, active low | Chip-Enable, aktiv low | signal |
| 3 | DC | Data/command select: low = command, high = data | Daten/Befehl-Auswahl: low = Befehl, high = Daten | signal |
| 4 | DIN | Serial data into the display (MOSI) | Serielle Daten in das Display (MOSI) | data |
| 5 | CLK | Serial clock | Serieller Takt | data |
| 6 | VCC | Supply, 2.7 to 3.3 V | Versorgung, 2,7 bis 3,3 V | power |
| 7 | BL | Backlight (also printed LIGHT) | Hintergrundbeleuchtung (auch LIGHT beschriftet) | power |
| 8 | GND | Ground | Masse | ground |

Variant `vcc_first` (VCC-GND-SCE-RST-D/C-DN-SCLK-LED):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VCC | Supply, 2.7 to 3.3 V | Versorgung, 2,7 bis 3,3 V | power |
| 2 | GND | Ground | Masse | ground |
| 3 | SCE | Chip enable, active low | Chip-Enable, aktiv low | signal |
| 4 | RST | Reset, active low | Reset, aktiv low | signal |
| 5 | D/C | Data/command select: low = command, high = data | Daten/Befehl-Auswahl: low = Befehl, high = Daten | signal |
| 6 | DN(MOSI) | Serial data into the display | Serielle Daten in das Display | data |
| 7 | SCLK | Serial clock | Serieller Takt | data |
| 8 | LED | Backlight | Hintergrundbeleuchtung | power |

## View
Written for the module seen from the front (display facing you) and turned so that the 8-pin header is at the bottom edge: pin 1 at the left, pin 8 at the right. `drawn: plug`; the mirror image is the back of the module, where pin 1 is at the right.

Basis:
- RST-first board: Last Minute Engineers, figure "Nokia 5110 Pinout": front view, header at the bottom, "1" at the left pad (square) and "8" at the right, silkscreen RST CE DC DIN CLK VCC BL GND from left to right. raw.org photo of the back of the same type: header at the bottom, "8" at the left end, the labels Gnd BL Vcc Clk Din DC CE RST from left to right, legend "1 RST 2 CE 3 DC 4 DIN 5 CLK 6 VCC 7 BL 8 GND": the mirror image.
- VCC-first board: raw.org photo of the back of the red board: header at the bottom edge of the picture, the labels 8-LED, 7-SCLK, 6-DN(MOSI), 5-D/C, 4-RST, 3-SCE, 2-GND, 1-VCC from left to right, so pin 1 is at the right in the back view and at the left in the front view. For this board the statement fixes the direction of the numbers only; which way up its display is in that position was not verified.

## Sources
1. Last Minute Engineers, "Interface Nokia 5110 Graphic LCD Display with Arduino": https://lastminuteengineers.com/nokia-5110-lcd-arduino-tutorial/ — pinout text (RST active low, CE active low, D/C, DIN, CLK, VCC "should be connected to 3.3V", BL, GND), operating voltage 2.7V to 3.3V, "a maximum input voltage of 3.6V"; figure https://lastminuteengineers.com/wp-content/uploads/arduino/Nokia-5110-LCD-Module-Pinout.png (image read). Accessed 2026-11-29.
2. components101, "Nokia 5110 LCD": https://components101.com/displays/nokia-5110-lcd — pin configuration 1 Reset, 2 Chip Enable (CE), 3 Data/Command (DC), 4 Serial Input (DIN), 5 Clock (CLK), 6 Power (Vcc), 7 Back Light (BL), 8 Ground; supply 2.7V to 3.3V; backlight 3.3V maximum. Page text read. Accessed 2026-11-29.
3. raw.org, "Arduino Nokia 5110 display": https://raw.org/electronics/displays/arduino-nokia-5110-display/ — "Pin order, backlight polarity, LED resistor population, and even labels vary between manufacturers."; "The PCD8544 is a 3.3 V device. Its supply range is 2.7 V to 3.3 V, and its digital inputs are not specified as 5 V tolerant."; "Some boards say 3V-5V because their backlight includes a resistor; that marking does not change the PCD8544 logic limits."; photo "Common breakout variants" https://raw.org/image/article/nokia5110/nokia5110-types.png (image read: three boards with their silkscreen). Accessed 2026-11-29.
4. kewl.org wiki, "interfaces:nokia5110": https://wiki.kewl.org/interfaces:nokia5110 — pin table 1 VCC (3V3 power), 2 GND, 3 SCE (chip enable), 4 RST, 5 D/C, 6 DN<MOSI>, 7 SCLK, 8 LED (back light); "There are at least three varieties of LCD board, my example uses this pinout." Page text read. Accessed 2026-11-29.
5. Philips Semiconductors, "PCD8544 48 × 84 pixels matrix LCD controller/driver", Product specification, 1999 Apr 12, copy hosted by SparkFun: https://cdn.sparkfun.com/assets/b/1/b/e/f/Nokia5110.pdf — features (logic supply voltage range 2.7 to 3.3 V; serial interface maximum 4.0 Mbits/s), section 6.1 (SCE chip enable active LOW; RES active LOW, needed to initialize the chip), section 8 (D/C = 0 command, D/C = 1 RAM data; "SDIN is sampled at the positive edge of SCLK"), section 9 limiting values (all input voltages -0.5 to VDD + 0.5 V). Text layer read. Accessed 2026-11-29.

## Cross-check
- RST-first order: Last Minute Engineers (figure and text), components101 (table) and the raw.org photo (third board) agree.
- VCC-first order: the kewl.org table and the raw.org photo (red board) agree. SparkFun's hookup guide, which is the usual reference for this order, answered HTTP 403 and was not read.
- A third order (GND, VCC, CLK, DIN, D/C, CS, RST, LED) appears only on the raw.org photo (first board); with one source it is not a variant and is only named in the notes.
- Signals and levels: all vendor sources agree with Philips on 2.7 to 3.3 V and on the missing 5 V tolerance.
- Backlight: Last Minute Engineers' text says 3.3 V through 330 Ω and its table says 5 V through 330 Ω; components101 says 3.3 V maximum; raw.org says resistor and polarity vary. The item gives no single value.

## Choices
- Two `variants` with the pin numbers 1 to 8 (the numbers are printed on the boards), `rows` with one row, `drawn: plug`, front view with the header at the bottom.
- The backlight pin is `power` in both variants (it feeds LEDs), with a pin note about the differing circuits.
- Chip enable, reset and D/C are `signal`; DIN and CLK are `data`.
- Not covered: the third order named above, Adafruit's board, the bare LCD with its elastomer contacts.

## Spot-check

Variant `rst_first`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | RST | signal | Last Minute Engineers pinout figure, pin 1 RST (leftmost, square pad); components101 pin 1 Reset; raw.org photo legend 1 RST |
| 2 | CE | signal | Last Minute Engineers figure, pin 2 CE; components101 pin 2 Chip Enable; Philips PCD8544 section 6.1.10, SCE active LOW |
| 4 | DIN | data | Last Minute Engineers figure, pin 4 DIN; components101 pin 4 Serial Input (DIN); Philips: SDIN serial data input |
| 6 | VCC | power | Last Minute Engineers figure, pin 6 VCC; components101 pin 6 Power (Vcc), 2.7V to 3.3V; raw.org legend 6 VCC |
| 7 | BL | power | Last Minute Engineers figure, pin 7 BL; components101 pin 7 Back Light; raw.org legend 7 BL |
| 8 | GND | ground | Last Minute Engineers figure, pin 8 GND (rightmost); components101 pin 8 Ground; raw.org legend 8 GND |

Variant `vcc_first`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | VCC | power | kewl.org wiki pin table, 1 = VCC (3V3 power); raw.org photo, red board silkscreen 1-VCC |
| 2 | GND | ground | kewl.org table, 2 = GND; raw.org photo 2-GND |
| 3 | SCE | signal | kewl.org table, 3 = SCE chip enable; raw.org photo 3-SCE |
| 4 | RST | signal | kewl.org table, 4 = RST; raw.org photo 4-RST |
| 6 | DN(MOSI) | data | kewl.org table, 6 = DN<MOSI> serial data; raw.org photo 6-DN(MOSI); Philips: SDIN |
| 8 | LED | power | kewl.org table, 8 = LED back light; raw.org photo 8-LED |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| controller | PCD8544 |  | Philips PCD8544 product specification 1999 Apr 12, title page |
| resolution | 84 × 48 |  | Philips PCD8544 product specification, page 3, 48 row, 84 column outputs |
| interface | Serial (SPI-like), write only |  | Philips PCD8544 product specification, page 3 features and section 8; Last Minute Engineers pinout |
| vsupply | min 2.7 V, max 3.3 V | PCD8544 logic supply VDD to VSS | Philips PCD8544 product specification, page 3, Logic supply voltage range VDD to VSS: 2.7 to 3.3 V; components101 and Last Minute Engineers agree |
| top | min -25 °C, max 70 °C | PCD8544 chip alone | Philips PCD8544 product specification, page 3, Temperature range -25 to +70 °C |

UNVERIFIED: which order a given board has (the silkscreen decides); the backlight circuit of any board; for the VCC-first board, which way up the display is when the header is at the bottom; SparkFun's guide for the VCC-first board could not be opened; the third pin order has a single source and is not drawn.
