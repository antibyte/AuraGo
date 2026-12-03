# irfp250n — IRFP250N (TO-247) / IRFP250N (TO-247)

Kind: authoritative maker document (Infineon (International Rectifier))
Pins: 3; types: signal 3

## View
Shape `to`, package `to247` (TO-247), pins listed 1, 2, 3. Drawn from the front: label side towards you, leads pointing down.
Basis for the pin order: Infineon IRFP250NPbF Rev. 2.1 (8 October 2024), PDF page 1: symbol figure (Gate Pin 1, Drain Pin 2 and Tab, Source Pin 3) and the TO-247AC picture with leads 1 2 3.

## Sources
1. Infineon / International Rectifier IRFP250NPbF HEXFET Power MOSFET, Rev. 2.1 (8 October 2024), PDF pages 1 and 2. https://www.infineon.com/assets/row/public/documents/24/49/infineon-irfp250n-datasheet-en.pdf. Accessed 2026-12.

## Pin table
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | G | Gate | Gate | signal |
| 2 | D | Drain, also on the tab | Drain, auch an der Metallfahne | signal |
| 3 | S | Source of the N-channel MOSFET | Source des N-Kanal-MOSFET | signal |

## Cross-check
Maker sheet for the exact part. Same G, D, S order as the TO-220 MOSFETs of the batch. Rendered PDF page 1 and read the figure.

## Choices
Not logic level. Qg is a maximum only. The tab note is my conclusion from 'Drain Pin 2, Tab', not a datasheet sentence.

## Specs
Values as in the YAML (limits without typ; P-channel values are magnitudes). Page numbers are PDF pages of the file downloaded 2026-12.

| param | value | condition | page/table |
| --- | --- | --- | --- |
| type | N-channel enhancement MOSFET |  | PDF p1 (HEXFET N-channel) |
| vds | max 200 V |  | Infineon IRFP250N Rev. 2.1 (8 October 2024), PDF page 1, Absolute Maximum Ratings / PDF p2 V(BR)DSS |
| vgs | max 20 V | ± (either polarity) | Infineon IRFP250N Rev. 2.1 (8 October 2024), PDF page 1, Absolute Maximum Ratings (VGS) |
| id | max 30 A | TC = 25 °C, VGS = 10 V | Infineon IRFP250N Rev. 2.1 (8 October 2024), PDF page 1, Absolute Maximum Ratings (ID @ TC = 25 °C) |
| ptot | max 214 W | TC = 25 °C | Infineon IRFP250N Rev. 2.1 (8 October 2024), PDF page 1, Absolute Maximum Ratings (PD @ TC = 25 °C) |
| tj | max 175 °C |  | Infineon IRFP250N Rev. 2.1 (8 October 2024), PDF page 1, Absolute Maximum Ratings (TJ, TSTG -55 to +175 °C) |
| vgs_th | min 2 V, max 4 V | VDS = VGS, ID = 250 µA | Infineon IRFP250N Rev. 2.1 (8 October 2024), PDF page 2, Electrical Characteristics (VGS(th)) |
| rds_on | max 75 mΩ | VGS = 10 V, ID = 18 A | Infineon IRFP250N Rev. 2.1 (8 October 2024), PDF page 2, Electrical Characteristics (RDS(on)) |
| qg | max 123 nC | ID = 18 A, VDS = 160 V, VGS = 10 V | Infineon IRFP250N Rev. 2.1 (8 October 2024), PDF page 2, Electrical Characteristics (Qg) |
