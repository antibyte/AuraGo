# ftdi_basic — SparkFun FTDI Basic (6-pin) / SparkFun FTDI Basic (6-polig)

Kind: authoritative maker documents (SparkFun's board file, README and product page for its own board DEV-09716)
Pins: 6; types: power 1, ground 1, signal 2, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground (silk BLK) | Masse (Aufdruck BLK) | ground |
| 2 | CTS | Clear to send, handshake line of the FT232RL | Sendefreigabe, Handshake-Leitung des FT232RL | signal |
| 3 | 5V | Supply output: 5 V on this board, 3.3 V after changing the jumper | Versorgungsausgang: 5 V bei dieser Platine, 3,3 V nach Umstellen des Jumpers | power |
| 4 | TXO | Transmit data, output of the board | Sendedaten, Ausgang der Platine | data |
| 5 | RXI | Receive data, input of the board | Empfangsdaten, Eingang der Platine | data |
| 6 | DTR | Data terminal ready, output; used for the auto-reset (silk GRN) | Data Terminal Ready, Ausgang; dient dem Auto-Reset (Aufdruck GRN) | signal |

The numbers are the pad numbers of header JP1 in SparkFun's board file; the board prints only the names.

## View
Written for the board seen from the top side (the side of the top silk screen), the Mini-B USB socket at the right, the 6-way header at the left edge: `board` shape, `connector: right`, `left` 1 to 6 from top to bottom, that is GND, CTS, 5V, TXO, RXI, DTR.

Basis: SparkFun's Eagle board file. Outline 22.86 mm × 17.27 mm, origin at the lower left; the USB connector X2 lies at x = 18.29 mm, the texts of the top silk layer (layer 21) stand along the left edge at x = 1.27 mm: GND and BLK at y = 13.97 mm, CTS at 11.11 mm, 5V at 9.18 mm, TXO at 6.62 mm, RXI at 4.20 mm, DTR and GRN at 1.27 mm. The signals put GND on JP1 pad 1, CTS on pad 2, POWER on pad 3, TXO on pad 4, RXI on pad 5 and DTR on pad 6. The header itself (package 1X06-SMD-FEMALE) is placed on the bottom side under the left edge.

## Sources
1. SparkFun Electronics, Eagle board file "FTDI Basic-5V.brd", repository sparkfun/FTDI_Basic_Breakout-5V, https://raw.githubusercontent.com/sparkfun/FTDI_Basic_Breakout-5V/master/Hardware/FTDI%20Basic-5V.brd — elements (U1 FT232RL in SSOP28, JP1 1X06-SMD-FEMALE-V2, X2 USB Mini-B), signals with their pads (GND: JP1 pad 1; CTS: JP1 pad 2, U1 pad 11; POWER: JP1 pad 3, U1 pad 4; TXO: JP1 pad 4, U1 pad 1; RXI: JP1 pad 5, U1 pad 5; DTR: JP1 pad 6, U1 pad 2), silk-screen texts of layers 21 and 22 (bottom: "5V" and "3.3V" at the jumper) and the outline. The XML was read through the fetch tool's extraction of the element, signal and text entries, not as a rendered drawing. Accessed 2026-11-29.
2. SparkFun Electronics, README of the repository, https://github.com/sparkfun/FTDI_Basic_Breakout-5V — the "pinout of this board matches the FTDI cable"; the "major difference" is that the board "brings out the DTR pin as opposed to the RTS pin of the FTDI cable", which enables the auto-reset of Arduino boards. Read. Accessed 2026-11-29.
3. SparkFun Electronics, product page "SparkFun FTDI Basic Breakout - 5V", DEV-09716, https://www.sparkfun.com/products/9716 — "Unlike standard FTDI cables that break out the RTS pin, our board breaks out the DTR pin"; "ships configured for 5V operation (both power and logic)"; "there is a trace on the back that can be cut and a jumper that can be soldered to switch the board to 3.3V"; Mini-B USB connector; a separate 3.3 V product is listed. Read. Accessed 2026-11-29.

Could not be opened: SparkFun's tutorials (HTTP 403).

## Cross-check
- Board file against the FTDI cable of the catalog item `ftdi_6` (1 GND black, 2 CTS#, 3 VCC, 4 TXD, 5 RXD, 6 RTS# green): pads 1 to 5 carry the same signals, pad 6 carries DTR, exactly as README and product page say. The silk marks BLK and GRN sit at the ends where the cable has its black and green wires.
- The FT232RL pads named in the board file (1, 2, 4, 5, 11) fit the net names TXO, DTR, POWER, RXI and CTS; the FT232R datasheet itself was not opened for this item.

## Choices
- The item was kept although its order is close to `ftdi_6`: pin 6 differs (DTR instead of RTS#), pin 3 depends on a jumper, and it is a board with a socket header, not a cable.
- `board` shape with the header as the `left` list and the USB socket at the right.
- The direction of CTS is not stated ("handshake line"): the sources read for this item do not give it; `ftdi_6` records it as an input for FTDI's cable. TXO, RXI and DTR carry their direction in SparkFun's names and texts.
- CTS and DTR `signal`, TXO and RXI `data`.
- Not covered: the 3.3 V FTDI Basic (its files were not read) and FT232RL adapters of other makers.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | GND | ground | board file: GND on JP1 pad 1; top silk GND and BLK at y = 13.97 mm |
| 2 | CTS | signal | board file: CTS on JP1 pad 2 and U1 pad 11; top silk CTS |
| 3 | 5V | power | board file: POWER on JP1 pad 3 and U1 pad 4; top silk 5V; product page: 5 V power and logic |
| 4 | TXO | data | board file: TXO on JP1 pad 4 and U1 pad 1; top silk TXO |
| 5 | RXI | data | board file: RXI on JP1 pad 5 and U1 pad 5; top silk RXI |
| 6 | DTR | signal | board file: DTR on JP1 pad 6 and U1 pad 2; top silk DTR and GRN; product page: DTR, not RTS |

UNVERIFIED: the board file was not rendered as a drawing; positions rest on its coordinates. The 3.3 V version and the current available at pin 3 were not read.
