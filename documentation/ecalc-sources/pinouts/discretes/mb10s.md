# mb10s — MB10S (SOIC-4) / MB10S (SOIC-4)

Kind: authoritative maker document (pins and key data)
Pins: 4 per variant; types: power 3, ground 1

## View
Shape `soic`, 4 pins: notch at the top, pin 1 top left, counter-clockwise (left column 1 top, 2 bottom; right column 3 bottom, 4 top). The part has no notch: the view is the maker's top view turned 90° so that + (pin 1) and - (pin 2) are on the left and the two ~ (pins 3, 4) on the right.

## Sources
1. Diotec Semiconductor, MB2S ... MB10S SMD Single Phase Diode Bridge Rectifier, version 2026-05-15. https://diotec.com/request/datasheet/mb2s.pdf. Read: pages 1 and 2 (page 1 rendered: picture with + - ~ ~, circuit, type table MB2S ... MB10S, footnote 3 "Bar denotes DC side"). Accessed 2026-12.
2. Vishay, MB2S, MB4S, MB6S Miniature Glass Passivated Fast Recovery Surface-Mount Bridge Rectifier, document 88661, Revision 31-Oct-2025. https://www.vishay.com/docs/88661/mb2s.pdf. Read: pages 1 and 2 (picture MBS (TO-269AA) with + - ~ ~; ratings: 0.5 A, 35 A, 1.0 V at 0.4 A). Accessed 2026-12.

## Cross-check
Diotec and Vishay agree on the case (TO-269AA / MBS), on the circuit (four diodes, two DC and two AC terminals) and on the values for MB2S to MB6S (0.5 A on PCB, 0.8 A on aluminium, IFSM 35 A, VF 1.0 V at 0.4 A, 5 µA). The grouping of the leads (+ and - on one side, ~ ~ on the other) is in both pictures. UNVERIFIED: which of the two DC leads sits at the top when the part is drawn like a SOIC: the pictures are perspective 3D views and no figure numbers the leads; the order + (top) / - (bottom) with the two ~ on the right follows Diotec's reading-orientation picture (~ ~ on the top edge, + at the left and - at the right on the bottom edge, turned 90° clockwise).

## Choices
- The plan's `soic` (4 pins) is the package that fits: the MBS has four gull-wing leads, two per side. Not `dip`, because the case is surface mount.
- MB10S is the headline because the brief names it; Vishay's sheet does not cover it, so the values are Diotec's (VRRM per Diotec's table: MB2S 200 V ... MB10S 1000 V).
- Two `if_av` specs: 0.5 A on a glass-epoxy PCB with 25 mm² pads and 0.8 A on an alumina substrate (Diotec notes 6 and 7); IFSM is per diode, valid for 60 Hz (50 Hz: 32 A).
- Marking codes are Diotec's (MC, ME, MJ, MK, MM followed by a production code); marked (Diotec) in the value.

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| mb10s | type | Single-phase bridge rectifier, SMD, 0.5 A | p. 1, title |
| mb10s | marking | MM XXX (Diotec; XXX = production code) | p. 1, type table (code) |
| mb10s | vrrm | max 1000 V | p. 1, maximum ratings |
| mb10s | if_av | max 0.5 A (TA = 40 °C, on PCB with 25 mm² pads per terminal) | p. 1, maximum ratings (notes 6, 7) |
| mb10s | if_av | max 0.8 A (TA = 40 °C, on alumina substrate) | p. 1, maximum ratings (notes 6, 7) |
| mb10s | ifsm | max 35 A (8.3 ms half sine-wave (60 Hz), per diode) | p. 1, maximum ratings (note 5) |
| mb10s | tj | max 150 °C (Junction temperature −50 … +150 °C) | p. 1, maximum ratings |
| mb10s | tstg | min -50 °C, max 150 °C | p. 1, maximum ratings |
| mb10s | vf | max 1 V (Per diode, IF = 0.4 A) | p. 2, characteristics |
| mb10s | ir | max 5 µA (Per diode, VR = VRRM, Tj = 25 °C) | p. 2, characteristics |
| mb10s | trr | typ 1500 ns (IF = 0.5 A through IR = 1 A to IR = 0.25 A) | p. 2, characteristics |
| mb2s | type | Single-phase bridge rectifier, SMD, 0.5 A | p. 1, title |
| mb2s | marking | MC XXX (Diotec; XXX = production code) | p. 1, type table (code) |
| mb2s | vrrm | max 200 V | p. 1, maximum ratings |
| mb2s | if_av | max 0.5 A (TA = 40 °C, on PCB with 25 mm² pads per terminal) | p. 1, maximum ratings (notes 6, 7) |
| mb2s | if_av | max 0.8 A (TA = 40 °C, on alumina substrate) | p. 1, maximum ratings (notes 6, 7) |
| mb2s | ifsm | max 35 A (8.3 ms half sine-wave (60 Hz), per diode) | p. 1, maximum ratings (note 5) |
| mb2s | tj | max 150 °C (Junction temperature −50 … +150 °C) | p. 1, maximum ratings |
| mb2s | tstg | min -50 °C, max 150 °C | p. 1, maximum ratings |
| mb2s | vf | max 1 V (Per diode, IF = 0.4 A) | p. 2, characteristics |
| mb2s | ir | max 5 µA (Per diode, VR = VRRM, Tj = 25 °C) | p. 2, characteristics |
| mb2s | trr | typ 1500 ns (IF = 0.5 A through IR = 1 A to IR = 0.25 A) | p. 2, characteristics |
| mb4s | type | Single-phase bridge rectifier, SMD, 0.5 A | p. 1, title |
| mb4s | marking | ME XXX (Diotec; XXX = production code) | p. 1, type table (code) |
| mb4s | vrrm | max 400 V | p. 1, maximum ratings |
| mb4s | if_av | max 0.5 A (TA = 40 °C, on PCB with 25 mm² pads per terminal) | p. 1, maximum ratings (notes 6, 7) |
| mb4s | if_av | max 0.8 A (TA = 40 °C, on alumina substrate) | p. 1, maximum ratings (notes 6, 7) |
| mb4s | ifsm | max 35 A (8.3 ms half sine-wave (60 Hz), per diode) | p. 1, maximum ratings (note 5) |
| mb4s | tj | max 150 °C (Junction temperature −50 … +150 °C) | p. 1, maximum ratings |
| mb4s | tstg | min -50 °C, max 150 °C | p. 1, maximum ratings |
| mb4s | vf | max 1 V (Per diode, IF = 0.4 A) | p. 2, characteristics |
| mb4s | ir | max 5 µA (Per diode, VR = VRRM, Tj = 25 °C) | p. 2, characteristics |
| mb4s | trr | typ 1500 ns (IF = 0.5 A through IR = 1 A to IR = 0.25 A) | p. 2, characteristics |
| mb6s | type | Single-phase bridge rectifier, SMD, 0.5 A | p. 1, title |
| mb6s | marking | MJ XXX (Diotec; XXX = production code) | p. 1, type table (code) |
| mb6s | vrrm | max 600 V | p. 1, maximum ratings |
| mb6s | if_av | max 0.5 A (TA = 40 °C, on PCB with 25 mm² pads per terminal) | p. 1, maximum ratings (notes 6, 7) |
| mb6s | if_av | max 0.8 A (TA = 40 °C, on alumina substrate) | p. 1, maximum ratings (notes 6, 7) |
| mb6s | ifsm | max 35 A (8.3 ms half sine-wave (60 Hz), per diode) | p. 1, maximum ratings (note 5) |
| mb6s | tj | max 150 °C (Junction temperature −50 … +150 °C) | p. 1, maximum ratings |
| mb6s | tstg | min -50 °C, max 150 °C | p. 1, maximum ratings |
| mb6s | vf | max 1 V (Per diode, IF = 0.4 A) | p. 2, characteristics |
| mb6s | ir | max 5 µA (Per diode, VR = VRRM, Tj = 25 °C) | p. 2, characteristics |
| mb6s | trr | typ 1500 ns (IF = 0.5 A through IR = 1 A to IR = 0.25 A) | p. 2, characteristics |
| mb8s | type | Single-phase bridge rectifier, SMD, 0.5 A | p. 1, title |
| mb8s | marking | MK XXX (Diotec; XXX = production code) | p. 1, type table (code) |
| mb8s | vrrm | max 800 V | p. 1, maximum ratings |
| mb8s | if_av | max 0.5 A (TA = 40 °C, on PCB with 25 mm² pads per terminal) | p. 1, maximum ratings (notes 6, 7) |
| mb8s | if_av | max 0.8 A (TA = 40 °C, on alumina substrate) | p. 1, maximum ratings (notes 6, 7) |
| mb8s | ifsm | max 35 A (8.3 ms half sine-wave (60 Hz), per diode) | p. 1, maximum ratings (note 5) |
| mb8s | tj | max 150 °C (Junction temperature −50 … +150 °C) | p. 1, maximum ratings |
| mb8s | tstg | min -50 °C, max 150 °C | p. 1, maximum ratings |
| mb8s | vf | max 1 V (Per diode, IF = 0.4 A) | p. 2, characteristics |
| mb8s | ir | max 5 µA (Per diode, VR = VRRM, Tj = 25 °C) | p. 2, characteristics |
| mb8s | trr | typ 1500 ns (IF = 0.5 A through IR = 1 A to IR = 0.25 A) | p. 2, characteristics |
