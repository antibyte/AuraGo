# irf520_module — IRF520 MOSFET driver module / IRF520-MOSFET-Treibermodul

Kind: cross-checked reproductions for the board (two independent vendor documents agree on the layout and disagree on one pin; no maker document exists), plus the transistor maker's datasheet (Vishay) for the limits
Pins: 7; types: power 2, ground 2, signal 2, nc 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| V+ | V+ | Load positive; joined to VIN on the board | Last plus; auf der Platine mit VIN verbunden | power |
| V- | V- | Load negative: switched to ground by the MOSFET while SIG is high | Last minus: vom MOSFET nach Masse geschaltet, solange SIG high ist | signal |
| VIN | VIN | Positive of the load supply, 0 to 24 V (vendors) | Plus der Lastversorgung, 0 bis 24 V (Anbieter) | power |
| T.GND | GND | Ground of the load supply; joined to the header's GND | Masse der Lastversorgung; mit GND der Leiste verbunden | ground |
| SIG | SIG | Control input, active high (gate of the MOSFET, 1 kΩ pull-down); also takes PWM | Steuereingang, aktiv high (Gate des MOSFET, 1-kΩ-Pull-down); auch für PWM | signal |
| VCC | VCC | Not needed; unconnected in the schematic read | Nicht benötigt; im gelesenen Schaltplan unbeschaltet | nc |
| GND | GND | Ground of the controller | Masse des Controllers | ground |

The board prints names, no numbers. The names are the pin numbers; the GND screw is numbered T.GND to keep it apart from the GND pin of the header.

## View
Written for the board seen from above (component side) with the two 2-way screw terminals at the top edge and the 3-pin header at the bottom edge: `board` shape, `top` from the left V+, V-, one empty position, VIN, GND; `bottom` three empty positions, then SIG, VCC, GND (the header sits in the right half of the edge).

Basis:
- Protosupplies, photo "IRF520 MOSFET Breakout Board Top": board from above in this orientation, silk "V+ V-" over the left terminal and "VIN GND" over the right one, "SIG VCC GND" at the header in the lower right, "MOS Module" and "Keyes" printed on the board.
- ShillehTek, pinout drawing (SVG): the same board turned by 90 degrees, header at the left edge with SIG, VCC, GND from the top, terminals at the right edge with V+, V-, VIN, GND from the top. Turned back, this is the order of the photo.

## Sources
1. Vishay Siliconix, "IRF520 Power MOSFET", document number 91017, S21-0819-Rev. C, 02-Aug-2021: https://www.vishay.com/docs/91017/irf520.pdf — page 1 (VDS 100 V, RDS(on) 0.27 Ω at VGS = 10 V; absolute maximum ratings: VGS ± 20 V, continuous drain current 9.2 A at TC = 25 °C and 6.5 A at 100 °C with VGS at 10 V), page 2 (gate-source threshold voltage 2.0 to 4.0 V; RDS(on) 0.27 Ω max at VGS = 10 V, ID = 5.5 A). Text layer read. Accessed 2026-11-29.
2. Protosupplies, "IRF520 N-Ch MOSFET Module": https://protosupplies.com/product/irf520-n-ch-mosfet-module/ with the photo https://protosupplies.com/wp-content/uploads/2018/02/IRF520-MOSFET-Breakout-Board-Top.jpg and the schematic https://protosupplies.com/wp-content/uploads/2018/02/IRF520-Module-Schematic.jpg — photo and schematic read as images (header 1 SIG (Active H), 2 open, 3 GND; 1 kΩ from SIG to ground, LED with 1 kΩ from SIG to ground; IRF520N with source at ground, drain at V-; V+ joined to VIN; supply 0-24V; no diode across the load terminals); page text via the fetch tool: "The center pin on the header marked 'VCC' is not connected.", SIG typically used with 5 V logic and drivable up to 10 V, "Controls loads up to 24V @ 5A", 56 °C at 3 A and 71 °C at 3.5 A with 5 V drive and no heat sink, 3.3 V logic not recommended, about 1 A if used. Accessed 2026-11-29.
3. ShillehTek, "IRF520 MOSFET Driver Module" manual: https://shillehtek.com/blogs/shillehtek-product-manuals/irf520-mosfet-driver-module-arduino-raspberry-pi-esp32-manual with the drawing https://cdn.shopify.com/s/files/1/0837/4340/8415/files/irf520-pinout.svg — page text and the label positions of the SVG read via the fetch tool: SIG control and PWM input, VCC "powers the on-board indicator LED", GND common with the load supply's negative, VIN and GND take the load supply, "V+ is joined internally to VIN; V- is the MOSFET-switched return", load supply 0 to 24 V, about 1 A at 3.3 V logic and 2 to 4 A at 5 V logic. Accessed 2026-11-29.

## Cross-check
- Header order SIG, VCC, GND and terminal order V+, V-, VIN, GND: sources 2 and 3 agree, as does the relation between the two edges.
- Circuit: both say that V+ is joined to VIN and V- is the switched side; source 2's schematic shows it.
- VCC: source 2 (text and schematic) says not connected, source 3 says it feeds the LED. Not resolved. The catalog types the pin `nc`, says it is not needed and gives both statements in the pin note; either way the switch works without it and 5 V on it does no harm according to both descriptions.
- Limits: the vendors' 24 V and 5 A are far below Vishay's ratings of the transistor (100 V, 9.2 A at 25 °C case); the limit of the board is heat at low gate voltage, as source 2's measurements show.

## Choices
- `board` shape in the orientation of source 2's photo.
- V+ is `power` (it is the supply rail passed through), V- is `signal` (the switched drain), in line with the driver outputs of the other items.
- The remark about 3.3 V follows from Vishay's threshold range (up to 4 V) and the vendors' advice; no source states a guaranteed current at 3.3 V.
- The missing freewheeling diode is read from source 2's schematic only and worded that way.
- Not covered: boards with other MOSFETs in this outline, dual-MOSFET PWM switch boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| V+ | V+ | power | Protosupplies photo, left terminal, left screw, silk V+; schematic: V+ joined to VIN; ShillehTek drawing, first terminal |
| V- | V- | signal | Protosupplies photo, silk V-; schematic: drain of the IRF520N; ShillehTek "MOSFET-switched return" |
| VIN | VIN | power | Protosupplies photo, right terminal, silk VIN; schematic 0-24V; ShillehTek drawing, third terminal |
| T.GND | GND | ground | Protosupplies photo, silk GND at the right screw; schematic |
| SIG | SIG | signal | Protosupplies photo, header silk SIG; schematic "SIG (Active H)"; ShillehTek drawing, first header pin |
| VCC | VCC | nc | Protosupplies: "not connected", schematic pin 2 open; ShillehTek: feeds the LED |
| GND | GND | ground | Protosupplies photo, header silk GND; schematic pin 3; ShillehTek drawing |

UNVERIFIED: no document of the board's maker exists. Whether the VCC pin is connected on a given board. The current the board can carry at a given gate voltage beyond the vendor's two measurements.
