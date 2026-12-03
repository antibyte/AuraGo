# bav99 — BAV99 (SOT-23) / BAV99 (SOT-23)

Kind: authoritative maker document (pins and key data)
Pins: 3; types: signal 3

## View
Shape `to`, package `sot23`: top view, marking side up, pin 1 lower left, pin 2 lower right, pin 3 top.

## Sources
1. Diodes Incorporated, BAV99 Dual Surface-Mount Switching Diode, DS12007 Rev. 30-2, November 2026. https://www.diodes.com/assets/Datasheets/BAV99.pdf. Read: page 1 (internal schematic, I zoomed the figure: left diode anode at the lower left lead, right diode cathode at the lower right lead, series point on the top lead), page 2 (ratings, electrical table). Accessed 2026-12.
2. Diotec Semiconductor, BAV99, BAV99L, BAV199 SMD Small Signal Diodes, version 2026-11-20. https://diotec.com/request/datasheet/bav99.pdf. Read: pages 1 and 2 (SOT-23 outline with pin numbers 1, 2, 3, marking A7). Accessed 2026-12.

## Cross-check
The Diotec outline numbers the leads 1 (lower left), 2 (lower right) and 3 (top); the Diodes schematic places the same diode positions. The ratings agree on IFSM 2 A for 1 µs, VF 1.25 V at 150 mA and trr 4 ns; VRRM differs by maker (Diodes 75 V, Diotec 85 V for the BAV99 and 100 V for a BAV99L, not covered): the catalog uses Diodes' 75 V. Diotec lists IFAV 215 mA with one diode loaded; Diodes only IFM 300 mA, which the catalog uses.

## Choices
- Pin names `A1`, `K2`, `K1/A2` follow the circuit; the maker gives no pin names.
- Other SOT-23 dual diodes were not researched; the notes only say that a look-alike must be checked in its own sheet.

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| - | type | Dual switching diode in series | Diodes p. 1, internal schematic |
| - | marking | KJE (Diodes), A7 (Diotec) | Diodes p. 1 (marking), Diotec p. 1 |
| - | vrrm | max 75 V | p. 2, maximum ratings |
| - | if_dc | max 300 mA (Forward continuous current IFM) | p. 2, maximum ratings |
| - | ifsm | max 2 A (tp = 1 µs) | p. 2, maximum ratings |
| - | ifsm | max 1 A (t = 1 s) | p. 2, maximum ratings |
| - | ptot | max 350 mW (On PCB with 1 inch × 1 inch, 2 oz copper pads) | p. 2, thermal characteristics (note 6) |
| - | tj | max 150 °C (Operating and storage temperature range −55 … +150 °C) | p. 2, thermal characteristics |
| - | tstg | min -55 °C, max 150 °C | p. 2, thermal characteristics |
| - | vbr | min 75 V (IR = 2.5 µA) | p. 2, electrical characteristics |
| - | vf | max 0.715 V (IF = 1 mA) | p. 2, electrical characteristics |
| - | vf | max 0.855 V (IF = 10 mA) | p. 2, electrical characteristics |
| - | vf | max 1 V (IF = 50 mA) | p. 2, electrical characteristics |
| - | vf | max 1.25 V (IF = 150 mA) | p. 2, electrical characteristics |
| - | ir | max 2.5 µA (VR = 75 V) | p. 2, electrical characteristics |
| - | trr | max 4 ns (IF = IR = 10 mA, Irr = 0.1 × IR, RL = 100 Ω) | p. 2, electrical characteristics |
