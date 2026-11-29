# dht11_module — DHT11 module (3-pin) / DHT11-Modul (3-polig)

Kind: cross-checked reproductions (two independent vendor documents per carrier; Aosong's product manual for the sensor). The carriers have no maker document.
Pins: 3 per variant; types: power 1, ground 1, data 1

## Pins
Positions 1 to 3 count from the left, module seen from the front (sensor grille facing you), pins down.

Variant `plus_out_minus` (carrier with the silk "+ out -"):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | + | Supply VCC, 3.3 to 5.5 V | Versorgung VCC, 3,3 bis 5,5 V | power |
| 2 | OUT | Single-bus data line, pull-up on the board | Eindraht-Datenleitung, Pull-up auf der Platine | data |
| 3 | - | Ground | Masse | ground |

Variant `ky015` (KY-015, silk "S" and "-"):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | S | Single-bus data line (signal), pull-up on the board | Eindraht-Datenleitung (Signal), Pull-up auf der Platine | data |
| 2 | +V | Supply, 3.3 to 5.5 V (middle pin, not marked) | Versorgung, 3,3 bis 5,5 V (mittlerer Pin, ohne Aufdruck) | power |
| 3 | - | Ground | Masse | ground |

## View
Written for the module seen from the front (blue sensor with its grille facing you), header pins pointing down. `drawn: plug`. The other view (mirror) is the back of the board.

Basis:
- `plus_out_minus`: Last Minute Engineers, figure "DHT11 Module Pinout": front view, pins down, silk "+ out -" above the header, callouts 1 VCC (left), 2 OUT, 3 GND (right). components101, pinout figure: the module from the front, pins down, silk "+ out -", callouts "Vcc (1)", "Data (2)", "Ground (3)" from left to right.
- `ky015`: Joy-IT SensorKit, product photo: the board lies flat, grille up, the angled header at the right end; the silk "S" stands at the pin nearest to the viewer. Turned so that the pins point down, that pin is the left one. The pin tables of the page list Signal, +V, GND. arduinomodules.info names the pins "S", "middle" and "-": the middle pin is the supply, so S and - are the two ends, and with S at the left the ground is at the right.

## Sources
1. Last Minute Engineers, DHT11 module tutorial, https://lastminuteengineers.com/dht11-module-arduino-tutorial/ and its figure https://lastminuteengineers.com/wp-content/uploads/arduino/DHT11-Module-Pinout.png — pinout (+ (VCC), Out, - (GND)), "The module can run on 3.3V to 5.5V", pull-up resistor and decoupling capacitor on the module. Text read, figure viewed. Accessed 2026-11-29.
2. components101, "DHT11 – Temperature and Humidity Sensor", https://components101.com/sensors/dht11-temperature-sensor — pin tables for the sensor (1 Vcc, 2 Data, 3 NC, 4 Ground) and the module (1 Vcc, 2 Data, 3 Ground), figure with both, "the module will have a filtering capacitor and pull-up resistor inbuilt". Text read, figure viewed. Accessed 2026-11-29.
3. Joy-IT, SensorKit page KY-015, https://sensorkit.joy-it.net/en/sensors/ky-015 with the photo https://sensorkit.joy-it.net/files/files/sensors/KY-015/KY-015.png — pin assignment tables (Signal, +V, GND for Arduino, Raspberry Pi, micro:bit, Pico), photo with the silk "S" and a resistor marked 103. Text read, photo viewed. Accessed 2026-11-29.
4. arduinomodules.info, "KY-015 Temperature and Humidity Sensor Module", https://arduinomodules.info/ky-015-temperature-humidity-sensor-module/ — pinout table "S: data signal, middle: power supply (3.3 V – 5.5 V), –: ground"; "Pin order on DHT11-based modules is not standardised". Text read. Product photo https://arduinomodules.info/wp-content/uploads/KY-015_temperature_humidity_sensor_module.jpg and Fritzing part image https://arduinomodules.info/wp-content/uploads/KY-015_fritzing_custom_part_image.png, both viewed by the review of 2026-11-29: the board from the front (grille facing the viewer, pins down, "Keyes" on the board) with the silk "S" at the left pin and "-" at the right pin; the resistor R1 is marked 103 in the Fritzing image. Accessed 2026-11-29.
5. Aosong (Guangzhou) Electronics Co., Ltd., DHT11 product manual, version V1.3 of 2017-03-31, English copy at https://akizukidenshi.com/goodsaffix/DHT11_20180119.pdf — pin list "1. VDD power supply 3.3 ~ 5.5V DC, 2. DATA serial DATA, single bus, 3. NC empty feet, 4. GND", electrical characteristics 3.3 to 5.5 V, pull-up of about 4.7 kΩ, reading interval of more than 2 seconds. Text extracted. Accessed 2026-11-29.
6. AZ-Delivery Vertriebs GmbH, "DHT11 Temperatursensor Datenblatt" (bare 4-pin sensor), https://cdn.shopify.com/s/files/1/1509/1638/files/DHT11_Temperatursensor_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf — VCC first pin, DATA second, NC third, GND fourth; supply 3.3 to 5.5 V; 10 kΩ pull-up needed on the bare sensor. Text extracted. Accessed 2026-11-29.

Not opened: the copy of the DHT11 sheet at mouser.com (timeout).

## Cross-check
- `plus_out_minus`: both sources show the same order in the same view.
- `ky015`: both sources agree on S = data, middle = supply, - = ground; the side of S in the view rests on Joy-IT's photo and, since the review of 2026-11-29, on the front photo of arduinomodules.info, which shows S at the left directly in the stated view.
- The pull-up on the carriers: all four carrier sources state one. Its value differs: arduinomodules.info says 1 kΩ, Joy-IT's photo shows a part marked 103 (10 kΩ). No value is given in the catalog.
- Supply: Aosong 3.3 to 5.5 V; components101 prints 3.5 to 5.5 V, AZ-Delivery 3.3 to 5.5 V, Last Minute Engineers 3.3 to 5.5 V. The catalog follows Aosong.
- Bare sensor: Aosong, components101 and AZ-Delivery agree on 1 VDD, 2 DATA, 3 NC, 4 GND, the same order as `dht22`.

## Choices
- `variants` with the shared pin numbers 1, 2, 3 (positions in the stated view), because the two carriers print different names and the loader needs the same numbers in every variant. The printed labels are the pin names.
- The data pin is `data`, as in `dht22`.
- Not covered: other carriers (for example boards with the ground at the left); the note warns that the order is not standardised and that the silk screen decides.

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| plus_out_minus | 1 | + | power | Last Minute Engineers figure, callout 1 VCC at the left; components101 figure "Vcc (1)" |
| plus_out_minus | 2 | OUT | data | Last Minute Engineers figure, callout 2 OUT; components101 "Data (2)" |
| plus_out_minus | 3 | - | ground | Last Minute Engineers figure, callout 3 GND at the right; components101 "Ground (3)" |
| ky015 | 1 | S | data | Joy-IT photo, silk "S" at the end pin; arduinomodules.info "S: Data signal" |
| ky015 | 2 | +V | power | Joy-IT tables "+V"; arduinomodules.info "middle: Power supply" |
| ky015 | 3 | - | ground | Joy-IT tables "GND"; arduinomodules.info "–: Ground (GND)" |

UNVERIFIED: no maker document for either carrier. Further carrier layouts were not verified.
