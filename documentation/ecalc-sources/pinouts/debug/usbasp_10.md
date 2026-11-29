# usbasp_10 — USBasp (10-pin ISP) / USBasp (10-polig, ISP)

Kind: authoritative maker documents (Thomas Fischl's circuit diagram and Readme for his USBasp; Microchip's application note for the 10-pin ISP header it follows)
Pins: 10; types: power 1, ground 2, signal 1, data 5, nc 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | MOSI | Data from the programmer to the target AVR (through 270 Ω) | Daten vom Programmiergerät zum Ziel-AVR (über 270 Ω) | data |
| 2 | VCC | Target supply (VTG); USB 5 V from the programmer when its jumper is set | Versorgung des Ziels (VTG); 5 V vom USB, wenn der Jumper am Programmiergerät steckt | power |
| 3 | NC | Not connected | Nicht belegt | nc |
| 4 | TXD | UART TXD of the programmer's ATmega (through 270 Ω) | UART-TXD des ATmega im Programmiergerät (über 270 Ω) | data |
| 5 | RESET | Reset of the target AVR, driven by the programmer (through 270 Ω) | Reset des Ziel-AVR, vom Programmiergerät getrieben (über 270 Ω) | signal |
| 6 | RXD | UART RXD of the programmer's ATmega | UART-RXD des ATmega im Programmiergerät | data |
| 7 | SCK | Programming clock from the programmer (through 270 Ω) | Programmiertakt vom Programmiergerät (über 270 Ω) | data |
| 8 | GND | Ground | Masse | ground |
| 9 | MISO | Data from the target AVR to the programmer | Daten vom Ziel-AVR zum Programmiergerät | data |
| 10 | GND | Ground | Masse | ground |

## View
Written for the header on the programmer or on the target board seen from above, looking at its pins (the mating face): `drawn: plug`, rows [1 2], [3 4], [5 6], [7 8], [9 10], odd pins left.

Basis: Microchip AN2519 figure 4-1, "Connections for the 6- and 10-pin ISP Headers" (viewed): the block "ISP 10PIN" has "1 2" printed above its two columns and the rows MOSI | VTG, NC | GND, RST | GND, SCK | GND, MISO | GND. The 6-pin block next to it is the layout of `avr_isp_6` (MISO | VTG, SCK | MOSI, RST | GND), which AVR910 captions "Top View". Fischl's circuit diagram numbers CON2 the same way: odd pins 1, 3, 5, 7, 9 in the left column, even pins in the right column.

`key: left` is derived, not drawn in either source: a box header has its notch on the side of the odd pins (see `arm_jtag_20` and the derivation in `avr_isp_6`). Fischl's part list names CON2 "WSL 10W", a boxed header.

## Sources
1. Thomas Fischl, "USBasp - USB programmer for Atmel AVR controllers", https://www.fischl.de/usbasp/ with the circuit diagram https://www.fischl.de/usbasp/bilder/usbasp_circuit.png — viewed, the area of CON2 enlarged: pin 1 from PB3 (MOSI) through R5; pin 2 through jumper "VTarget" to +5V; pin 3 a stub with no connection; pin 4 from PD1 (TXD) through R7 270 Ω; pin 5 from PB2 through R6 (and to the "Selfprogramming" jumper); pin 6 to PD0 (RXD); pin 7 from PB5 (SCK) through R4; pin 8 to GND; pin 9 to PB4 (MISO) directly; pin 10 to GND; R4, R5, R6 "3x 270". Part list on the page: "CON2 10pol WSL 10W". Accessed 2026-11-29.
2. Thomas Fischl, USBasp "Readme.txt", 2011-05-28, https://www.fischl.de/usbasp/Readme.txt — "This circuit can only be used for programming 5V target systems. For other systems a level converter is needed."; jumper "Power target": "Supply target with 5V (USB voltage). Be careful with this option, the circuit isn't protected against short circuit!"; a jumper for slow target clocks (below 1.5 MHz) and one for updating the programmer's own firmware. The Readme numbers the jumpers J1 to J3, the diagram JP1 to JP3 in another order, so the catalog names them by function. Read. Accessed 2026-11-29.
3. Microchip Technology, "AN2519 AVR Microcontroller Hardware Design Considerations", section 4.1 "SPI Programming Interface", figure 4-1, online edition: https://onlinedocs.microchip.com/oxy/GUID-F626284A-58F0-4C25-A6F3-0EA5054F3E2B-en-US-6/GUID-20AF3E97-8DEF-4123-986A-44C3B0F7BD0F.html (figure image GUID-54203335-B61D-41DE-A57B-5F48F796446C-high.png, viewed). The PDF edition DS00002519B, https://ww1.microchip.com/downloads/en/Appnotes/AN2519-AVR-Microcontroller-Hardware-Design-Considerations-00002519B.pdf, has the same section text and figure caption on page 9 ("Two standard SPI connectors are provided by the ISP programmers; a 6-pin and a 10-pin connector"); its figure could not be rendered here, so the figure was read in the online edition. Accessed 2026-11-29.

## Cross-check
Fischl's CON2 and Atmel's 10-pin header agree on pins 1, 2, 3, 5, 7, 8, 9 and 10. They differ on pins 4 and 6: ground in Atmel's figure, TXD and RXD of the programmer's ATmega in Fischl's circuit. The catalog shows Fischl's circuit and warns about the two pins.

## Choices
- The item shows the USBasp as its author documents it, not the clone boards. Fischl's page lists third-party boards with a selectable target supply ("3.3V/off/5.0V", "Jumper for voltage: 5V or 3.3V"); the notes mention that such boards exist. No clone schematic was read, so nothing is said about how clones wire pins 4 and 6.
- Pins 4 and 6 are `data` (UART lines) with a pin note naming Atmel's ground. "Take ground from pins 8 and 10 only" follows from the comparison.
- Pin 2 is named VCC with VTG in the function, as in `avr_isp_6`.
- RESET is `signal`; MOSI, MISO and SCK are `data`.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | MOSI | data | Fischl circuit: CON2 pin 1 from PB3 (MOSI) through R5; AN2519 figure 4-1 pin 1 MOSI |
| 2 | VCC | power | Fischl circuit: CON2 pin 2 to +5V through the VTarget jumper; AN2519 pin 2 VTG |
| 4 | TXD | data | Fischl circuit: CON2 pin 4 from PD1 (TXD) through R7; AN2519 pin 4 GND |
| 5 | RESET | signal | Fischl circuit: CON2 pin 5 from PB2 through R6; AN2519 pin 5 RST |
| 6 | RXD | data | Fischl circuit: CON2 pin 6 to PD0 (RXD); AN2519 pin 6 GND |
| 9 | MISO | data | Fischl circuit: CON2 pin 9 to PB4 (MISO); AN2519 pin 9 MISO |
| 10 | GND | ground | Fischl circuit: CON2 pins 8 and 10 to GND; AN2519 pin 10 GND |

UNVERIFIED: the side of the notch (derived, as for the other box headers). The circuit diagram is a small image (729 × 568 pixels); the wires at CON2 were traced on an enlarged crop. Clone boards were not read.
