# mt3608_module — MT3608 step-up module (4 pads) / MT3608-Step-up-Modul (4 Pads)

Kind: cross-checked reproductions for the board layout (two independent vendors' documents; the board has no maker document), chip maker's datasheet (Aerosemi) for the limits
Pins: 4; types: power 2, ground 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VIN+ | VIN+ | Input, positive: 2 to 24 V | Eingang, Plus: 2 bis 24 V | power |
| VIN- | VIN- | Input, negative (ground) | Eingang, Minus (Masse) | ground |
| VOUT+ | VOUT+ | Output, positive: set with the trimmer, up to 28 V, never below the input | Ausgang, Plus: mit dem Trimmer eingestellt, bis 28 V, nie unter dem Eingang | power |
| VOUT- | VOUT- | Output, negative (ground) | Ausgang, Minus (Masse) | ground |

The board prints names and no numbers; the pin "numbers" are the printed names.

## View
Written for the board seen from above (component side) with the silk screen upright: `board`, `connector: none`. Left edge: VOUT+ above, VOUT- below. Right edge: VIN+ above, VIN- below. The output is at the left and the input at the right; the item's notes begin with that, because the usual reading direction is the other way round.

Basis:
- AZ-Delivery Datenblatt, section 4 "Module Pinout": a plan drawing with "VOUT+" and "VOUT-" at the left, "VIN+" and "VIN-" at the right, the trimmer in the lower left part with its screw at the lower edge.
- components101, pinout figure (photo from above): "VOUT+" upper left, "VOUT-" lower left, "VIN+" upper right, "VIN-" lower right, with the same placement of the trimmer, coil and chip.

## Sources
1. Aerosemi Technology Co., Ltd, "MT3608 High Efficiency 1.2MHz 2A Step Up Converter" (no revision or date), copy hosted by Olimex: https://www.olimex.com/Products/Breadboarding/BB-PWR-3608/resources/MT3608.pdf — page 1 (2 V to 24 V input voltage; 1.2 MHz; internal 4 A switch current limit; up to 28 V output voltage), page 2 (absolute maximum: IN, EN -0.3 V to 26 V, SW -0.3 V to 30 V; pin description SW, GND, FB 0.6 V, EN, IN, NC), page 3 (operating input voltage 2 to 24 V), page 6 (VOUT = VREF × (1 + R1/R2), VREF 0.6 V). Text layer extracted and read. Accessed 2026-11-29.
2. AZ-Delivery Vertriebs GmbH, "MT3608 Step Up Modul Datenblatt" (PDF, 7 pages, no date): https://cdn.shopify.com/s/files/1/1509/1638/files/MT3608_Step_Up_Converter_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf — section 1 (maximum output current 2 A; output more than 5 V to 28 V), section 4 (module pinout drawing; "Output Voltage Trimmer adjusts Voltage after 20 laps of screw turning"; "Clockwise: Buck", "Counterclockwise: Boost"). Text extracted; the embedded pinout drawing and product photo were extracted and looked at. Accessed 2026-11-29.
3. components101, "MT3608 - 2A DC-DC Step Up (Boost) Power Module", 27 May 2021: https://components101.com/modules/mt3608-2a-dc-dc-step-up-power-module — pin table (VIN+ voltage input, VIN- ground, VOUT+ voltage output, VOUT- ground), input 2 to 24 V, output 5 to 28 V, 2 A maximum, 1.2 MHz; if the output equals the input, turn the trimmer counter-clockwise 20 turns or more; pinout figure https://components101.com/sites/default/files/component_pin/MT3608-Step-Up-Power-Module-Pinout.jpg (looked at). Accessed 2026-11-29.

## Cross-check
- Layout: the drawing of source 2 and the photo of source 3 agree on all four pads and on the position of the trimmer.
- Limits: both vendors repeat Aerosemi's 2 to 24 V input and 28 V output; both give 2 A as the maximum output current, which the datasheet states only in the product title (its limit is the 4 A switch current).
- Trimmer: both vendors say counter-clockwise raises the voltage and that about 20 turns are needed before the output moves.
- That the output is never lower than the input follows from the boost circuit of the datasheet (coil and diode between IN and the output) and is what source 3 describes ("output equals the input").

## Choices
- Shape `board` in the orientation of both vendor figures (silk screen upright), output at the left; turning it so that the input is at the left would put the minus pads on top and the print upside down.
- VIN- and VOUT- `ground`, VIN+ and VOUT+ `power`.
- Not covered: MT3608 boards with a USB socket (Micro-USB or USB-C input), boards with other trimmer placement.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VIN+ | VIN+ | power | AZ-Delivery section 4 drawing, upper right; components101 figure "Voltage Input(+)"; Aerosemi 2 to 24 V |
| VIN- | VIN- | ground | AZ-Delivery drawing, lower right; components101 figure "Voltage Input(-)", table "Ground" |
| VOUT+ | VOUT+ | power | AZ-Delivery drawing, upper left; components101 figure "OUTPUT(+)"; Aerosemi up to 28 V |
| VOUT- | VOUT- | ground | AZ-Delivery drawing, lower left; components101 figure "OUTPUT(-)", table "Ground" |

UNVERIFIED: no document of a board maker exists; no schematic of the board was read, so "VIN- and VOUT- are both ground" rests on components101's table and the chip's circuit.
