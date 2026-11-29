# pn532_module — Elechouse PN532 NFC RFID module V3 / Elechouse PN532-NFC-RFID-Modul V3

Kind: authoritative maker document (Elechouse, maker of the board: user guide with photos of both sides) plus the chip maker's data sheet (NXP) for IRQ, RSTO and the supply
Pins: 12; types: power 2, ground 2, signal 3, data 5

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| SPI.1 | SCK | SPI clock, 3.3 V level (100 Ω in series) | SPI-Takt, 3,3-V-Pegel (100 Ω in Reihe) | data |
| SPI.2 | MISO | SPI data out of the module, 3.3 V level | SPI-Daten aus dem Modul, 3,3-V-Pegel | data |
| SPI.3 | MOSI | SPI data into the module, 3.3 V level (100 Ω in series) | SPI-Daten in das Modul, 3,3-V-Pegel (100 Ω in Reihe) | data |
| SPI.4 | SS | SPI slave select | SPI-Slave-Auswahl | signal |
| SPI.5 | VCC | Supply 3.3 to 5 V | Versorgung 3,3 bis 5 V | power |
| SPI.6 | GND | Ground | Masse | ground |
| SPI.7 | IRQ | Interrupt request line of the PN532 (P70_IRQ) | Interrupt-Leitung des PN532 (P70_IRQ) | signal |
| SPI.8 | RSTO | Reset indicator output of the PN532: low while the chip is in reset | Reset-Anzeige des PN532: low, solange der Chip im Reset ist | signal |
| I2C.1 | GND | Ground | Masse | ground |
| I2C.2 | VCC | Supply 3.3 to 5 V | Versorgung 3,3 bis 5 V | power |
| I2C.3 | SDA/TXD | I2C data; in HSU mode the module's UART output (back silk TXD), to the controller's RX | I2C-Daten; im HSU-Modus der UART-Ausgang des Moduls (Rückseite TXD), an RX des Controllers | data |
| I2C.4 | SCL/RXD | I2C clock; in HSU mode the module's UART input (back silk RXD), to the controller's TX | I2C-Takt; im HSU-Modus der UART-Eingang des Moduls (Rückseite RXD), an TX des Controllers | data |

The board prints names, no numbers and no header designators. The prefixes SPI and I2C and the counting (SPI.1 to SPI.8 from the left along the top edge, I2C.1 to I2C.4 from the top along the left edge) are this catalog's, as the item's doc says.

## View
Written for the board seen from the component side (PN532 chip, crystal, switch and the white antenna frame facing you), in the orientation of Elechouse's photos: `board`, `connector: none`, `top` = the 8-pin header (SCK, MISO, MOSI, SS, VCC, GND, IRQ, RSTO from the left), `left` = the 4-pin header (GND, VCC, SDA, SCL from the top). The two-channel switch and its table (HSU 0 0, I2C 1 0, SPI 0 1) sit at the lower left.

Basis: user guide V3, photos (images extracted from the PDF and viewed): the front with the silk labels as above, and the back ("NFC MODULE V3", "ELECHOUSE") where the same four holes of the 4-pin header are labelled GND, VCC, TXD, RXD from the top. The back photo is the board flipped left to right, so the order from the top is kept: SDA and TXD are one hole, SCL and RXD the next. The back also names the row of small holes: RSTPDN, SIGIN, SIGOUT, SIGCLK, INT1, INT0, DBGTXD, DBGRXD, AUX2, AUX1 (not part of the item).

## Sources
1. Elechouse, "PN532 NFC RFID Module User Guide", Version 3, https://www.elechouse.com/elechouse/images/product/PN532_module_V3/PN532_%20Manual_V3.pdf — features ("On-board level shifter, Standard 5V TTL for I2C and UART, 3.3V TTL SPI"), interface section ("VCC: 3.3V~5V"; "I2C/UART: 3.3V~24V TTL"; "SPI: 3.3V TTL with 100 ohm resistors in series. It could be connected directly to 5V interface of microcontroller such as Arduino."; "The I2C and HSU shares the same pins. The definition of IIC pins is printed at front and the HSU's is printed at the back. The HSU mode is configured as the default mode."; switch table: HSU OFF OFF, I2C ON OFF, SPI OFF ON; the 1.27 mm holes carry pins "which might not be used for most users"), hardware installation ("make sure the wires go across the antenna lines in 90 degree"), connection table (VCC, GND; SDA, SCL; TXD to Arduino pin 0, RXD to pin 1; SCK, MISO, MOSI, SS). Text layer and extracted photos read. Accessed 2026-11-29.
2. NXP Semiconductors, "PN532/C1 Near Field Communication (NFC) controller", product data sheet Rev. 3.6, 28 November 2017, https://www.nxp.com/docs/en/nxp/data-sheets/PN532_C1.pdf — pin description ("P70_IRQ 25 ... General purpose IO. Can be used as Interrupt request to host."; "RSTOUT_N 26 O ... Reset indicator: when low, circuit is in reset state."), supply (VBAT 2.7 to 5.5 V). Text layer read. Accessed 2026-11-29.

## Cross-check
- One board maker's document, read in three places that agree: the photos (labels and positions), the interface section (shared pins, switch table) and the connection table (which label goes to which Arduino pin). The switch table printed on the board (photo) equals the table in the text.
- Supply: Elechouse 3.3 to 5 V; NXP's VBAT range 2.7 to 5.5 V covers it.
- IRQ and RSTO are explained from NXP's pin description; that the label RSTO is the chip's RSTOUT_N rests on the name (the chip's reset input is on the small-hole row as RSTPDN). No schematic of the board was read.

## Choices
- Shape `board` with `top` and `left`; numbers with the prefixes SPI and I2C because VCC and GND occur on both headers.
- I2C.3 and I2C.4 carry both names (SDA/TXD, SCL/RXD) since the board prints one on each side.
- SPI lines, SDA/TXD and SCL/RXD `data`; SS, IRQ and RSTO `signal`.
- "TXD goes to the controller's RX" follows the connection table (TXD to Arduino pin 0, which is the Arduino's RX).
- The statement that the SPI lines may go directly to a 5 V Arduino is Elechouse's and is quoted as such in the note.
- Not covered: the 1.27 mm row with the remaining PN532 pins, the older V2 board, the blue PN532 boards and Adafruit's breakout.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| SPI.1 | SCK | data | user guide V3, front photo, first label of the top header; connection table |
| SPI.4 | SS | signal | front photo, fourth label; connection table "SS Pin 10" |
| SPI.5 | VCC | power | front photo, fifth label; "VCC: 3.3V~5V" |
| SPI.8 | RSTO | signal | front photo, eighth label; NXP RSTOUT_N |
| I2C.1 | GND | ground | front and back photo, top label of the 4-pin header |
| I2C.3 | SDA/TXD | data | front photo "SDA", back photo "TXD", same hole |
| I2C.4 | SCL/RXD | data | front photo "SCL", back photo "RXD", same hole |

UNVERIFIED: the board schematic was not read, so the link RSTO = RSTOUT_N and the parts of the level shifter are not confirmed beyond Elechouse's text. Unbranded copies of the board were not examined.
