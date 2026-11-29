# bmp280_module — GY-BMP280 (6-pin) / GY-BMP280 (6-polig)

Kind: cross-checked reproductions (three independent vendor documents for the header order; Bosch's datasheet for the chip). No document of the board's original maker exists that I could find.
Pins: 6; types: power 1, ground 1, data 3, signal 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VCC | VCC | Supply 3.3 V (chip: 1.71 to 3.6 V); not 5 V | Versorgung 3,3 V (Chip: 1,71 bis 3,6 V); nicht 5 V | power |
| GND | GND | Ground | Masse | ground |
| SCL | SCL | I2C clock; in SPI mode the clock SCK | I2C-Takt; im SPI-Betrieb der Takt SCK | data |
| SDA | SDA | I2C data; in SPI mode data into the chip (SDI, MOSI) | I2C-Daten; im SPI-Betrieb Daten in den Chip (SDI, MOSI) | data |
| CSB | CSB | Interface select and SPI chip select: high or open = I2C, low = SPI | Schnittstellenwahl und SPI-Chipauswahl: high oder offen = I2C, low = SPI | signal |
| SDO | SDO | I2C address select: low or open = 0x76, high = 0x77; in SPI mode data out (MISO) | I2C-Adresswahl: low oder offen = 0x76, high = 0x77; im SPI-Betrieb Datenausgang (MISO) | data |

The board prints names and no numbers; the pin "numbers" are the printed names. components101 and startingelectronics.org count them 1 to 6 from VCC.

## View
Written for the board seen from the component side (sensor facing you), header at the bottom edge: VCC, GND, SCL, SDA, CSB, SDO from left to right. `drawn: plug`.

Basis: Handson Technology user guide, figure "The BMP280 module pinout description": component side, six pads at the bottom edge, labels "VCC GND SCL SDA CSB SDO" under them from left to right; its hardware setup drawing shows the same board with the wires for 3.3 V, GND, A5 and A4 on the first four pads from the left. startingelectronics.org says its picture is "a top view of the GY-BMP280-3.3 module" and calls CSB pin 5 and SDO pin 6.

The other view (mirror) is the solder side: SDO ... VCC.

## Sources
1. Handson Technology, "BMP280 Barometric Pressure & Temperature Module", user guide, SKU SSR1043, https://handsontec.com/dataspecs/sensor/BMP280.pdf — brief data (operating voltage 1.8 to 3.3 V, default address 0x76), pinout picture, text "this module GY-BM E/P 280 comes as a six-pin module designed for 3.3-V operation; hence, you should add an external 3.3-V regulator (and a logic-level shifter)", SPI assignment "VCC-VCC/GND-GND/SCL-SCK/SDA-MOSI/CSB-SS/SDO-MISO", schematic (10 kΩ pull-ups on CSB, SDI and SCK to 3.3 V, 10 kΩ from SDO to ground, no regulator). Text extracted, figures viewed. Accessed 2026-11-29.
2. components101, "GY-BMP280 Module", https://components101.com/sensors/gy-bmp280-module — pin configuration 1 VCC, 2 GND, 3 SCL, 4 SDA, 5 CSB, 6 SDO; "operates from 3.3V ... must be driven with 3.3V logic levels"; no regulator or level shifter; SDO open = 0x76, SDO to Vcc = 0x77; CSB pulled up on the board. Text read. Accessed 2026-11-29.
3. startingelectronics.org, "GY-BMP280-3.3 Pressure Sensor Module Pinout", https://startingelectronics.org/pinout/GY-BMP280-pressure-sensor-module/ — top view; "the BMP280 device is NOT 5V tolerant"; pin 5 (CSB) to Vcc for I2C, done by an on-board pull-up; pin 6 (SDO) pulled low by an on-board resistor, 0x76 open, 0x77 at Vcc. Text read (the pin names are in the picture, which was not viewed). Accessed 2026-11-29.
4. Bosch Sensortec, "BMP280 – Data sheet", BST-BMP280-DS001, revision 1.26, October 2021, https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bmp280-ds001.pdf — section 1 (VDD 1.71 to 3.6 V, VDDIO 1.2 to 3.6 V), section 2 (4.25 V at the supply pins, VDDIO + 0.3 V at the interface pins), section 5.1 (CSB at VDDIO selects I2C), section 5.2 (SDO to GND = 0x76, to VDDIO = 0x77; SDO must not float). Text extracted. Accessed 2026-11-29.

## Cross-check
The three vendor documents agree on the six names and the order. Supply: Handson's text and schematic, components101 and startingelectronics.org say 3.3 V without regulator; Handson's pinout picture alone prints "VCC: +3.3V/5V", which contradicts its own text and Bosch's absolute maximum of 4.25 V. The catalog says 3.3 V only and names the contradiction. Pull-ups and the pull-down on SDO: Handson's schematic, confirmed in words by components101 (CSB) and startingelectronics.org (CSB, SDO).

## Choices
- One `rows` row, `drawn: plug`, component-side view; numbers are the printed names.
- SCL, SDA and SDO are `data` (bus lines in SPI mode; SDO sets the address in I2C mode), CSB is `signal`.
- Not covered: the 4-pin board with regulator (item `bme280_module`), Adafruit's and SparkFun's BMP280 boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VCC | VCC | power | Handson pinout picture, leftmost pad "VCC"; components101 table, pin 1 |
| SCL | SCL | data | Handson pinout picture, third pad; components101 table, pin 3 |
| CSB | CSB | signal | Handson pinout picture, fifth pad; components101 pin 5; startingelectronics.org "Pin 5 of the module (CSB)" |
| SDO | SDO | data | Handson pinout picture, sixth pad; components101 pin 6; startingelectronics.org "pin 6 of the module (SDO)" |

UNVERIFIED: no document of the board's maker. Whether every clone carries the pull-up on CSB and the pull-down on SDO was not confirmed; Bosch says SDO must not float.
