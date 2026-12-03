# tip41c — TIP41C NPN power transistor (TO-220) / TIP41C NPN-Leistungstransistor (TO-220)

Kind: authoritative maker document
Pins: 3; types: signal 3

## View
Shape `to`, package `to220`: label side towards the viewer, leads pointing down, pins left to right `1`, `2`, `3`. Basis: onsemi TIP41C/D PDF page 1 legend `1.Base 2.Collector 3.Emitter` with the same isometric TO-220 picture as the TIP31C sheet. The text of page 1 was read; the picture is the one rendered for the TIP31C sheet, which has the identical layout.

## Sources
1. onsemi (Fairchild lineage), TIP41A / TIP41B / TIP41C NPN Epitaxial Silicon Transistor, Publication Order Number TIP41C/D, Rev. 2, November 2017. https://www.onsemi.com/pdf/datasheet/tip41c-d.pdf - PDF page 1 (legend, absolute maximum ratings), page 2 (thermal and electrical characteristics), accessed 2026-12.

## Cross-check
One maker document; same lead order as TIP31C/D, TIP42C/D and TIP120/D.

## Choices
- Same spec set as TIP31C. hFE rows: 0.3 A min 30; 3 A 15 to 75.

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | B | Base | Basis | signal |
| 2 | C | Collector | Kollektor | signal |
| 3 | E | Emitter | Emitter | signal |

## Specs
Values as written in the YAML (limits are maxima; PNP values are magnitudes). Dictionary: `specparams.yaml`.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| Type | NPN transistor, medium power |  | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 1, Absolute Maximum Ratings |
| Complementary type | TIP42C |  | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 1, Absolute Maximum Ratings |
| V_CEO | max. 100 V |  | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 1, Absolute Maximum Ratings |
| V_CBO | max. 100 V |  | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 1, Absolute Maximum Ratings |
| V_EBO | max. 5 V |  | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 1, Absolute Maximum Ratings |
| I_C | max. 6 A | DC | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 1, Absolute Maximum Ratings |
| P_tot | max. 65 W | TC = 25 °C | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 2, Thermal Characteristics (PC) |
| T_j | max. 150 °C |  | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 1, Absolute Maximum Ratings |
| h_FE | min. 30 | IC = 0.3 A, VCE = 4 V | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 2, Electrical Characteristics |
| h_FE | 15 ... 75 | IC = 3 A, VCE = 4 V | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 2, Electrical Characteristics |
| V_CE(sat) | max. 1.5 V | IC = 6 A, IB = 600 mA | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 2, Electrical Characteristics |
| f_T | min. 3 MHz | VCE = 10 V, IC = 500 mA, f = 1 MHz | onsemi TIP41C/D Rev. 2 (November 2017), PDF page 2, Electrical Characteristics |
