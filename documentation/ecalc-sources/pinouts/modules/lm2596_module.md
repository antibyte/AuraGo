# lm2596_module — LM2596 step-down module (4 pads) / LM2596-Step-down-Modul (4 Pads)

Kind: cross-checked reproductions for the board layout (two independent vendors' documents; the board has no maker document), chip maker's datasheet (Texas Instruments) for the limits
Pins: 4; types: power 2, ground 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| IN+ | IN+ | Input, positive: 4.5 to 40 V (the range TI gives for the LM2596) | Eingang, Plus: 4,5 bis 40 V (der Bereich, den TI für den LM2596 nennt) | power |
| IN- | IN- | Input, negative (ground, connected to OUT-) | Eingang, Minus (Masse, mit OUT- verbunden) | ground |
| OUT+ | OUT+ | Output, positive: set with the trimmer, always below the input | Ausgang, Plus: mit dem Trimmer eingestellt, immer unter dem Eingang | power |
| OUT- | OUT- | Output, negative (ground, connected to IN-) | Ausgang, Minus (Masse, mit IN- verbunden) | ground |

The board prints names and no numbers; the pin "numbers" are the printed names.

## View
Written for the board seen from above (component side), turned so that the input end is at the left and the trimmer at the upper long edge: `board`, `connector: none`. The input end is the one with the LM2596S (TO-263) and the 100 µF / 50 V capacitor, the output end the one with the 220 µF / 35 V capacitor. Left edge: IN+ in the upper corner, IN- in the lower corner. Right edge: OUT+ in the upper corner, OUT- in the lower corner. The two plus pads lie on the trimmer side, the two minus pads on the opposite long edge.

Basis:
- AZ-Delivery datasheet, product photo (perspective, input end at the left, trimmer on the far long edge): silk "IN-" at the near corner of the input end, a pad with "OUT" at the near corner of the output end; the far corners carry the other two pads. The schematic of the same document names the four pads IN+, IN-, OUT+, OUT- and ties IN- and OUT- to GND.
- Envistia Mall user guide, article photo (perspective from the other long edge, trimmer on the near edge, output end at the left): silk "OUT+" at the near corner of the output end, "OUT-" at its far corner, "IN+" at the near corner of the input end.
- Both photos together: the trimmer edge carries IN+ and OUT+, the other long edge IN- and OUT-. Seen from above with the input at the left and the trimmer edge at the top this gives the lists used.

## Sources
1. Texas Instruments, "LM2596 SIMPLE SWITCHER Power Converter 150-kHz 3-A Step-Down Voltage Regulator", SNVS124G, November 1999, revised March 2023: https://www.ti.com/lit/gpn/lm2596 — page 1 (adjustable version output range 1.2 V to 37 V; 3-A output load current; input voltage range up to 40 V; 150 kHz), section 6 (pin functions; ON/OFF pin "can be wired to the ground pin or it can be left open" for normal operation), 7.1 (maximum supply voltage 45 V), 7.3 (supply voltage 4.5 to 40 V), 9.2 (VOUT = VREF (1 + R2/R1), VREF = 1.23 V). Text layer extracted and read. Accessed 2026-11-29.
2. AZ-Delivery Vertriebs GmbH, "LM2596S Module Step-down Converter" datasheet (PDF, 3 content pages, no date): https://cdn.shopify.com/s/files/1/1509/1638/files/AZ-LM2596S_datasheet.pdf — specifications (input 4.5 V to 40 V; output 1.2 V to 35 V; output current 2 A, 3 A peak), product photo and schematic (U1 LM2596S-ADJ: IN+ to VIN pin 1, ON/OFF pin 5 and GND pin 3 to the ground rail, OUT pin 2 through L1 47 µH to OUT+, D1 SS34, C1 100 µF, C2 220 µF, RV1 10 k with R2 330 Ω to FB pin 4, LED D2; IN- and OUT- on the ground rail; no diode in series with the input). Text extracted; the embedded photo and schematic images were extracted and looked at. Accessed 2026-11-29.
3. Envistia Mall, "LM2596 DC-DC Step-Down Buck Converter User Guide", 21 April 2026: https://envistiamall.com/blogs/learn/lm2596-dc-dc-step-down-buck-converter-user-guide — pad table (IN+, IN-, OUT+, OUT-; IN- and OUT- share a common ground), input 4 to 40 V, output 1.25 to 35 V, 3 A maximum and 2 A recommended for continuous use, about 1.5 to 2 V of headroom, trimmer multi-turn ("clockwise typically raises the output", variants may be reversed, verify with a multimeter); article photo https://envistiamall.com/cdn/shop/articles/lm2596-125-35v-3a-dc-dc-step-down-buck-converter-user-guide-9311304.jpg (looked at). Accessed 2026-11-29.
4. ShillehTek, "LM2596 DC-DC Adjustable Step-Down Power Supply Module Manual" (the variant with a voltmeter display): https://shillehtek.com/blogs/shillehtek-product-manuals/shillehtek-lm2596-dc-dc-adjustable-step-down-power-supply-module-manual — only for the trimmer direction (clockwise raises the output) and "set the voltage with a multimeter before connecting the load". Text read; another board, so not a layout source. Accessed 2026-11-29.

Not opened: components101 (HTTP 404 for the module page), Phipps Electronics (HTTP 403), a module datasheet at eleparts.co.kr (connection refused). No Handson Technology or Joy-IT document for this board was found.

## Cross-check
- Pads: both vendors name the same four pads; both photos put the plus pads on the trimmer edge. Neither vendor shows a plan view, so the layout rests on two perspective photos that complement each other (each shows three of the four labels).
- Common ground: AZ-Delivery's schematic and Envistia's text agree.
- Input range: TI 4.5 to 40 V (operating conditions); AZ-Delivery 4.5 to 40 V; Envistia 4 to 40 V. A search excerpt of another vendor says 3 to 40 V; it was not opened and is not used.
- Output range: TI 1.2 to 37 V for the adjustable chip; AZ-Delivery 1.2 to 35 V; Envistia 1.25 to 35 V. Both photos show a 35 V output capacitor.
- Current: TI 3 A; AZ-Delivery 2 A (3 A peak); Envistia 3 A maximum, 2 A continuous.
- AZ-Delivery prints a switching frequency of 125 kHz in its table and 150 kHz in its text; TI says 150 kHz. Not stated in the notes.

## Choices
- Shape `board` with the pads in the corners (`null` gaps), input at the left and output at the right.
- IN- and OUT- `ground`, IN+ and OUT+ `power`.
- The advice to set the output with a meter before connecting the load is a statement of sources 3 and 4.
- Not covered: boards with a voltmeter display, with screw terminals or with a fixed-voltage LM2596; boards sold under this name with another regulator chip.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| IN+ | IN+ | power | AZ-Delivery schematic "IN+" to VIN; Envistia photo "IN+" on the trimmer edge at the input end; TI 7.3 |
| IN- | IN- | ground | AZ-Delivery photo "IN-" on the edge opposite the trimmer, schematic ground rail; Envistia table |
| OUT+ | OUT+ | power | AZ-Delivery schematic "OUT+" behind L1; Envistia photo "OUT+" on the trimmer edge at the output end |
| OUT- | OUT- | ground | AZ-Delivery schematic "OUT-" on the ground rail; Envistia photo "OUT-" on the far edge at the output end |

UNVERIFIED: no document of a board maker exists, and no plan-view drawing with all four labels was found (the layout is combined from two perspective photos); the trimmer direction of a given clone.
