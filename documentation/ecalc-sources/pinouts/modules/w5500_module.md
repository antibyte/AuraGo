# w5500_module — WIZ850io (W5500) / WIZ850io (W5500)

Kind: authoritative maker documents (WIZnet's documentation page, pin map figure and schematic for its own module)
Pins: 12; types: power 2, ground 3, signal 3, data 3, nc 1

The item covers WIZnet's WIZ850io only. The widespread blue W5500 boards of other makers have other headers; none of them could be verified to the standard, so they are not in the catalog.

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| J1.1 | GND | Ground | Masse | ground |
| J1.2 | GND | Ground | Masse | ground |
| J1.3 | MOSI | SPI data into the module | SPI-Daten in das Modul | data |
| J1.4 | SCLK | SPI clock, input | SPI-Takt, Eingang | data |
| J1.5 | SCSn | SPI chip select, input, active low (pin map: SCNn) | SPI-Chipauswahl, Eingang, aktiv low (Pinbild: SCNn) | signal |
| J1.6 | INTn | Interrupt output, active low | Interrupt-Ausgang, aktiv low | signal |
| J2.1 | GND | Ground | Masse | ground |
| J2.2 | 3.3V | 3.3 V supply (2.97 to 3.63 V) | 3,3-V-Versorgung (2,97 bis 3,63 V) | power |
| J2.3 | 3.3V | 3.3 V supply (2.97 to 3.63 V) | 3,3-V-Versorgung (2,97 bis 3,63 V) | power |
| J2.4 | NC | Not connected | Nicht belegt | nc |
| J2.5 | RSTn | Reset input, active low, at least 500 µs | Reset-Eingang, aktiv low, mindestens 500 µs | signal |
| J2.6 | MISO | SPI data out of the module | SPI-Daten aus dem Modul | data |

## View
Written for the module seen from the component side (the side of the RJ45 jack), the jack's cable entry at the top: `board` shape, `connector: top`, `left` J1.1 to J1.6 from top to bottom, `right` J2.1 to J2.6 from top to bottom.

Basis:
- WIZnet's pin map figure (viewed): photo of the module from above, the metal jack overhanging the upper board edge, its solder pins (P1) at the lower edge, the board text "WIZ850io Ver1.0" along the right side. Left column from top to bottom GND, GND, MOSI, SCLK, SCNn, INTn; right column GND, 3.3V, 3.3V, NC, RSTn, MISO. The top pad of each column is drawn as the square pin-1 pad.
- WIZnet's dimension drawing (viewed): the same view, two columns of six pads 20.32 mm apart, pitch 2.54 mm, the top pad of each column ringed as pin 1, board 23.00 × 25.00 mm.
- WIZnet's schematic V1.1 (viewed): J1 pins 1 and 2 GND, 3 MOSI, 4 SCLK, 5 SCSn, 6 INTn; J2 pin 1 GND, 2 and 3 3.3V_D, 4 not connected (cross), 5 RSTn, 6 MISO; both described as "2.54mm 1x6 Pin Header".

That the cable entry is at the top is read from the photo (the jack's shield overhangs the upper edge and the solder pins are at the lower edge); WIZnet does not say it in words.

## Sources
1. WIZnet, "WIZ850io" documentation page, https://docs.wiznet.io/Product/ioModule/WIZ850io with the figures https://docs.wiznet.io/img/products/wiz850io/wiz850io_pinmap.png and https://docs.wiznet.io/img/products/wiz850io/wiz850io_dimension.png — pin tables J1 and J2 (RSTn active low, at least 500 µs; "Wait at least 50 ms after RSTn goes high before SPI communication"; INTn active low), features ("Hardware compatible with WIZ820io", SPI mode 0/3, "1×6-pin headers (2.54 mm pitch)"), DC characteristics (VDD 2.97 / 3.3 / 3.63 V; VIH 0.7 × Vcc min, 5.5 V max for all pins; VOH 2.9 V min, 3.3 V typ; supply current about 135 to 141 mA typical at 100 Mb/s). Page read, both figures viewed. Accessed 2026-11-29.
2. WIZnet, schematic "WIZ850io", revision V1.1, dated 2-26-2024, https://docs.wiznet.io/assets/files/wiz850io_sch_v110-3fcc19fc2acaf16f15c5f08f9c8330cb.pdf — one page, viewed: headers J1 and J2 as above, W5500 (U1) pins 32 SCSn, 33 SCLK, 34 MISO, 35 MOSI, 36 INTn, 37 RSTn, pull-ups R1, R2, R3 of 4.7 kΩ to 3.3V_D, no regulator. Accessed 2026-11-29.

## Cross-check
Pin table, pin map figure and schematic agree on all twelve pins. Spelling: the page and its figure write SCNn, the schematic and the chip symbol SCSn; the catalog uses SCSn and mentions the other spelling. The features list gives 20 × 25 mm, the mechanical section and the drawing 23 × 25 mm.

## Choices
- The id `w5500_module` was given by the task; the name says WIZ850io, because that is the only W5500 board that was verified.
- `board` shape with `connector: top` for the RJ45 jack.
- "5 V signals are accepted" restates WIZnet's VIH maximum of 5.5 V; the W5500 datasheet itself was not opened.
- SCSn, INTn and RSTn are `signal`, the three SPI lines `data`.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| J1.1 | GND | ground | pin map figure, top of the left column (square pad); pin table J1 pins 1 and 2; schematic J1 pins 1, 2 |
| J1.3 | MOSI | data | pin table J1 pin 3; schematic J1 pin 3; figure, third in the left column |
| J1.5 | SCSn | signal | schematic J1 pin 5 SCSn; pin table and figure SCNn, active low |
| J2.2 | 3.3V | power | pin table J2 pins 2 and 3; schematic 3.3V_D; figure, second in the right column |
| J2.4 | NC | nc | pin table J2 pin 4; schematic cross on J2 pin 4; figure NC |
| J2.6 | MISO | data | pin table J2 pin 6; schematic J2 pin 6; figure, bottom of the right column |

UNVERIFIED: nothing about the pins. The pin order of the W5500 boards of other makers was not verified and is not in the catalog.
