# stp55nf06l — STP55NF06L (TO-220) / STP55NF06L (TO-220)

Kind: authoritative maker document (STMicroelectronics)
Pins: 3; types: signal 3

## View
Shape `to`, package `to220` (TO-220), pins listed 1, 2, 3. Drawn from the front: label side towards you, leads pointing down.
Basis for the pin order: STMicroelectronics STP55NF06L Rev 4 (November 2006), PDF page 1: internal schematic diagram G(1), D(TAB or 2), S(3) and the TO-220 picture with leads 1 2 3.

## Sources
1. STMicroelectronics STP55NF06L / STB55NF06L / STB55NF06L-1 N-channel 60 V STripFET II Power MOSFET, Rev 4 (November 2006), PDF pages 1, 3, 4 and 5. https://www.st.com/resource/en/datasheet/stp55nf06l.pdf. Accessed 2026-12.

## Pin table
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | G | Gate | Gate | signal |
| 2 | D | Drain, also on the tab | Drain, auch an der Metallfahne | signal |
| 3 | S | Source of the N-channel MOSFET | Source des N-Kanal-MOSFET | signal |

## Cross-check
Maker sheet for the exact part. G(1), D(2 or tab), S(3) matches the other TO-220 MOSFETs of the batch.

## Choices
Logic level by the catalog rule (RDS(on) specified at 5 V or below). Qg at VGS = 4.5 V, VDD = 48 V, ID = 55 A (typ 27, max 37 nC). VGS(th): min 1 V, typ 1.7 V, no maximum in the table (rendered PDF page 4 and read the table). ID and PTOT are at TC = 25 °C.

## Specs
Values as in the YAML (limits without typ; P-channel values are magnitudes). Page numbers are PDF pages of the file downloaded 2026-12.

| param | value | condition | page/table |
| --- | --- | --- | --- |
| type | N-channel enhancement MOSFET, logic level |  | PDF p1 title (N-channel) |
| vds | max 60 V |  | STMicroelectronics STP55NF06L Rev 4 (November 2006), PDF page 3, Absolute Maximum Ratings / PDF p2 V(BR)DSS |
| vgs | max 16 V | ± (either polarity) | STMicroelectronics STP55NF06L Rev 4 (November 2006), PDF page 3, Absolute Maximum Ratings (VGS) |
| id | max 55 A | TC = 25 °C | STMicroelectronics STP55NF06L Rev 4 (November 2006), PDF page 3, Absolute Maximum Ratings (ID @ TC = 25 °C) |
| ptot | max 95 W | TC = 25 °C | STMicroelectronics STP55NF06L Rev 4 (November 2006), PDF page 3, Absolute Maximum Ratings (PD @ TC = 25 °C) |
| tj | max 175 °C |  | STMicroelectronics STP55NF06L Rev 4, PDF page 3, Table 1 (TJ, Tstg -55 to 175 °C) |
| vgs_th | min 1 V, typ 1.7 V | VDS = VGS, ID = 250 µA | STMicroelectronics STP55NF06L Rev 4, PDF page 4, Table 3 (VGS(th)) |
| rds_on | typ 14 mΩ, max 18 mΩ | VGS = 10 V, ID = 27.5 A | STMicroelectronics STP55NF06L Rev 4 (November 2006), PDF pages 4 and 5, Electrical Characteristics (RDS(on)) |
| rds_on | typ 16 mΩ, max 20 mΩ | VGS = 5 V, ID = 27.5 A | STMicroelectronics STP55NF06L Rev 4 (November 2006), PDF pages 4 and 5, Electrical Characteristics (RDS(on)) |
| qg | typ 27 nC, max 37 nC | VGS = 4.5 V, VDD = 48 V, ID = 55 A | STMicroelectronics STP55NF06L Rev 4 (November 2006), PDF pages 4 and 5, Electrical Characteristics (Qg) |
