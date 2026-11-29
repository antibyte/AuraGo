# max485_module — MAX485 module (RS-485) / MAX485-Modul (RS-485)

Kind: cross-checked reproductions for the board (one vendor page with photo and schematic, one vendor photo with readable silk screen; no maker document exists that I could find), chip maker's datasheet (Maxim) for the signals and levels
Pins: 8; types: power 1, ground 1, signal 2, data 4

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| RO | RO | Receiver output, to the controller's RX; 5 V level | Empfängerausgang, an RX des Controllers; 5-V-Pegel | data |
| RE | RE | Receiver enable, active low: low = RO active, high = RO high impedance | Empfängerfreigabe, aktiv low: low = RO aktiv, high = RO hochohmig | signal |
| DE | DE | Driver enable, active high: high = the module drives the bus | Treiberfreigabe, aktiv high: high = das Modul treibt den Bus | signal |
| DI | DI | Driver input, from the controller's TX | Treibereingang, von TX des Controllers | data |
| VCC | VCC | 5 V supply (4.75 to 5.25 V) | 5-V-Versorgung (4,75 bis 5,25 V) | power |
| B | B | RS-485 line B, inverting; also on the screw terminal | RS-485-Leitung B, invertierend; auch an der Schraubklemme | data |
| A | A | RS-485 line A, non-inverting; also on the screw terminal | RS-485-Leitung A, nicht invertierend; auch an der Schraubklemme | data |
| GND | GND | Ground | Masse | ground |

The board prints names and no numbers; the pin "numbers" are the silk-screen names, as in `hc_sr04`.

## View
Written for the board seen from above (component side), logic header at the left, screw terminal and bus header at the right: `board` shape, `connector: none`, `left` RO, RE, DE, DI from top to bottom, `right` VCC, B, A, GND from top to bottom.

Basis:
- ProtoSupplies, annotated photo "MAX485 RS-485 Interface Module - Connections" (viewed as an image): component side, chip U1 in the middle with readable upright designators (C25B, R1 to R8, C1, C2, D1). Left header silk RO, RE, DE, DI from top to bottom with the captions Receiver Output, Receiver Enable, Driver Enable, Driver Input; right header silk VCC, B, A, GND from top to bottom with the captions Vcc (5V), RS485 Data B, RS485 Data A, Ground; the green 2-way screw terminal sits left of the right header, upper screw "RS485 Data B", lower screw "RS485 Data A".
- ProtoSupplies schematic (viewed as an image): Header1 pins 1 to 4 = RO, RE, DE, DI (MAX485 pins 1 to 4); Header2 pins 1 to 4 = 5V, B, A, GND; Screw Term pin 1 = B, pin 2 = A.
- EstarDyn sheet (photo taken at an angle, viewed): silk "DI DE RE RO" beside the 4-pin header at the chip end with RO next to R1 and DI next to R4, as in the ProtoSupplies photo; silk "VCC" at the corner of the bus header on the screw-terminal end, on the same long edge as RO.

## Sources
1. Maxim Integrated Products, "Low-Power, Slew-Rate-Limited RS-485/RS-422 Transceivers MAX481/MAX483/MAX485/MAX487-MAX491/MAX1487", 19-0122; Rev 9; 9/09, copy at https://docs.rs-online.com/a0d8/0900766b810e2699.pdf — absolute maximum ratings (VCC 12 V; control input voltage RE, DE, driver input voltage DI and receiver output voltage RO each -0.5 V to VCC + 0.5 V), DC electrical characteristics (VCC = 5 V ±5 %; VIH 2.0 V and VIL 0.8 V for DE, DI, RE; receiver output high voltage 3.5 V min), pin description (DIP/SO: 1 RO, 2 RE, 3 DE, 4 DI, 5 GND, 6 A non-inverting, 7 B inverting, 8 VCC "4.75V ≤ VCC ≤ 5.25V"; "RO is enabled when RE is low; RO is high impedance when RE is high"; driver outputs "enabled by bringing DE high"). Text extracted from the fetched PDF and read. Maxim's own host (analog.com) timed out twice. Accessed 2026-11-29.
2. ProtoSupplies, "MAX485 TTL to RS-485 Interface Module", https://protosupplies.com/product/max485-ttl-to-rs-485-interface-module/ — module connections text (1 x 4 header data side RO, RE, DE, DI; 1 x 4 header output side VCC, B, A, GND; 1 x 2 screw terminal B, A), "5V operation", operating rating Vcc 4.75 to 5.25 V, and the two images https://protosupplies.com/wp-content/uploads/2018/05/MAX485-RS-485-Interface-Module-Connections.jpg and https://protosupplies.com/wp-content/uploads/2018/05/MAX485-Module-Schematic.jpg (R1 to R4 10 kΩ from the four logic lines to VCC, R5 and R6 20 kΩ on B and A, R7 120 Ω across the screw terminal, R8 1 kΩ with LED D1). Page read, both images viewed. Accessed 2026-11-29.
3. EstarDyn product sheet "Module RS485 TTL" (a browser print of a vendor page, one page), copy hosted by EPFL: https://make.epfl.ch/storage/media/1217/Module-RS485_TTL-.pdf — "on-board MAX485 chip", "Working voltage : 5V", "board size : 44 (mm) x14 (mm)", 5.08 mm 2P terminal; photo with the silk screen. Read and viewed. Accessed 2026-11-29.
4. HTC Korea, "MAX485" datasheet, Apr. 2019 R1.1 (a second-source maker of the chip), copy at https://akizukidenshi.com/goodsaffix/max485.pdf — pin configuration figure and pin description identical to Maxim's (1 RO, 2 RE, 3 DE, 4 DI, 5 GND, 6 A, 7 B, 8 VCC), recommended supply 4.75 to 5.25 V, VIH 2.0 V, receiver output high 3.5 V min. Read in full (10 pages). Accessed 2026-11-29.

Not independent and not counted: ShillehTek's MAX485 manual; its pinout drawing repeats the captions of the ProtoSupplies photo word for word.

## Cross-check
- Header order: ProtoSupplies (text, photo, schematic) and the EstarDyn photo agree on RO, RE, DE, DI on the logic header and on VCC at the same edge on the bus header. The full order VCC, B, A, GND and the screw terminal order B, A are readable only at ProtoSupplies (photo and schematic agree with each other). On this board the header order equals the chip's pin order 1 to 4 and 8 to 5, which both the Maxim and the HTC pin tables confirm.
- Supply: Maxim 4.75 to 5.25 V, ProtoSupplies the same, EstarDyn "5V".
- Resistor values come from the ProtoSupplies schematic alone; the note says "one vendor's schematic".

## Choices
- `board` shape with the two headers as `left` and `right`; the screw terminal is not drawn as its own pins because it repeats B and A of the header beside it. The notes give its order.
- RO and DI are `data` (UART), A and B `data` (bus lines), DE and RE `signal`.
- "RO needs a divider or level shifter on a 3.3 V input that is not 5 V tolerant" is my conclusion from VCC = 5 V and VOH ≥ 3.5 V; "3.3 V outputs can drive DI, DE and RE" from VIH = 2.0 V. The notes say that this follows from the datasheet values.
- Not covered: MAX3485/SP3485 boards for 3.3 V, boards with automatic direction control and the modules with a TXD/RXD header; none was read.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| RO | RO | data | ProtoSupplies photo, top of the left header, "Receiver Output"; schematic Header1 pin 1; Maxim pin 1 RO |
| DE | DE | signal | ProtoSupplies photo, third of the left header, "Driver Enable"; schematic Header1 pin 3; Maxim: enabled by bringing DE high |
| VCC | VCC | power | ProtoSupplies photo, top of the right header, "Vcc (5V)"; EstarDyn photo silk VCC; Maxim 4.75 to 5.25 V |
| B | B | data | ProtoSupplies photo, second of the right header and upper screw; schematic Header2 pin 2, Screw Term pin 1; Maxim pin 7 B inverting |
| GND | GND | ground | ProtoSupplies photo, bottom of the right header; schematic Header2 pin 4 |

UNVERIFIED: no document of the board's maker exists that I could find. The order B, A, GND of the bus header and of the screw terminal rests on ProtoSupplies alone (photo and schematic); the second vendor photo shows only VCC there. The resistor values are one vendor's schematic. Clones differ; the silk screen decides.
