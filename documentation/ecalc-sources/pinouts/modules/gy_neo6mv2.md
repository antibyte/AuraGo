# gy_neo6mv2 — GY-NEO6MV2 GPS module with u-blox NEO-6M (4-pin) / GPS-Modul GY-NEO6MV2 mit u-blox NEO-6M (4-polig)

Kind: cross-checked reproductions for the header order (two independent vendor documents; the board has no maker document) plus the receiver maker's data sheet (u-blox) for the signals and limits
Pins: 4; types: power 1, ground 1, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| GND | GND | Ground | Masse | ground |
| TX | TX | UART data output of the receiver (TxD1), 3.3 V level; goes to the controller's RX | UART-Datenausgang des Empfängers (TxD1), 3,3-V-Pegel; an RX des Controllers | data |
| RX | RX | UART data input of the receiver (RxD1), 3.3 V level; goes to the controller's TX | UART-Dateneingang des Empfängers (RxD1), 3,3-V-Pegel; an TX des Controllers | data |
| VCC | VCC | Supply input of the board's 3.3 V regulator (5 V in the vendor's wiring) | Versorgungseingang des 3,3-V-Reglers der Platine (5 V in der Beschaltung des Anbieters) | power |

The board prints no pin numbers; the pin "numbers" are the silk-screen labels. (Last Minute Engineers numbers them 1 = GND to 4 = VCC; that numbering is not printed on the board.)

## View
Written for the module seen from the component side (the u-blox receiver and the antenna connector facing you), header pins pointing down: GND, TX, RX, VCC from left to right. `drawn: plug`. The other view (mirror) is the back of the board.

Basis:
- Last Minute Engineers, figure "NEO-6M Pinout" (image viewed): board marked GY-NEO6MV2 from the component side, pins down, silk "GND TX RX VCC" above the header and the callouts 1 GND, 2 TX, 3 RX, 4 VCC from the left.
- components101, figure "NEO-6MV2 Pinout" (image viewed): board from the component side with the header at the right edge, from the top VCC, RX, TX, GND. Turned so that the pins point down, that is GND, TX, RX, VCC from the left.

## Sources
1. u-blox AG, "NEO-6 u-blox 6 GPS Modules Data Sheet", document GPS.G6-HW-09005-E, https://content.u-blox.com/sites/default/files/products/documents/NEO-6_DataSheet_%28GPS.G6-HW-09005%29.pdf — pin assignment ("3 TIMEPULSE O Timepulse (1PPS)", "20 TxD1 O Serial Port 1", "21 RxD1 I Serial Port 1"), table 9 (absolute maximum: VCC 3.6 V for NEO-6Q/M/P/V/T, input pin voltage 3.6 V), table 10 (VCC 2.7 / 3.0 / 3.6 V for NEO-6Q/M; input pin voltage range 0 to VCC), table 11 (max supply current 67 mA, average 47 mA in acquisition). Text layer read. Accessed 2026-11-29.
2. Last Minute Engineers, "Interface ublox NEO-6M GPS Module with Arduino", https://lastminuteengineers.com/neo6m-gps-arduino-tutorial/ with the figure https://lastminuteengineers.com/wp-content/uploads/arduino/Ublox-NEO-6M-GPS-Module-Pinout.png — pinout GND, TxD, RxD, VCC; MIC5205 3.3 V regulator on the board; VCC to the Arduino's 5 V; logic pins called "5V-tolerant"; about 45 mA; LED blinks once per second with a position fix; default 9600 baud. Page text and figure read. Accessed 2026-11-29.
3. components101, "NEO-6MV2 GPS Module", https://components101.com/modules/neo-6mv2-gps-module with the figure https://components101.com/sites/default/files/component_pin/NEO-6MV2-Pinout.png — pin table VCC, RX, TX, GND; default baud rate 9600. Page text and figure read. Accessed 2026-11-29.

## Cross-check
- Header order: sources 2 and 3 show the same sequence (read from opposite ends).
- Signals: TX and RX are TxD1 and RxD1 of the receiver (source 1).
- Supply: source 2 names the on-board regulator and feeds 5 V; source 3 states 3.6 V, which is the limit of the bare receiver (source 1), not a board rating. The item states the regulator and the 5 V wiring of source 2 and tells the reader to check the regulator.
- Conflict on 5 V signals: source 2 calls the pins 5 V tolerant; u-blox limits an input pin to 3.6 V. Resolved for the receiver maker: the note advises a divider or level shifter on RX and names the vendor claim.
- A copy of the u-blox data sheet in revision B1 (hosted at CERN) was also opened; it is the same document family and adds nothing for the board.

## Choices
- One `rows` row, `outline: rect`, `contact: square`, `drawn: plug`, component side, pin numbers = labels.
- TX and RX `data`.
- Only the 4-pin board is covered. The 5-pin version with a PPS pin was not verified (no two documents were read for its order) and is left out, as the note says.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| GND | GND | ground | LME figure pin 1 and silk; components101 figure |
| TX | TX | data | LME figure pin 2; components101 table "TX"; u-blox pin 20 TxD1 |
| RX | RX | data | LME figure pin 3; components101 table "RX"; u-blox pin 21 RxD1 |
| VCC | VCC | power | LME figure pin 4 and text; components101 figure |

UNVERIFIED: no document of the board's maker exists that I could find. The supply range of the board (only the regulator type from one vendor and the 5 V wiring were read) and the series resistors on TX and RX are not verified. Clone boards differ; the silk screen decides.
