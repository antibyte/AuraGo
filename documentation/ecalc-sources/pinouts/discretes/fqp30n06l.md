# fqp30n06l — FQP30N06L (TO-220) / FQP30N06L (TO-220)

Kind: authoritative maker document (onsemi (Fairchild))
Pins: 3; types: signal 3

## View
Shape `to`, package `to220` (TO-220), pins listed 1, 2, 3. Drawn from the front: label side towards you, leads pointing down.
Basis for the pin order: Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 2: TO-220 drawing with G D S under the leads and the symbol.

## Sources
1. Fairchild Semiconductor FQP30N06L N-Channel QFET MOSFET 60 V, 32 A, 35 mΩ (hosted by onsemi), Rev. C1 (November 2013), PDF pages 2 and 3. https://www.onsemi.com/pdf/datasheet/fqp30n06l-d.pdf. Accessed 2026-12.

## Pin table
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | G | Gate | Gate | signal |
| 2 | D | Drain, also on the tab | Drain, auch an der Metallfahne | signal |
| 3 | S | Source of the N-channel MOSFET | Source des N-Kanal-MOSFET | signal |

## Cross-check
Maker sheet for the exact part (Fairchild, now onsemi). G, D, S matches the other TO-220 MOSFETs of the batch.

## Choices
Logic level by the catalog rule (RDS(on) specified at 5 V or below; the L parts are marketed as logic level). Qg condition VGS = 5 V. VGS(th) 1.0 to 2.5 V. ID at TC = 25 °C.

## Specs
Values as in the YAML (limits without typ; P-channel values are magnitudes). Page numbers are PDF pages of the file downloaded 2026-12.

| param | value | condition | page/table |
| --- | --- | --- | --- |
| type | N-channel enhancement MOSFET, logic level |  | PDF p2 title (N-Channel QFET MOSFET) |
| vds | max 60 V |  | Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 2, Absolute Maximum Ratings / PDF p2 V(BR)DSS |
| vgs | max 20 V | ± (either polarity) | Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 2, Absolute Maximum Ratings (VGS) |
| id | max 32 A | TC = 25 °C | Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 2, Absolute Maximum Ratings (ID @ TC = 25 °C) |
| ptot | max 79 W | TC = 25 °C | Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 2, Absolute Maximum Ratings (PD @ TC = 25 °C) |
| tj | max 175 °C |  | Fairchild/onsemi FQP30N06L Rev. C1, PDF page 2, Absolute Maximum Ratings (TJ, TSTG -55 to +175 °C) |
| vgs_th | min 1 V, max 2.5 V | VDS = VGS, ID = 250 µA | Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 3, Electrical Characteristics (VGS(th)) |
| rds_on | typ 27 mΩ, max 35 mΩ | VGS = 10 V, ID = 16 A | Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 3, Electrical Characteristics (RDS(on)) |
| rds_on | typ 35 mΩ, max 45 mΩ | VGS = 5 V, ID = 16 A | Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 3, Electrical Characteristics (RDS(on)) |
| qg | typ 15 nC, max 20 nC | VGS = 5 V, VDS = 48 V, ID = 32 A | Fairchild/onsemi FQP30N06L Rev. C1 (November 2013), PDF page 3, Electrical Characteristics (Qg) |
