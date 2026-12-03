# irfz44n — IRFZ44N (TO-220) / IRFZ44N (TO-220)

Kind: authoritative maker document (Infineon (International Rectifier))
Pins: 3; types: signal 3

## View
Shape `to`, package `to220` (TO-220), pins listed 1, 2, 3. Drawn from the front: label side towards you, leads pointing down.
Basis for the pin order: Infineon IRFZ44NPbF Rev. 2.1 (11 August 2026), PDF page 1: pin legend G, D, S (Gate, Drain, Source) under the TO-220 picture.

## Sources
1. Infineon / International Rectifier IRFZ44NPbF HEXFET Power MOSFET, Rev. 2.1 (11 August 2026), PDF pages 1 and 2. https://www.infineon.com/assets/row/public/documents/24/49/infineon-irfz44npbf-datasheet-en.pdf. Accessed 2026-12.

## Pin table
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | G | Gate | Gate | signal |
| 2 | D | Drain, also on the tab | Drain, auch an der Metallfahne | signal |
| 3 | S | Source of the N-channel MOSFET | Source des N-Kanal-MOSFET | signal |

## Cross-check
Maker sheet for the exact part. The G, D, S order matches the existing `irf540n` item (same Infineon family) and the TO-220 order of the other power MOSFETs in this batch.

## Choices
Not marked logic level (RDS(on) at 10 V only). Qg is a maximum only (63 nC).

## Specs
Values as in the YAML (limits without typ; P-channel values are magnitudes). Page numbers are PDF pages of the file downloaded 2026-12.

| param | value | condition | page/table |
| --- | --- | --- | --- |
| type | N-channel enhancement MOSFET |  | PDF p1 (HEXFET N-channel) |
| vds | max 55 V |  | Infineon IRFZ44N Rev. 2.1 (11 August 2026), PDF page 1, Absolute Maximum Ratings / PDF p2 V(BR)DSS |
| vgs | max 20 V | ± (either polarity) | Infineon IRFZ44N Rev. 2.1 (11 August 2026), PDF page 1, Absolute Maximum Ratings (VGS) |
| id | max 49 A | TC = 25 °C, VGS = 10 V | Infineon IRFZ44N Rev. 2.1 (11 August 2026), PDF page 1, Absolute Maximum Ratings (ID @ TC = 25 °C) |
| ptot | max 94 W | TC = 25 °C | Infineon IRFZ44N Rev. 2.1 (11 August 2026), PDF page 1, Absolute Maximum Ratings (PD @ TC = 25 °C) |
| tj | max 175 °C |  | Infineon IRFZ44N Rev. 2.1 (11 August 2026), PDF page 1, Absolute Maximum Ratings (TJ, TSTG -55 to +175 °C) |
| vgs_th | min 2 V, max 4 V | VDS = VGS, ID = 250 µA | Infineon IRFZ44N Rev. 2.1 (11 August 2026), PDF page 2, Electrical Characteristics (VGS(th)) |
| rds_on | max 17.5 mΩ | VGS = 10 V, ID = 25 A | Infineon IRFZ44N Rev. 2.1 (11 August 2026), PDF page 2, Electrical Characteristics (RDS(on)) |
| qg | max 63 nC | ID = 25 A, VDS = 44 V, VGS = 10 V | Infineon IRFZ44N Rev. 2.1 (11 August 2026), PDF page 2, Electrical Characteristics (Qg) |
