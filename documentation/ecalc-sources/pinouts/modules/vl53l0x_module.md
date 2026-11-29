# vl53l0x_module — VL53L0X time-of-flight module (6-pin) / VL53L0X-Laufzeitsensor-Modul (6-polig)

Kind: cross-checked reproductions (two independent vendor documents for the header order; ST's datasheet for the chip). No document of the board's original maker exists that I could find.
Pins: 6; types: power 1, ground 1, data 2, signal 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VIN | VIN | Supply 2.6 to 5.5 V, input of the on-board regulator (printed VCC on some boards) | Versorgung 2,6 bis 5,5 V, Eingang des Reglers auf der Platine (auf manchen Platinen VCC) | power |
| GND | GND | Ground | Masse | ground |
| SCL | SCL | I2C clock, level-shifted to VIN | I2C-Takt, auf VIN pegelgewandelt | data |
| SDA | SDA | I2C data, level-shifted to VIN | I2C-Daten, auf VIN pegelgewandelt | data |
| GPIO1 | GPIO1 | Interrupt output of the sensor (open drain), not level-shifted | Interrupt-Ausgang des Sensors (Open Drain), nicht pegelgewandelt | signal |
| XSHUT | XSHUT | Shutdown input, active low; pulled up on the board, not level-shifted | Abschalteingang, aktiv low; auf der Platine hochgezogen, nicht pegelgewandelt | signal |

The board prints names and no numbers; the pin "numbers" are the printed names.

## View
Written for the board seen from the sensor side (the side with the VL53L0X and the silk screen), header at the bottom edge: VIN, GND, SCL, SDA, GPIO1, XSHUT from left to right. `drawn: plug`.

Basis: SunFounder's photo of the module (black board marked "VL53L0X-V2", mounting hole at each end): sensor side, header at the top edge, the silk under the pins reading XSHUT, GPIO1, SDA, SCL, GND, VIN from left to right. Turned so that the header is at the bottom, VIN is at the left.

AZ-Delivery's drawing shows a board of the same outline with the header at the right edge and, from top to bottom, VCC, GND, SCL, SDA, GPIO1, XSHUT. Turned so that the header is at the bottom, VCC is at the right: the same sequence, but mirrored against SunFounder's photo. The drawing shows a regulator and passive parts and no sensor, so it is read as the other side of the board; that reading is not confirmed by the document. The sequence along the header is certain, the side it is seen from rests on SunFounder's photo.

## Sources
1. SunFounder, Universal Maker Sensor Kit documentation, VL53L0X module page, https://docs.sunfounder.com/projects/umsk/en/latest/01_components_basic/21-component_VL53L0X.html with the photo https://docs.sunfounder.com/projects/umsk/en/latest/_images/21_VL53L0X_module.png — pin descriptions (VIN power pin; GPIO1 "Programmable interrupt output. This output is not level-shifted."; XSHUT "active-low shutdown input ... This input is not level-shifted."), supply 3.3 V or 5 V. Text read, photo viewed. Accessed 2026-11-29.
2. AZ-Delivery Vertriebs GmbH, "VL53L0X Time of Flight Sensor Datenblatt" (PDF created 2020-12-16), https://cdn.shopify.com/s/files/1/1509/1638/files/VL53L0X_Time_of_Flight_Sensor_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf — "1. Specifications" (operating voltage 2.7 to 5 V DC; default I2C address 0x29, changeable through software), "2. Pinout" (drawing; table: VCC "main 2.6V to 5.5V power supply connection. The SCL and SDA level shifters pull the I2C lines high to this level"; XSHUT "the board pulls it up ... Driving this pin low puts the sensor into hardware standby. This input is not level-shifted."; GPIO1 "not level-shifted"), "3. Connection Diagram". Text extracted, drawing viewed. Accessed 2026-11-29.
3. STMicroelectronics, VL53L0X datasheet, DocID029104 Rev 2, April 2018, copy at https://www.pololu.com/file/0J1187/VL53L0X.pdf — technical specification (operating voltage 2.6 to 3.5 V), device pinout (XSHUT: "Xshutdown pin, Active LOW"; GPIO1: "Interrupt output. Open drain output."), figure 14 (I2C device address 0x52, the 8-bit form of 0x29), application schematic notes. Text extracted. Accessed 2026-11-29.
4. espboards.dev, "GY-530 VL53L0X Time-of-Flight Sensor", https://www.espboards.dev/sensors/gy530/ with the figure https://cdn.espboards.net/sensors/gy530/pinout-573.png — "Onboard 2.8V regulator and I²C level shifters"; its figure shows another board, with VIN, GND, SCL, SDA on one edge. Text read, figure viewed; used only for the regulator voltage and as evidence that other layouts exist. Accessed 2026-11-29.

Not opened: st.com (timeout), Last Minute Engineers and Electropeak (no page at the guessed addresses), the Joy-IT product page (only the product overview was returned).

## Cross-check
SunFounder and AZ-Delivery give the same six signals in the same sequence, and both say that GPIO1 and XSHUT are not level-shifted. Supply: 2.6 to 5.5 V in AZ-Delivery's pin table (2.7 to 5 V in its specification list), "3.3V or 5V" at SunFounder. AZ-Delivery's pin text is close to Pololu's text for its own carrier board, so the electrical details may describe that design; the note on XSHUT is marked as an inference.

## Choices
- One `rows` row, `drawn: plug`, sensor-side view; numbers are the names printed on SunFounder's board (AZ-Delivery prints VCC for VIN).
- SCL and SDA are `data`; GPIO1 and XSHUT are `signal`.
- Not covered: the boards of Adafruit and Pololu, boards with the pins on two edges, the VL53L1X.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VIN | VIN | power | SunFounder photo, silk "VIN" at the end pin; AZ-Delivery drawing "Power Supply - VCC", first pin |
| GND | GND | ground | SunFounder photo, second pin; AZ-Delivery drawing "Ground - GND" |
| SCL | SCL | data | SunFounder photo, third pin; AZ-Delivery drawing "I2C Serial Clock Line - SCL" |
| SDA | SDA | data | SunFounder photo, fourth pin; AZ-Delivery drawing "I2C Serial Data Line - SDA" |
| GPIO1 | GPIO1 | signal | SunFounder photo, fifth pin; AZ-Delivery drawing "Programmable Interrupt Output - GPIO1"; ST device pinout |
| XSHUT | XSHUT | signal | SunFounder photo, sixth pin; AZ-Delivery drawing "Shutdown Input - XSHUT"; ST device pinout |

UNVERIFIED: no document of the board's maker. Which side AZ-Delivery's drawing shows. The regulator voltage (2.8 V) rests on one site. The advice not to drive XSHUT high from 5 V is an inference from the levels.
