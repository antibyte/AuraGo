# tiny_rtc_ds1307 — Tiny RTC module (DS1307, 24C32) / Tiny-RTC-Modul (DS1307, 24C32)

Kind: cross-checked reproductions (two independent vendor documents with figures; the chip maker's datasheet for the square-wave output). No document of the board's original maker exists that I could find.
Pins: 12 (7-pin header P1 and 5-pin header P2); types: power 3, ground 2, data 6, signal 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| BAT | BAT | Battery voltage of the backup cell, for monitoring; leave open otherwise | Batteriespannung der Stützzelle, zur Überwachung; sonst offen lassen | power |
| GND | GND | Ground | Masse | ground |
| VCC | VCC | Supply 5 V; may also charge the battery, see notes | Versorgung 5 V; lädt möglicherweise auch die Batterie, siehe Hinweise | power |
| SDA | SDA | I2C data | I2C-Daten | data |
| SCL | SCL | I2C clock | I2C-Takt | data |
| DS | DS | Data line of the optional DS18B20 temperature sensor (1-Wire) | Datenleitung des optionalen Temperatursensors DS18B20 (1-Wire) | data |
| SQ | SQ | Square-wave output of the DS1307, open drain | Rechteckausgang des DS1307, Open Drain | signal |
| GND.2 | GND | Ground, header P2 | Masse, Stiftleiste P2 | ground |
| VCC.2 | VCC | Supply 5 V, header P2 (same line as VCC) | Versorgung 5 V, Stiftleiste P2 (dieselbe Leitung wie VCC) | power |
| SDA.2 | SDA | I2C data, header P2 (same line as SDA) | I2C-Daten, Stiftleiste P2 (dieselbe Leitung wie SDA) | data |
| SCL.2 | SCL | I2C clock, header P2 (same line as SCL) | I2C-Takt, Stiftleiste P2 (dieselbe Leitung wie SCL) | data |
| DS.2 | DS | DS18B20 data line, header P2 (same line as DS) | DS18B20-Datenleitung, Stiftleiste P2 (dieselbe Leitung wie DS) | data |

The board prints names and no numbers. The pin "numbers" are the printed names; the five pins of P2 repeat five names, so they carry the suffix `.2`, which is not printed on the board.

## View
Written for the board seen from the component side (crystal, DS1307 and EEPROM facing you), 7-pin header P1 at the bottom edge: BAT, GND, VCC, SDA, SCL, DS, SQ from left to right. The 5-pin header P2 lies at the opposite (top) edge: GND, VCC, SDA, SCL, DS from left to right, above the pins of the same name. `drawn: plug`.

Basis:
- Last Minute Engineers, figure "DS1307 Pinout": component side with the text "Tiny RTC" at the top; 7-pin header at the right edge from top to bottom SQ, DS, SCL, SDA, VCC, GND, BAT (callouts 12 to 6), 5-pin header at the left edge from top to bottom DS, SCL, SDA, VCC, GND (callouts 1 to 5), each of the five roughly level with the pin of the same name.
- duinotech XC4450 instructions, wiring figure: the same board turned by 180 degrees (silk "P1" and "P2"), P1 at the left edge from top to bottom BAT, GND, VCC, SDA, SCL, DS, SQ, P2 at the right edge from top to bottom GND, VCC, SDA, SCL, DS, GND of P2 level with GND of P1.
Turned so that P1 is at the bottom, BAT is at the left in both.

The other view (mirror) is the back of the board.

## Sources
1. Last Minute Engineers, DS1307 RTC module tutorial, https://lastminuteengineers.com/ds1307-rtc-arduino-tutorial/ with the figure https://lastminuteengineers.com/wp-content/uploads/arduino/DS1307-RTC-Module-Pinout.png — pin list (SQW, DS, SCL, SDA, VCC, GND, BAT), operating voltage 4.5 to 5.5 V, DS1307 address 0x68, EEPROM 24C32 address 0x50, CR2032 backup cell, DS18B20 "optional" in the three holes marked U1. Text read, figure viewed. Accessed 2026-11-29.
2. duinotech, "Instructions for duinotech I2C module" (file XC4450-manualMain.pdf), PDF dated 2015-12-01, copy at https://cdn.hackaday.io/files/471322016495488/XC4450-manualMain.pdf — "Arduino Tiny RTC I2C module ... DS1307 ... 24C32 ... DS18B20 temperature sensor on board", pinout table (BAT "battery voltage, to monitor the battery voltage, or not connected"; GND; VCC "5V supply, power the module and charge the battery"; SDA; SCL; DS "DS18B20 temp. sensor one wire interface output"; SQ "square wave output, normally not used"), wiring figure. Text extracted, figure viewed. Accessed 2026-11-29.
3. Dallas Semiconductor / Maxim, DS1307 datasheet, copy at https://cdn.sparkfun.com/assets/5/3/1/1/3/DS1307.pdf — pin description: SQW/OUT outputs 1 Hz, 4 kHz, 8 kHz or 32 kHz, "open drain and requires an external pull-up resistor". Text extracted (the copy is partly scanned; the supply row was not readable). Accessed 2026-11-29.

Not used: Elecrow's wiki page "Tiny RTC" (fetched): it describes another board with a CR1225 cell and gives no pin table.

## Cross-check
The two figures show the same twelve pins in the same places. The two documents differ on two points, and the notes report both: the battery (Last Minute Engineers names a CR2032, duinotech says VCC charges the battery) and the DS18B20 (optional and not fitted, or on board). The supply of 4.5 to 5.5 V comes from Last Minute Engineers; duinotech says 5 V.

## Choices
- `rows` with two rows: P1 as the bottom row and P2 as the top row with one empty position at each end, because both figures show the P2 pins level with the P1 pins of the same name. The doc and notes say that the rows are separate headers at opposite edges.
- BAT is `power` (the positive pole of the backup cell), DS is `data` (1-Wire), SQ is `signal`.
- The charging path is reported, not asserted: it rests on one sentence of one vendor manual and was not checked on a schematic.
- Not covered: the DS1307 breakouts of Adafruit, SparkFun and DFRobot, Elecrow's Tiny RTC.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| BAT | BAT | power | Last Minute Engineers figure, callout 6; duinotech figure, P1 first pin, table "BAT" |
| VCC | VCC | power | Last Minute Engineers figure, callout 8; duinotech figure, P1 third pin, table "VCC 5V supply" |
| SDA | SDA | data | Last Minute Engineers figure, callout 9; duinotech figure, P1 fourth pin |
| SCL | SCL | data | Last Minute Engineers figure, callout 10; duinotech figure, P1 fifth pin |
| DS | DS | data | Last Minute Engineers figure, callout 11; duinotech table "DS" |
| SQ | SQ | signal | Last Minute Engineers figure, callout 12; duinotech table "SQ"; DS1307 datasheet SQW/OUT |
| GND.2 | GND | ground | Last Minute Engineers figure, callout 5; duinotech figure, P2 first pin |
| DS.2 | DS | data | Last Minute Engineers figure, callout 1; duinotech figure, P2 fifth pin |

UNVERIFIED: no document of the board's maker and no schematic. Whether a given board charges its cell, the pull-ups on the I2C lines and on SQ, and the supply range of the DS1307 from the maker's datasheet were not confirmed.
