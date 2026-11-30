# enc28j60_module — ENC28J60 Ethernet module (2×5) / ENC28J60-Ethernet-Modul (2×5)

Kind: cross-checked reproductions for the board (Keyestudio's sheet for its edition of the board and one reference site; no document of the original maker was found), chip maker's datasheet (Microchip) for the signals and levels
Pins: 10; types: power 1, ground 1, signal 4, data 3, nc 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| CLK | CLKOUT | Programmable clock output of the ENC28J60 | Programmierbarer Taktausgang des ENC28J60 | signal |
| INT | INT | Interrupt output, active low | Interrupt-Ausgang, aktiv low | signal |
| WOL | WOL | Printed WOL (wake on LAN); reserved in the current datasheet: leave free | Aufdruck WOL (Wake on LAN); im aktuellen Datenblatt reserviert: frei lassen | nc |
| SO | SO | SPI data out of the module (MISO); 3.3 V level | SPI-Daten aus dem Modul (MISO); 3,3-V-Pegel | data |
| SI | SI | SPI data into the module (MOSI); 5 V tolerant | SPI-Daten in das Modul (MOSI); 5-V-tolerant | data |
| SCK | SCK | SPI clock, input; 5 V tolerant | SPI-Takt, Eingang; 5-V-tolerant | data |
| CS | CS | SPI chip select, input; 5 V tolerant | SPI-Chipauswahl, Eingang; 5-V-tolerant | signal |
| RST | RESET | Reset input, active low; 5 V tolerant | Reset-Eingang, aktiv low; 5-V-tolerant | signal |
| VCC | VCC | 3.3 V supply (3.1 to 3.6 V); not 5 V | 3,3-V-Versorgung (3,1 bis 3,6 V); nicht 5 V | power |
| GND | GND | Ground | Masse | ground |

The board prints names and no numbers; the pin "numbers" are the silk-screen names, CLKOUT and RESET shortened to CLK and RST so that they fit into the contacts.

## View
Written for the pin header seen from above (component side of the board), the header at the left board edge and the RJ45 jack at the right: five rows of two, `drawn: plug` (the header's pins point up, towards the viewer). In each row the first pin is the outer one at the board edge, the second the inner one.

Rows, top to bottom (outer pin, inner pin):
- [CLK, INT]
- [WOL, SO]
- [SI, SCK]
- [CS, RST]
- [VCC, GND]

Basis:
- Keyestudio's sheet, board photo (viewed): component side, 2 × 5 header J1 at the left edge, chip U1 (ENC28J60-I/SO), crystal 25.000, jack HanRun HR911105A at the right. The silk screen right of the header prints two names per row: CLKOUT INT, WOL SO, SI SCK, CS RESET, VCC GND.
- components101, pinout figure (viewed): a photo of the same board with the header framed and enlarged into two columns, left CLKOUT, WOL, SI, CS, Vcc and right INT, SO, SCK, RESET, GND.

Both show the names as two columns next to a two-column header. That the left name belongs to the outer pin is the natural reading and is how components101 draws it; neither source traces the pins to the chip.

## Sources
1. Microchip Technology, "ENC28J60 Stand-Alone Ethernet Controller with SPI Interface", DS39662E (2006-2012), https://ww1.microchip.com/downloads/en/devicedoc/39662e.pdf — features ("Operating Voltage of 3.1V to 3.6V (3.3V typical)", 5 V tolerant inputs), table 1-1 (pin 3 CLKOUT "Programmable clock output pin", 4 INT "INT interrupt output pin", 5 NC "Reserved function; always leave unconnected", 6 SO "Data out pin for SPI interface", 7 SI "Data in pin", 8 SCK "Clock in pin", 9 CS "Chip select input pin", 10 RESET "Active-low device Reset input"; note: SI, SCK, CS and RESET "are 5V tolerant"). Text extracted from the fetched PDF and read. Accessed 2026-11-29.
2. Keyestudio, "ENC28J60 SPI Ethernet Controller", module MD0099 / 181476, 2 pages, copy at https://mantech.co.za/datasheets/products/md0099-181476_ketestudio.pdf — board photo, connection table (VCC to 3.3V, GND, CLKOUT and WOL unused, INT, SO, SI (printed "S0", "S1" in the table), SCK, CS, RESET), "PCB size: 55×36 mm", "Operating voltage: 3.1V to 3.6V (typically 3.3V)", "5V tolerant input", 25 MHz crystal, HR911105A. Read and viewed. Accessed 2026-11-29.
3. components101, "ENC28J60 Ethernet Module", https://components101.com/modules/enc28j60-ethernet-module and its figure https://components101.com/sites/default/files/component_pin/ENC28J60-Pinout.png — pin table (ENC-INT "Active low interrupt output pin", ENC-WOL "Wake on LAN", RESET "Active low reset input"), "supply voltage of between 3.1V and 3.6V", "The inputs, however, are 5V tolerant". Page read, figure viewed. Accessed 2026-11-29.
4. Conrad Electronic, TRU COMPONENTS "Network module ENC28J60 for Arduino", BN 2268123, operating instructions V1 09/20, https://asset.conrad.com/media10/add/160267/c1/-/en/002268123ML00/mode-demploi-2268123-tru-components-tc-9072492-1-pcs-convient-pour-arduino.pdf — lists "VCC Power supply (3.3 V/DC)" and "Operating voltage 3.3 V/DC" and then connects VCC to +5V of an Arduino; it shows no header drawing. Read; used only as evidence that the vendor documents of ENC28J60 boards contradict each other. Accessed 2026-11-29.

## Cross-check
- Keyestudio's photo and the components101 figure agree on all ten names and their places. The text table of components101 lists the pins in another sequence (CLKOUT, WOL, MOSI, CS, VCC, GND, RESET, SCK, MISO, INT); it has no numbers that would tie it to positions, so the figure was followed.
- Supply 3.1 to 3.6 V and 5 V tolerant inputs: Microchip, Keyestudio and components101 agree.
- WOL: both board sources print it; Microchip's datasheet revision E has no such function. Its pin 5, between INT and SO, is "NC, reserved function; always leave unconnected". The item therefore types WOL as `nc` and says to leave it free. That the header pin goes to chip pin 5 is assumed from the name and the position in the sequence; it was not traced.

## Choices
- `rows` with five rows of two, `outline: rect`, `contact: square`, `drawn: plug`, no key (a bare pin header).
- CLKOUT, INT, CS and RESET `signal`, the SPI lines `data`, WOL `nc`.
- "Do not feed 5 V" follows from the 3.1 to 3.6 V range; whether this board carries a regulator is not stated by Keyestudio, which wires VCC to 3.3 V.
- Not covered: the smaller ENC28J60 boards with other headers.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| CLK | CLKOUT | signal | Keyestudio photo, first row left; components101 figure, top left; DS39662E table 1-1 |
| INT | INT | signal | Keyestudio photo, first row right; components101 figure, top right; DS39662E table 1-1 |
| WOL | WOL | nc | Keyestudio photo, second row left; components101 figure; DS39662E pin 5 NC, reserved |
| SI | SI | data | Keyestudio photo, third row left; components101 figure; DS39662E data in pin, 5 V tolerant |
| VCC | VCC | power | Keyestudio photo, last row left, table VCC = 3.3V; components101 figure Vcc |
| GND | GND | ground | Keyestudio photo, last row right; components101 figure GND |

UNVERIFIED: no document of the original maker was found. Which of the two header columns the left silk-screen name belongs to rests on the layout of the print and on the components101 figure, not on a trace to the chip. The connection of WOL was not traced. Other ENC28J60 boards differ; the silk screen decides.
