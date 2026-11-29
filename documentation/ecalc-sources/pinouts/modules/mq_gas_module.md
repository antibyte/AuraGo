# mq_gas_module — MQ-2 gas sensor module (4-pin) / MQ-2-Gassensor-Modul (4-polig)

Kind: cross-checked reproductions for the blue board (two independent sites with figures); maker document for the Joy-IT board (Joy-IT's own photo and manual). The blue board has no maker document.
Pins: 4 per variant; types: power 1, ground 1, signal 2

## Pins
Positions 1 to 4 count from the left, module seen from the sensor side (metal mesh of the sensor facing you), header at the bottom.

Variant `mq_blue` (blue board printed "MQ Sensor", silk AO DO GND VCC):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VCC | Supply 5 V | Versorgung 5 V | power |
| 2 | GND | Ground | Masse | ground |
| 3 | DO | Digital output of the comparator: low when the gas is above the threshold, 5 V level | Digitalausgang des Komparators: low wenn das Gas über der Schwelle liegt, 5-V-Pegel | signal |
| 4 | AO | Analog output: voltage rises with the gas concentration, 0 to 5 V | Analogausgang: Spannung steigt mit der Gaskonzentration, 0 bis 5 V | signal |

Variant `joyit_sen_mq2` (Joy-IT SEN-MQ2, black board):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | VCC | Supply 5 V | Versorgung 5 V | power |
| 3 | D0 | Digital output: threshold set with the trimmer, 5 V level | Digitalausgang: Schwelle mit dem Trimmer einstellbar, 5-V-Pegel | signal |
| 4 | A0 | Analog output, up to the supply voltage | Analogausgang, bis zur Versorgungsspannung | signal |

## View
Written for the module seen from the sensor side, header at the bottom edge. `drawn: plug`. The other view (mirror) is the back of the board with the trimmer and the comparator.

Basis:
- `mq_blue`: Last Minute Engineers, figure "MQ2 Pinout": sensor side, header at the bottom, callouts 1 VCC, 2 GND, 3 D0, 4 A0 from left to right. components101, figure of the module: the back (trimmer, comparator, "MQ Sensor" silk) with the header at the right edge and, from top to bottom, 1 Vcc(+5V), 2 Ground, 3 Digital Out, 4 Analog out. Seen from the back with the header at the bottom that is AO, DO, GND, VCC from left to right, the mirror image of Last Minute Engineers' sensor-side figure: the two agree.
- `joyit_sen_mq2`: Joy-IT product photo SEN-MQ2-2.png: sensor side, header at the top edge, silk behind the pins reading A0, D0, VCC, GND from left to right (GND is clear, the other three are partly hidden by the pins). Turned so that the header is at the bottom: GND, VCC, D0, A0. The wiring table of Joy-IT's manual lists the sensor pins in the order GND, VCC, D0, A0.

## Sources
1. Last Minute Engineers, MQ2 gas sensor module tutorial, https://lastminuteengineers.com/mq2-gas-senser-arduino-tutorial/ with the figure https://lastminuteengineers.com/wp-content/uploads/arduino/MQ2-Gas-Sensor-Module-Pinout.png — pinout, 5 V supply, heating consumption below 800 mW, LM393 comparator and trimmer, DO "outputs a LOW signal when the gas concentration is above the threshold", power and status LED, warm-up. Text read, figure viewed. Accessed 2026-11-29.
2. components101, "MQ-2 Gas Sensor", https://components101.com/sensors/mq2-gas-sensor with the figure https://components101.com/sites/default/files/component_pin/MQ2-Gas-sensor-Pinout.jpg — module pin table (1 Vcc +5V, 2 Ground, 3 Digital Out, 4 Analog Out "0-5V analog voltage"), "Digital Output Voltage: 0V or 5V (TTL Logic)". Text read, figure viewed. Accessed 2026-11-29.
3. Joy-IT (SIMAC Electronics GmbH), product page "SEN-MQ2", https://joy-it.net/en/products/SEN-MQ2 with the photo https://joy-it.net/files/files/Produkte/SEN-MQ2/SEN-MQ2-2.png, and "Combination manual for gas sensors SEN-MQ" of 2024-12-20, https://joy-it.net/files/files/Produkte/SEN-MQ2/SEN-MQ_Manual_2024-12-20.pdf — pins (VCC 5 V, GND, AOUT, DOUT), device overview (SEN-MQ-2 to SEN-MQ-8 and SEN-MQ-135: "Connection and programming are the same for all sensors"), "The pin assignment may differ between the individual sensors. Please always adhere to the pin assignment printed on the board.", wiring table with a level converter for D0 and an ADC for A0, warm-up phase, trimmer for the digital output. Text extracted, photo viewed (enlarged crop of the header). Accessed 2026-11-29.

## Cross-check
The blue board: both sources agree after mirroring. The Joy-IT board has supply and ground in the opposite order; this is a different board, not a contradiction, and Joy-IT itself warns that the assignment differs between sensors. Supply 5 V in all three. The level of the outputs (up to 5 V) comes from components101 and from Joy-IT's use of a level converter.

## Choices
- `variants` with the shared pin numbers 1 to 4 (positions in the stated view), because the two boards carry the same four signals in different places and the loader needs the same numbers in every variant.
- AO and DO are `signal`.
- Other MQ types are named in the notes only as far as read: the board is printed "MQ Sensor" without a type (components101 figure), and Joy-IT says the connection is the same for its series; no pin order of another type was verified.

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| mq_blue | 1 | VCC | power | Last Minute Engineers figure, callout 1 at the left; components101 figure, pin 1 "Vcc(+5V)" |
| mq_blue | 2 | GND | ground | Last Minute Engineers figure, callout 2; components101 pin 2 |
| mq_blue | 3 | DO | signal | Last Minute Engineers figure, callout 3 "D0"; components101 pin 3 "Digital Out" |
| mq_blue | 4 | AO | signal | Last Minute Engineers figure, callout 4 "A0"; components101 pin 4 "Analog out" |
| joyit_sen_mq2 | 1 | GND | ground | Joy-IT photo, silk "GND" at the end pin; Joy-IT manual table |
| joyit_sen_mq2 | 2 | VCC | power | Joy-IT photo, second label; Joy-IT manual table |
| joyit_sen_mq2 | 3 | D0 | signal | Joy-IT photo, third label; Joy-IT manual table "D0" |
| joyit_sen_mq2 | 4 | A0 | signal | Joy-IT photo, fourth label; Joy-IT manual table "A0" |

UNVERIFIED: no maker document for the blue board. On Joy-IT's photo only "GND" is fully legible; the three other labels are partly covered by the pins and were read together with the order of the manual's table. Other MQ types and other carrier boards were not verified.
