# acs712_module — ACS712 current sensor module (3-pin header and screw terminal) / ACS712-Stromsensor-Modul (3-polige Stiftleiste und Schraubklemme)

Kind: cross-checked reproductions (three independent vendor documents with figures; Allegro's datasheet for the chip). No document of the board's original maker exists that I could find.
Pins: 5 (3 header pins and 2 terminal contacts); types: power 3, ground 1, signal 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| GND | GND | Ground | Masse | ground |
| OUT | OUT | Analog output: half the supply at zero current, 66 to 185 mV/A | Analogausgang: halbe Versorgung bei null Strom, 66 bis 185 mV/A | signal |
| VCC | VCC | Supply 5 V (4.5 to 5.5 V) | Versorgung 5 V (4,5 bis 5,5 V) | power |
| T.1 | IP | Current path, terminal contact on the GND side; isolated from the header | Strompfad, Klemmenkontakt auf der GND-Seite; von der Stiftleiste isoliert | power |
| T.2 | IP | Current path, terminal contact on the VCC side; isolated from the header | Strompfad, Klemmenkontakt auf der VCC-Seite; von der Stiftleiste isoliert | power |

The header "numbers" are the printed names. The terminal contacts carry no print; `T.1` and `T.2` are positions chosen here (T.1 on the GND side), and "IP" is Allegro's name for the current path.

## View
Written for the board seen from the component side (ACS712 and terminal facing you), header at the bottom edge: GND, OUT, VCC from left to right. The screw terminal lies at the opposite (top) edge. `drawn: plug`.

Basis:
- Electropeak, pinout figure: photo of the component side, header at the left edge with the silk "GND OUT VCC" and the callouts GND, OUT, 5V from top to bottom, terminal at the right edge. Turned so that the header is at the bottom, GND is at the left.
- Handson Technology, figure 1: component side, terminal at the left, header at the right with "VCC – 5 Volts", "Output", "Ground" from top to bottom: the same board turned by 180 degrees. The upper terminal contact (VCC side) is marked "Connect To Load", the lower one (Ground side) "Connect to Power Source Negative".
- components101, figure: oblique drawing with the same order (Vcc, Output, Ground) and the terminal contacts "Wire In" and "Wire Out".

The other view (mirror) is the solder side: VCC, OUT, GND.

## Sources
1. Handson Technology, "ACS712 Hall Current Sensor Module", user guide, SKU MDU-1055, https://handsontec.com/dataspecs/ACS712-Current%20Sensor.pdf — specifications (sensitivity 66 to 185 mV/A, operating voltage 5.0 V DC, 2.1 kV RMS minimum isolation voltage), figure 1 with the text "Pay attention to the polarity at the load end of the device. If you are connected as illustrated below, the output will raise. If you connect it opposite of this picture, the output will decrease from the 2.5 volt offset", figure 2, example values (2.500 V without current; 2.685 V at 1 A on a 5 A module), "It should not be used near significant magnetic fields". Text extracted, figure 1 viewed. Accessed 2026-11-29.
2. Electropeak, "Interfacing ACS712 Current Sensor Module with Arduino", https://electropeak.com/learn/interfacing-acs712-current-module-with-arduino/ with the figure https://electropeak.com/learn/wp-content/uploads/2020/09/ACS712-Arduino-Pinout.jpg — pin list (VCC 5 V, GND, OUT analog voltage). Text read, figure viewed. Accessed 2026-11-29.
3. components101, "ACS712 Current Sensor Module", https://components101.com/sensors/acs712-current-sensor-module with the figure https://components101.com/sites/default/files/component_pin/ACS712-Current-Sensor-Pinout.png — pin table (1 Vcc, 2 Output, 3 Ground, T1 Wire In, T2 Wire Out), 185 mV/A (5 A module), 100 mV/A (20 A), 66 mV/A (30 A), output 2.5 V at zero current. Text read, figure viewed. Accessed 2026-11-29.
4. Allegro MicroSystems, ACS712 datasheet, ACS712-DS, Rev. 7, copy at https://cdn.sparkfun.com/assets/4/a/a/0/8/ACS712.pdf — features ("2.1 kVRMS minimum isolation voltage from pins 1-4 to pins 5-8", 66 to 185 mV/A, ratiometric output), pin-out (IP+ pins 1 and 2, IP- pins 3 and 4: "Terminals for current being sensed; fused internally"), supply voltage 4.5 / 5.0 / 5.5 V. Text extracted. Accessed 2026-11-29.

Not opened: allegromicro.com (connection dropped), so the current revision of the datasheet was not read; Last Minute Engineers has no page at the guessed address.

## Cross-check
All three vendor figures agree on the header order and on the terminal being at the opposite end. Supply and sensitivity agree between the vendors and Allegro. The direction of the current that raises the output is shown by Handson's figure only; the note quotes it as that figure's statement, and the terminal contacts are not given a polarity in the pin table.

## Choices
- `rows` with two rows: the header as the bottom row and the terminal as the top row, centred with `offset: 0.5` (its pitch is wider than the header's and is not drawn to scale). The doc and notes say that the rows are separate connectors at opposite edges.
- The terminal contacts are `power`: they carry the load current and, with mains loads, mains voltage; OUT is `signal`.
- The mains warning in the notes is a safety remark of this record, not a quotation.
- Not covered: SparkFun's ACS712 breakout with amplifier, ACS758 and ACS724 boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| GND | GND | ground | Electropeak figure, silk and callout "GND"; Handson figure 1 "Ground"; components101 pin 3 |
| OUT | OUT | signal | Electropeak figure "OUT"; Handson figure 1 "Output"; components101 pin 2 |
| VCC | VCC | power | Electropeak figure "VCC" / "5V"; Handson figure 1 "VCC – 5 Volts"; components101 pin 1 |
| T.1 | IP | power | Handson figure 1, terminal contact on the Ground side; components101 T1/T2 |
| T.2 | IP | power | Handson figure 1, terminal contact on the VCC side, "Connect To Load"; components101 T1/T2 |

UNVERIFIED: no document of the board's maker. The polarity of the terminal rests on one figure. The current Allegro datasheet was not read (Rev. 7 was).
