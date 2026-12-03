# bat54 — BAT54 (SOT-23) / BAT54 (SOT-23)

Kind: authoritative maker document (pins and key data)
Pins: 3 per variant; types: bat54 signal 2, nc 1; bat54a, bat54c, bat54s signal 3

## View
Shape `to`, package `sot23`: top view, marking side up, pin 1 lower left, pin 2 lower right, pin 3 top.

## Sources
1. Diodes Incorporated, BAT54/A/C/S Surface-Mount Schottky Barrier Diode, DS11005 Rev. 35-2, October 2026. https://www.diodes.com/assets/Datasheets/ds11005.pdf. Read: page 1 (top-view circuit diagrams, I rendered the figure), pages 2 (ratings, electrical table). Accessed 2026-12.
2. Diotec Semiconductor, BAT54, BAT54A, BAT54C, BAT54S SMD Small Signal Schottky Diodes, version 2026-05-22. https://diotec.com/request/datasheet/bat54.pdf. Read: pages 1 and 2 (pin diagrams with numbers 1, 2, 3, marking codes, characteristics). Accessed 2026-12.

## Cross-check
Both makers give the same circuits and the same pin numbers: BAT54 pin 1 anode, pin 2 NC, pin 3 cathode; BAT54C pins 1, 2 anodes, pin 3 common cathode; BAT54A pins 1, 2 cathodes, pin 3 common anode; BAT54S pin 1 anode, pin 2 cathode, pin 3 series point (Diotec figure with numbers; Diodes figure shows the same diode directions at the same positions). Electrical values agree (VRRM 30 V, IO 200 mA, IFSM 600 mA, trr 5 ns); Diotec states VF at 100 mA as 1000 mV, Diodes 800 mV: the catalog uses Diodes' value for the headline numbers and Diotec's differs by maker.

## Choices
- The marking codes are Diotec's (L4, L42, L43, L44, commercial grade BAT54S-C: KL1); marked "(Diotec)" in the value. Diodes' marking figure was not transcribed.
- `if_av` is Diodes' IO (average rectified output current), 200 mA.
- Specs are identical for the four variants (Diodes lists one set of values).

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| bat54 | type | Schottky diode, single | p. 1, circuit diagrams |
| bat54 | marking | L4 (Diotec) | Diotec p. 1, marking code table |
| bat54 | vrrm | max 30 V | p. 2, maximum ratings |
| bat54 | if_av | max 200 mA (Average rectified output current IO) | p. 2, maximum ratings |
| bat54 | ifsm | max 600 mA (t < 1 s) | p. 2, maximum ratings |
| bat54 | ptot | max 200 mW (On FR-4 board with recommended pad layout) | p. 2, thermal characteristics |
| bat54 | tj | max 150 °C (Operating and storage temperature range −65 … +150 °C) | p. 2, thermal characteristics |
| bat54 | tstg | min -65 °C, max 150 °C | p. 2, thermal characteristics |
| bat54 | vf | max 0.24 V (IF = 0.1 mA) | p. 2, electrical characteristics |
| bat54 | vf | max 0.32 V (IF = 1 mA) | p. 2, electrical characteristics |
| bat54 | vf | max 0.4 V (IF = 10 mA) | p. 2, electrical characteristics |
| bat54 | vf | max 0.5 V (IF = 30 mA) | p. 2, electrical characteristics |
| bat54 | vf | max 0.8 V (IF = 100 mA) | p. 2, electrical characteristics |
| bat54 | ir | max 2 µA (VR = 25 V) | p. 2, electrical characteristics |
| bat54 | trr | max 5 ns (IF = 10 mA through IR = 10 mA to IR = 1 mA, RL = 100 Ω) | p. 2, electrical characteristics |
| bat54a | type | Schottky diode pair, common anode | p. 1, circuit diagrams |
| bat54a | marking | L42 (Diotec) | Diotec p. 1, marking code table |
| bat54a | vrrm | max 30 V | p. 2, maximum ratings |
| bat54a | if_av | max 200 mA (Average rectified output current IO) | p. 2, maximum ratings |
| bat54a | ifsm | max 600 mA (t < 1 s) | p. 2, maximum ratings |
| bat54a | ptot | max 200 mW (On FR-4 board with recommended pad layout) | p. 2, thermal characteristics |
| bat54a | tj | max 150 °C (Operating and storage temperature range −65 … +150 °C) | p. 2, thermal characteristics |
| bat54a | tstg | min -65 °C, max 150 °C | p. 2, thermal characteristics |
| bat54a | vf | max 0.24 V (IF = 0.1 mA) | p. 2, electrical characteristics |
| bat54a | vf | max 0.32 V (IF = 1 mA) | p. 2, electrical characteristics |
| bat54a | vf | max 0.4 V (IF = 10 mA) | p. 2, electrical characteristics |
| bat54a | vf | max 0.5 V (IF = 30 mA) | p. 2, electrical characteristics |
| bat54a | vf | max 0.8 V (IF = 100 mA) | p. 2, electrical characteristics |
| bat54a | ir | max 2 µA (VR = 25 V) | p. 2, electrical characteristics |
| bat54a | trr | max 5 ns (IF = 10 mA through IR = 10 mA to IR = 1 mA, RL = 100 Ω) | p. 2, electrical characteristics |
| bat54c | type | Schottky diode pair, common cathode | p. 1, circuit diagrams |
| bat54c | marking | L43 (Diotec) | Diotec p. 1, marking code table |
| bat54c | vrrm | max 30 V | p. 2, maximum ratings |
| bat54c | if_av | max 200 mA (Average rectified output current IO) | p. 2, maximum ratings |
| bat54c | ifsm | max 600 mA (t < 1 s) | p. 2, maximum ratings |
| bat54c | ptot | max 200 mW (On FR-4 board with recommended pad layout) | p. 2, thermal characteristics |
| bat54c | tj | max 150 °C (Operating and storage temperature range −65 … +150 °C) | p. 2, thermal characteristics |
| bat54c | tstg | min -65 °C, max 150 °C | p. 2, thermal characteristics |
| bat54c | vf | max 0.24 V (IF = 0.1 mA) | p. 2, electrical characteristics |
| bat54c | vf | max 0.32 V (IF = 1 mA) | p. 2, electrical characteristics |
| bat54c | vf | max 0.4 V (IF = 10 mA) | p. 2, electrical characteristics |
| bat54c | vf | max 0.5 V (IF = 30 mA) | p. 2, electrical characteristics |
| bat54c | vf | max 0.8 V (IF = 100 mA) | p. 2, electrical characteristics |
| bat54c | ir | max 2 µA (VR = 25 V) | p. 2, electrical characteristics |
| bat54c | trr | max 5 ns (IF = 10 mA through IR = 10 mA to IR = 1 mA, RL = 100 Ω) | p. 2, electrical characteristics |
| bat54s | type | Schottky diode pair in series | p. 1, circuit diagrams |
| bat54s | marking | L44 (Diotec) | Diotec p. 1, marking code table |
| bat54s | vrrm | max 30 V | p. 2, maximum ratings |
| bat54s | if_av | max 200 mA (Average rectified output current IO) | p. 2, maximum ratings |
| bat54s | ifsm | max 600 mA (t < 1 s) | p. 2, maximum ratings |
| bat54s | ptot | max 200 mW (On FR-4 board with recommended pad layout) | p. 2, thermal characteristics |
| bat54s | tj | max 150 °C (Operating and storage temperature range −65 … +150 °C) | p. 2, thermal characteristics |
| bat54s | tstg | min -65 °C, max 150 °C | p. 2, thermal characteristics |
| bat54s | vf | max 0.24 V (IF = 0.1 mA) | p. 2, electrical characteristics |
| bat54s | vf | max 0.32 V (IF = 1 mA) | p. 2, electrical characteristics |
| bat54s | vf | max 0.4 V (IF = 10 mA) | p. 2, electrical characteristics |
| bat54s | vf | max 0.5 V (IF = 30 mA) | p. 2, electrical characteristics |
| bat54s | vf | max 0.8 V (IF = 100 mA) | p. 2, electrical characteristics |
| bat54s | ir | max 2 µA (VR = 25 V) | p. 2, electrical characteristics |
| bat54s | trr | max 5 ns (IF = 10 mA through IR = 10 mA to IR = 1 mA, RL = 100 Ω) | p. 2, electrical characteristics |
