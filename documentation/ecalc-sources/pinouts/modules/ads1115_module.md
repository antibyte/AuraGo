# ads1115_module — ADS1115 module (10-pin) / ADS1115-Modul (10-polig)

Kind: cross-checked reproductions (two independent vendor documents for the header order, a third for the circuit; TI's datasheet for the chip). No document of the board's original maker exists that I could find.
Pins: 10; types: power 1, ground 1, data 2, signal 6

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VDD | VDD | Supply 2.0 to 5.5 V; also the level of the I2C pull-ups | Versorgung 2,0 bis 5,5 V; zugleich der Pegel der I2C-Pull-ups | power |
| GND | GND | Ground | Masse | ground |
| SCL | SCL | I2C clock | I2C-Takt | data |
| SDA | SDA | I2C data | I2C-Daten | data |
| ADDR | ADDR | I2C address select: GND or open = 0x48, VDD = 0x49, SDA = 0x4A, SCL = 0x4B | I2C-Adresswahl: GND oder offen = 0x48, VDD = 0x49, SDA = 0x4A, SCL = 0x4B | signal |
| ALRT | ALRT | ALERT/RDY: comparator output or conversion ready, open drain | ALERT/RDY: Komparatorausgang oder Wandlung fertig, Open Drain | signal |
| A0 | A0 | Analog input AIN0, at most VDD + 0.3 V | Analogeingang AIN0, höchstens VDD + 0,3 V | signal |
| A1 | A1 | Analog input AIN1, at most VDD + 0.3 V | Analogeingang AIN1, höchstens VDD + 0,3 V | signal |
| A2 | A2 | Analog input AIN2, at most VDD + 0.3 V | Analogeingang AIN2, höchstens VDD + 0,3 V | signal |
| A3 | A3 | Analog input AIN3, at most VDD + 0.3 V | Analogeingang AIN3, höchstens VDD + 0,3 V | signal |

The board prints names and no numbers; the pin "numbers" are the printed names.

## View
Written for the board seen from the component side (chip facing you), header at the bottom edge: VDD, GND, SCL, SDA, ADDR, ALRT, A0, A1, A2, A3 from left to right. `drawn: plug`.

Basis: Joy-IT SensorKit, photo of the KY-053: component side, header along the far edge, silk beside the pads reading (from the left of the photo) A3, A2, A1, A0, ALRT, ADDR, SDA, SCL, GND, VDD. Turned so that the header is at the bottom, VDD is at the left. how2electronics lists the module pins 1 to 10 in the same order starting with VDD.

The other view (mirror) is the solder side: A3 ... VDD.

## Sources
1. Joy-IT, SensorKit page KY-053, https://sensorkit.joy-it.net/en/sensors/ky-053 with the photo https://sensorkit.joy-it.net/files/files/sensors/KY-053/358px-KY-0053.png — technical data (operating voltage 2 V to 5.5 V, I2C address 0x48 to 0x4B), pin tables (+V, GND, SCL, SDA, ADDR, ALRT, A0 to A3), address table (ADDR to GND 0x48, VDD 0x49, SDA 0x4A, SCL 0x4B). Text read, photo viewed. Accessed 2026-11-29.
2. how2electronics, "How to use ADS1115 16-Bit ADC Module with ESP32", https://how2electronics.com/how-to-use-ads1115-16-bit-adc-module-with-esp32/ — module pinout table 1 VDD, 2 GND, 3 SCL, 4 SDA, 5 ADDR, 6 ALERT/RDY, 7 to 10 AIN0 to AIN3; "the ADDR pin is pulled down to the ground by a 10K resistor by default"; "10K ohm pull-up resistors on both the I2C and Alert pins". Text read. Accessed 2026-11-29.
3. Silicon Chip (reprinted in Practical Electronics, October 2024), "Electronic Modules: 16-bit precision 4-input ADC", https://siliconchip.com.au/Issue/PE/2024/October/Electronic+Modules+-+16-bit+precision+4-input+ADC — 10-pin SIL header; three pull-up resistors from SDA, SCL and ALRT/RDY to Vdd; ADDR "connected to ground by a 10k" resistor, address 48h; supply 2.0 to 5.5 V. Text read (the article does not list the header order). Accessed 2026-11-29.
4. Texas Instruments, ADS1113, ADS1114, ADS1115 datasheet, SBAS444E, May 2009, revised December 2024, https://www.ti.com/lit/ds/symlink/ads1115.pdf — supply 2.0 to 5.5 V; pin functions (ALERT/RDY: comparator output or conversion ready, open-drain); absolute maximum ratings (digital inputs SDA, SCL, ADDR, ALERT/RDY up to 5.5 V; analog inputs GND - 0.3 V to VDD + 0.3 V); table 7-2 (ADDR to GND 1001000b, VDD 1001001b, SDA 1001010b, SCL 1001011b). Text extracted. Accessed 2026-11-29.

Not opened: Last Minute Engineers has no ADS1115 page at the guessed address (HTTP 404); az-delivery.de (host not resolved).

## Cross-check
Joy-IT (photo and tables) and how2electronics (table) agree on the ten pins and their order. The address table is the same at Joy-IT and TI. The pull-down on ADDR and the pull-ups to VDD are stated by how2electronics and Silicon Chip independently.

## Choices
- One `rows` row, `drawn: plug`, component-side view; numbers are the printed names.
- SCL and SDA are `data`; ADDR, ALRT and the four analog inputs are `signal`.
- Not covered: Adafruit's ADS1115 board and other layouts; the ADS1015 version of the board.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VDD | VDD | power | Joy-IT photo, silk "VDD" at the end pad; how2electronics table, pin 1 |
| SCL | SCL | data | Joy-IT photo, third pad; how2electronics pin 3 |
| ADDR | ADDR | signal | Joy-IT photo, fifth pad, and address table; how2electronics pin 5; TI table 7-2 |
| ALRT | ALRT | signal | Joy-IT photo, sixth pad; how2electronics pin 6 "ALERT/RDY" |
| A0 | A0 | signal | Joy-IT photo, seventh pad; how2electronics pin 7 "AIN0" |
| A3 | A3 | signal | Joy-IT photo, last pad; how2electronics pin 10 "AIN3" |

UNVERIFIED: no document of the board's maker. The resistor values rest on the two articles, not on a schematic that was viewed.
