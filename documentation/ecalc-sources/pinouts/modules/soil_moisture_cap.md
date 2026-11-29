# soil_moisture_cap — Capacitive soil moisture sensor v1.2 (3-pin) / Kapazitiver Bodenfeuchtesensor v1.2 (3-polig)

Kind: cross-checked reproductions (two independent vendor documents with drawings). No document of the board's original maker exists that I could find.
Pins: 3; types: power 1, ground 1, signal 1

## Pins
| No. | Name | Function (en) | Function (de) | Type | Wire |
| --- | --- | --- | --- | --- | --- |
| GND | GND | Ground | Masse | ground | black |
| VCC | VCC | Supply 3.3 to 5.5 V | Versorgung 3,3 bis 5,5 V | power | red |
| AOUT | AOUT | Analog output: voltage falls as the soil gets wetter | Analogausgang: Spannung sinkt, wenn die Erde feuchter wird | signal | |

The board prints names and no numbers; the pin "numbers" are the printed names (Last Minute Engineers' figure shows the misprint "AUOT" on the board).

## View
Written for the sensor seen from the printed side (the side with the text and the parts), probe pointing down, connector at the top: GND, VCC, AOUT from left to right. `drawn: plug`.

Basis:
- Last Minute Engineers, figure "Capacitive Soil Moisture Sensor Pinout" (board printed "v2.0"): printed side, probe tip at the left, connector at the right end, silk and callouts from top to bottom 1 GND, 2 VCC, 3 AOUT.
- AZ-Delivery, drawing in "2. Pinout" (board printed "Capacitive Soil Moisture Sensor v1.2"): printed side, connector at the left end, probe tip at the right, from top to bottom AOUT, VCC, GND.
The two drawings are the same board turned by 180 degrees. Turned so that the probe points down, GND is at the left in both.

The other view (mirror) is the back: AOUT, VCC, GND.

## Sources
1. Last Minute Engineers, capacitive soil moisture sensor tutorial, https://lastminuteengineers.com/capacitive-soil-moisture-sensor-arduino/ with the figure https://lastminuteengineers.com/wp-content/uploads/arduino/Capacitive-Soil-Moisture-Sensor-Pinout.png — pinout with wire colours (VCC red, GND black, AOUT yellow), operating voltage 3.3 to 5.5 V, on-board 3.3 V regulator, 555 oscillator, output about 1.5 V (wet) to 3 V (dry) at 5 V, limit line for the insertion depth. Text read, figure viewed. Accessed 2026-11-29.
2. AZ-Delivery Vertriebs GmbH, "Bodenfeuchtesensor Hygrometer Modul V1.2 Datenblatt" (PDF created 2020-12-21), https://cdn.shopify.com/s/files/1/1509/1638/files/Hygrometer_V1.2_Sensor_Modul_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf — "1. Specifications" (power supply voltage 5 V, analog output, 3-wire cable), "2. Pinout" (drawing), "3. Connection Diagram" (GND black wire, VCC red wire to 5V, AOUT blue wire to A0). Text extracted, drawing viewed. Accessed 2026-11-29.
3. DFRobot, wiki "Capacitive Soil Moisture Sensor SKU SEN0193", https://wiki.dfrobot.com/Capacitive_Soil_Moisture_Sensor_SKU_SEN0193 — DFRobot's own sensor with the same kind of connector (PH2.0-3P): operating voltage 3.3 to 5.5 V, output 0 to 3.0 V, on-board regulator. Text read; the page has no pin table, and it is not evidence for the unbranded board. Accessed 2026-11-29.

## Cross-check
Both drawings give the same order. Supply: 3.3 to 5.5 V with a regulator (Last Minute Engineers) against 5 V (AZ-Delivery); the catalog quotes both. Cable colours: GND black and VCC red in both, the signal wire yellow in one and blue in the other, so only the two agreed colours are set as `wire`.

## Choices
- One `rows` row, `drawn: plug`, printed side with the probe down; numbers are the printed names.
- AOUT is `signal` (analog).
- `wire` on GND and VCC only; the cable is a loose accessory, and the note says that the signal colour differs.
- Not covered: resistive (fork) soil probes, boards with an I2C interface.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| GND | GND | ground | Last Minute Engineers figure, contact 1 "GND"; AZ-Delivery drawing "Ground - GND" |
| VCC | VCC | power | Last Minute Engineers figure, contact 2 "VCC"; AZ-Delivery drawing "Power Supply - VCC" |
| AOUT | AOUT | signal | Last Minute Engineers figure, contact 3 "AOUT"; AZ-Delivery drawing "Analog Output - AOUT" |

UNVERIFIED: no document of the board's maker and no schematic. Whether every board carries the 3.3 V regulator, and therefore the output range at 5 V, was not confirmed.
