# mcp2515_module — MCP2515 CAN module (TJA1050) / MCP2515-CAN-Modul (TJA1050)

Kind: cross-checked reproductions for the board (two independent sites, one drawing and one photo with schematic; no maker document exists that I could find), chip makers' datasheets (Microchip, Philips/NXP) for the signals and levels
Pins: 9; types: power 1, ground 1, signal 2, data 5

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| INT | INT | Interrupt output of the MCP2515, active low; 5 V level | Interrupt-Ausgang des MCP2515, aktiv low; 5-V-Pegel | signal |
| SCK | SCK | SPI clock, input | SPI-Takt, Eingang | data |
| SI | SI | SPI data into the module (MOSI) | SPI-Daten in das Modul (MOSI) | data |
| SO | SO | SPI data out of the module (MISO); 5 V level | SPI-Daten aus dem Modul (MISO); 5-V-Pegel | data |
| CS | CS | SPI chip select, input, active low | SPI-Chipauswahl, Eingang, aktiv low | signal |
| GND | GND | Ground | Masse | ground |
| VCC | VCC | 5 V supply (4.75 to 5.25 V) for TJA1050 and MCP2515 | 5-V-Versorgung (4,75 bis 5,25 V) für TJA1050 und MCP2515 | power |
| H | H | CAN high (CANH); screw terminal and 2-pin header | CAN High (CANH); Schraubklemme und 2-polige Stiftleiste | data |
| L | L | CAN low (CANL); screw terminal and 2-pin header | CAN Low (CANL); Schraubklemme und 2-polige Stiftleiste | data |

The board prints names and no numbers; the pin "numbers" are the silk-screen names.

## View
Written for the board seen from above (component side), 7-pin header at the left, CAN screw terminal at the right: `board` shape, `connector: none`, `left` INT, SCK, SI, SO, CS, GND, VCC from top to bottom, `right` H above L at the height of the middle pins.

Basis:
- Last Minute Engineers, figure "MCP2515 Module Pinout" (viewed): drawing of the component side, header at the left with the silk INT, SCK, SI, SO, CS, GND, VCC from top to bottom (numbered 7 down to 1 by the site), at the right a 2-pin header and the screw terminal with H above L, "POW" LED and jumper "J1" at the lower edge.
- components101, annotated photo (viewed): the same view, header J4 with the silk INT, SCK, SI, SO, CS, GND, VCC from top to bottom, U2 MCP2515, U1 TJA1050, crystal X1, 2-pin header J5 with the silk H above L next to the blue screw terminal (captions CAN H, CAN L), jumper J1 at the lower right.
- components101, schematic image (viewed): CON7 (J4) pin 1 VCC, 2 GND, 3 CS, 4 MISO, 5 MOSI, 6 SCK, 7 INT, the same sequence counted from the VCC end; J1 in series with R2 "120R" between CANH and CANL; J2 and J3 both on CANH/CANL; X1 8 MHz; VCC feeds TJA1050 pin 3 and MCP2515 pin 18.

## Sources
1. Microchip Technology, "MCP2515 Stand-Alone CAN Controller with SPI Interface", DS20001801J (2003-2019), https://ww1.microchip.com/downloads/en/DeviceDoc/MCP2515-Stand-Alone-CAN-Controller-with-SPI-20001801J.pdf — page 1 package drawing (18 VDD, 17 RESET, 16 CS, 15 SO, 14 SI, 13 SCK, 12 INT), table 1-1 (12 interrupt output pin; 13 clock input pin for SPI interface; 14 data input pin; 15 data output pin; 16 chip select input pin), section 13.1 (all inputs and outputs -0.6 V to VDD + 1.0 V; VDD 7.0 V), table 13-1 (VDD 2.7 to 5.5 V; VIH for SCK, CS, SI: 0.7 VDD min; VOH for SO: VDD - 0.5 V min, for INT: VDD - 0.7 V min). Text extracted from the fetched PDF and read. Accessed 2026-11-29.
2. Philips Semiconductors (now NXP), "TJA1050 High speed CAN transceiver", product specification, 2003 Oct 22, https://www.nxp.com/docs/en/data-sheet/TJA1050.pdf — quick reference data and function table (VCC 4.75 V to 5.25 V), pinning (1 TXD, 2 GND, 3 VCC, 4 RXD, 5 Vref, 6 CANL, 7 CANH, 8 S), feature "Input levels compatible with 3.3 V and 5 V devices". Text extracted from the fetched PDF and read. Accessed 2026-11-29.
3. Last Minute Engineers, "Create Your Own CAN Network With MCP2515 Modules and Arduino", https://lastminuteengineers.com/mcp2515-can-module-arduino-tutorial/ and its figure https://lastminuteengineers.com/wp-content/uploads/arduino/MCP2515-CAN-Module-Pinout.png — pin descriptions ("VCC ... Connect it to 5V power supply only"; CS "must be held low to start an SPI transaction"), operating voltage "4.75 to 5.25V (based on TJA1050 requirements)", crystal 8 MHz, termination jumper text. Page read, figure viewed. Accessed 2026-11-29.
4. components101, "MCP2515 CAN Controller Module", https://components101.com/modules/mcp2515-can-module-pinout-datasheet with the images https://components101.com/sites/default/files/component_pin/MCP2515-CAN-Controller-Module-Pinout.jpg and https://components101.com/sites/default/files/inline-images/MCP2515-CAN-Controller-Schematics.jpg (image metadata names CircuitDigest as author) — pin table, "5.0 V DC (Required for onboard TJA1050 transceiver operation)", crystal "8.000 MHz or 16.000 MHz", J1 jumper text, INT "Active-LOW interrupt line". Page read, both images viewed. Accessed 2026-11-29.

## Cross-check
Both board sources agree on all seven header names and their order, on H above L, on the jumper J1 with 120 Ω and on 5 V supply. The schematic confirms the order electrically. Crystal: Last Minute Engineers and the schematic say 8 MHz, components101's table adds 16 MHz; the notes name both.

## Choices
- `board` shape; H and L are listed once, although they exist on the screw terminal and on the 2-pin header (both are the same nets in the schematic).
- The 3.3 V warning is derived: VCC of the module is 5 V only (TJA1050), the same rail is VDD of the MCP2515, so VIH = 0.7 × 5 V = 3.5 V and the outputs swing to about 5 V. The TJA1050's own 3.3 V compatible inputs do not help, because its TXD and RXD go to the MCP2515 and not to the header.
- INT and CS `signal`, SPI lines and the bus lines `data`.
- Not covered: boards with other transceivers or a 3.3 V supply.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| INT | INT | signal | LME figure, top of the header; components101 photo J4 top, schematic CON7 pin 7; DS20001801J table 1-1 pin 12 |
| SO | SO | data | LME figure, fourth from the top (MISO); components101 schematic CON7 pin 4 MISO; DS20001801J pin 15 data output |
| CS | CS | signal | LME figure, fifth from the top; components101 schematic CON7 pin 3 |
| VCC | VCC | power | LME figure, bottom of the header, "5V power supply only"; components101 schematic CON7 pin 1; TJA1050 4.75 to 5.25 V |
| H | H | data | LME figure, H above L; components101 photo silk H at J5; schematic CANH |

UNVERIFIED: no document of the board's maker exists that I could find. Clones differ (crystal 8 or 16 MHz, layout); the silk screen decides.
