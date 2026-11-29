# bme280_module — GY-BME280 (4-pin, I2C) / GY-BME280 (4-polig, I2C)

Kind: cross-checked reproductions (two independent vendor documents for the header order; Bosch's datasheet for the chip). No document of the board's original maker exists that I could find.
Pins: 4; types: power 1, ground 1, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VIN | VIN | Supply 3.3 to 5 V, input of the on-board 3.3 V regulator | Versorgung 3,3 bis 5 V, Eingang des 3,3-V-Reglers auf der Platine | power |
| GND | GND | Ground | Masse | ground |
| SCL | SCL | I2C clock, through the level translator | I2C-Takt, über den Pegelwandler | data |
| SDA | SDA | I2C data, through the level translator | I2C-Daten, über den Pegelwandler | data |

The board prints names and no numbers; the pin "numbers" are the printed names.

## View
Written for the board seen from the component side (sensor facing you), header at the bottom edge: VIN, GND, SCL, SDA from left to right. `drawn: plug`.

Basis: AZ-Delivery datasheet, "2. Pinout": photo of the component side with the four pads along one edge and the silk "VIN GND SCL SDA" beside them (the silk also reads "BME/BMP280"); in the photo the pads run from top to bottom at the left edge, VIN at the top. Turned so that the pads are at the bottom, VIN is at the left. Last Minute Engineers lists the pins in the same order.

The other view (mirror) is the solder side: SDA, SCL, GND, VIN.

## Sources
1. AZ-Delivery Vertriebs GmbH, "GY-BME280 Barometrischer Sensor Modul Datenblatt" (PDF created 2020-12-17), https://cdn.shopify.com/s/files/1/1509/1638/files/BME280_Barometrischer_Sensor_Modul_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf — page 3 "1. Specifications" (operating voltage from 3.3 V to 5 V DC), page 4 "2. Pinout" (photo; "The sensor has an on-board LM6206 3.3V voltage regulator and a voltage level translator"), pages 5 and 6 "3. Connection Diagram" (VIN, GND, SCL to A5, SDA to A4). Text extracted, photo viewed. Accessed 2026-11-29.
2. Last Minute Engineers, BME280 module tutorial, https://lastminuteengineers.com/bme280-arduino-tutorial/ — hardware overview ("on-board LM6206 3.3V regulator and I2C Voltage Level Translator", input voltage 3.3 V to 5 V, default address 0x76, solder jumper for 0x77) and the pinout list VIN, GND, SCL, SDA ("only 4 pins"). Text read. Accessed 2026-11-29.
3. Bosch Sensortec, "BME280 – Data sheet", BST-BME280-DS002, revision 1.24, February 2024, https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf — section 1.1 (VDD 1.71 to 3.6 V, VDDIO 1.2 to 3.6 V), section 2 (absolute maximum 4.25 V at the supply pins, VDDIO + 0.3 V at the interface pins), section 6.2 (address 111011x: SDO to GND = 0x76, to VDDIO = 0x77; CSB must be at VDDIO for I2C). Text extracted. Accessed 2026-11-29.
4. For the 6-pin version: ProtoSupplies, "GY-BME280 Pressure Humidity Temperature Sensor Module", https://protosupplies.com/product/gy-bme280-pressure-humidity-temperature-sensor-module/ — 1 x 6 header VCC, GND, SCL, SDA, CSB, SDO; "3.3V operation only while the BME280 I2C module has a built in regulator and logic level shifters"; 10 kΩ pull-up on CSB, weak pull-down on SDO, 0x76 default. And Handson Technology, BMP280 user guide (see `bmp280_module`), whose schematic labels the chip "BME280/BMP280" and calls the board "GY-BM E/P 280". Both read. Accessed 2026-11-29.

## Cross-check
AZ-Delivery and Last Minute Engineers agree on the four names, their order, the 3.3 to 5 V supply, the LM6206 regulator and the level translator. The address 0x76 and the solder jumper come from Last Minute Engineers alone; Bosch confirms the two possible addresses. The statement that the board is sold with either chip rests on the silk "BME/BMP280" in AZ-Delivery's photo.

## Choices
- One `rows` row, `drawn: plug`, component-side view; numbers are the printed names.
- SCL and SDA are `data`.
- The 6-pin version is not a variant (other pin set); the notes say what it adds and point to `bmp280_module`.
- Not covered: Adafruit and SparkFun BME280 boards, which are other boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VIN | VIN | power | AZ-Delivery page 4 photo, silk "VIN" at the first pad; Last Minute Engineers pinout, "VIN supplies power to the module" |
| GND | GND | ground | AZ-Delivery photo, second pad; Last Minute Engineers pinout |
| SCL | SCL | data | AZ-Delivery photo, third pad, and connection table SCL to A5; Last Minute Engineers pinout |
| SDA | SDA | data | AZ-Delivery photo, fourth pad, and connection table SDA to A4; Last Minute Engineers pinout |

UNVERIFIED: no document of the board's maker. The address jumper rests on one source. Boards with the same look but without regulator may exist; the silk screen and the parts on the board decide.
