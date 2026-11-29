# cc1101_module — CC1101 module, 2x4 header / CC1101-Modul, 2x4-Stiftleiste

Kind: authoritative maker document for the module (Ebyte E07-M1101D-SMA, product page with pin table and drawing) plus the chip maker's datasheet (Texas Instruments) for the signals and limits
Pins: 8; types: power 1, ground 1, signal 3, data 3

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | VCC | Supply 1.8 to 3.6 V DC; never 5 V | Versorgung 1,8 bis 3,6 V DC; niemals 5 V | power |
| 3 | GDO0 | General digital output of the chip, signal set by register | Allgemeiner Digitalausgang des Chips, Signal per Register | signal |
| 4 | CSN | SPI chip select, input | SPI-Chipauswahl, Eingang | signal |
| 5 | SCK | SPI clock, input | SPI-Takt, Eingang | data |
| 6 | MOSI | SPI data into the module | SPI-Daten in das Modul | data |
| 7 | MISO/GDO1 | SPI data out of the module; general output GDO1 while CSN is high | SPI-Daten aus dem Modul; allgemeiner Ausgang GDO1, solange CSN high ist | data |
| 8 | GDO2 | General digital output of the chip, signal set by register | Allgemeiner Digitalausgang des Chips, Signal per Register | signal |

## View
Written like `nrf24l01`: the module seen from its component side (the side with the chip), header at the left, antenna socket at the right: `drawn: socket` (equals the host's female header seen from above when the module plugs in component side up).

Rows, top to bottom (left pin, right pin): [1 GND, 2 VCC], [3 GDO0, 4 CSN], [5 SCK, 6 MOSI], [7 MISO/GDO1, 8 GDO2]. Odd pins in the column at the board edge, even pins nearer the chip. The other view (mirror) is the pin side seen from below.

Basis: Ebyte's figure on the E07-M1101D-SMA product page, tab "Pin Definition" (image viewed): three drawings. Left, the side with the chip (drawn as a square; the side view in the middle shows the chip on that face and the header pins leaving the other face): header at the top edge, outer row "7 5 3 1" and inner row "8 6 4 2" from left to right, SMA socket at the bottom, two mounting holes 9 and 10. Right, the pin side: "1 3 5 7" over "2 4 6 8". Turning the chip-side drawing so that the antenna points to the right puts the header at the left with 1 at the upper left, 2 to its right, and 7, 8 at the bottom, which are the rows above.

## Sources
1. Chengdu Ebyte Electronic Technology Co., Ltd, product page "E07-M1101D-SMA", tab "Pin Definition", https://www.cdebyte.com/products/E07-M1101D-SMA/2#Pin with the figure https://www.cdebyte.com/Uploadfiles/Picture/2024-11-20/20241120175756205.jpg — pin table: 1 GND "Ground"; 2 VCC "Power supply 1.8 V-3.6V DC"; 3 GDO0 output "Information output pin"; 4 CSN input "Chip selection pin, for starting a SPI communication"; 5 SCK input "SPI clock pin"; 6 MOSI input "SPI data input pin"; 7 MISO/GDO1 output "SPI data output pin"; 8 GDO2 output "Information output pin"; chip CC1101, 387 to 464 MHz, 10 dBm. Page text (through the fetch tool) and figure read. Accessed 2026-11-29.
2. Texas Instruments, "CC1101 Low-Power Sub-1 GHz RF Transceiver", datasheet SWRS061I, https://www.ti.com/lit/ds/symlink/cc1101.pdf — table 1 (supply voltage max 3.9 V; "Voltage on any digital pin –0.3 ... VDD + 0.3, max 3.9 V"), table 2 (operating supply voltage 1.8 to 3.6 V), current consumption (transmit mode at +10 dBm: 27.4 to 30.7 mA depending on the band), table 19 (SCLK clock input; SO (GDO1) "data output. Optional general output pin when CSn is high"; GDO2 and GDO0 "Digital output pin for general use": test signals, FIFO status signals, clear channel indicator, clock output, serial output RX data; CSn chip select; SI data input). Text layer read. Accessed 2026-11-29.

## Cross-check
- Ebyte's eight names are TI's chip signals (SCK = SCLK, MOSI = SI, MISO/GDO1 = SO (GDO1), CSN = CSn); the directions agree.
- Supply: 1.8 to 3.6 V in both documents.
- Only one module maker's document was read; the header order is maker data for Ebyte's E07-M1101D only.

## Choices
- Catalog item named "CC1101 module (2×4)" and described as the header that Ebyte documents; the note says that unbranded modules have no maker document and that other orders and a 10-pin form exist. Same shape and views as `nrf24l01`: `rows`, four rows of two, `drawn: socket`.
- CSN, GDO0 and GDO2 `signal`; SCK, MOSI and MISO/GDO1 `data`.
- "Not 5 V tolerant" is TI's limit for a digital pin (table 1).
- The 30 mA figure is the chip's transmit current at +10 dBm (TI); Ebyte's page states only the 10 dBm output power.
- Not covered: 10-pin CC1101 boards, modules with a power amplifier (E07-M1101D with other suffixes were not read), SMD versions.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | GND | ground | Ebyte pin table "1 GND"; figure, corner pad of the outer row |
| 2 | VCC | power | Ebyte pin table "2 VCC Power supply 1.8 V-3.6V DC"; TI table 2 |
| 3 | GDO0 | signal | Ebyte pin table "3 GDO0 Output"; TI table 19 |
| 4 | CSN | signal | Ebyte pin table "4 CSN Input"; TI table 19 CSn |
| 7 | MISO/GDO1 | data | Ebyte pin table "7 MISO/GDO1 Output"; TI table 19 SO (GDO1) |
| 8 | GDO2 | signal | Ebyte pin table "8 GDO2 Output"; TI table 19 |

UNVERIFIED: the pin order of unbranded CC1101 modules (no maker document exists that I found); the item says it shows the E07-M1101D order. Ebyte's PDF manual for the E07-M1101D was not opened; the product page carries the pin table and the drawing.
