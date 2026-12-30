# Lattice GAL16V8 / GAL22V10

These electrically reprogrammable parts combine an AND array with eight or ten output macrocells. They implement address decoding, control signals and small state machines.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The loaded equations determine which pins operate as outputs or feedback inputs. On the 28-contact GAL22V10 leave positions 1, 8, 15 and 22 open. Pin 2 is the clock-capable input.

## Evidence

Checked 2026-12-30. Lattice GAL16V8 and GAL22V10 data sheets, pin configurations, output logic macrocell modes and ordering codes.

- <https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/1029/GAL16V8.pdf#page=3>
- <https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/1029/GAL16V8.pdf#page=4>
- <https://datasheet.octopart.com/GAL22V10D-25QJ-Lattice-Semiconductor-datasheet-7620539.pdf#page=2>
- <https://datasheet.octopart.com/GAL22V10D-25QJ-Lattice-Semiconductor-datasheet-7620539.pdf#page=3>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | I/CLK | Logic input or register clock | signal |
| 2 | I | Dedicated logic input | io |
| 3 | I | Dedicated logic input | io |
| 4 | I | Dedicated logic input | io |
| 5 | I | Dedicated logic input | io |
| 6 | I | Dedicated logic input | io |
| 7 | I | Dedicated logic input | io |
| 8 | I | Dedicated logic input | io |
| 9 | I | Dedicated logic input | io |
| 10 | GND | Ground | ground |
| 11 | I-/OE | Logic input or active-low output enable | signal |
| 12 | I/O/Q | Macrocell input, combinational or registered output | io |
| 13 | I/O/Q | Macrocell input, combinational or registered output | io |
| 14 | I/O/Q | Macrocell input, combinational or registered output | io |
| 15 | I/O/Q | Macrocell input, combinational or registered output | io |
| 16 | I/O/Q | Macrocell input, combinational or registered output | io |
| 17 | I/O/Q | Macrocell input, combinational or registered output | io |
| 18 | I/O/Q | Macrocell input, combinational or registered output | io |
| 19 | I/O/Q | Macrocell input, combinational or registered output | io |
| 20 | VCC | Positive supply | power |

## Key data

- type — Reprogrammable array logic
- interface — GAL · E²CMOS
