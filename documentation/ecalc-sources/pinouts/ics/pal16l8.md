# MMI PAL16L8 / PAL16R8

Early expansion cards use these fuse-programmed logic arrays to decode addresses or store bus states. The L8 uses combinational logic, while the R8 clocks eight registers.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. On the L8 pins 1 and 11 are logic inputs. The R8 requires a clock on pin 1 and uses pin 11 to enable its outputs. The actual equations depend on the target board.

## Evidence

Checked 2026-12-30. Monolithic Memories, PAL Handbook, third edition, ordering and package drawings. MMI Bipolar LSI Databook PAL16L8 and PAL16R8 logic diagrams. TI PAL16 family top views.

- <https://bitsavers.trailing-edge.com/components/mmi/_dataBooks/1980_MMI_Bipolar_LSI_Databook_2ed.pdf#page=76>
- <https://www.bitsavers.org/components/mmi/_dataBooks/1983_MMI_PAL_Handbook_3ed.pdf#page=28>
- <https://www.bitsavers.org/components/mmi/_dataBooks/1983_MMI_PAL_Handbook_3ed.pdf#page=29>
- <https://www.ti.com/lit/ds/symlink/pal16r8am.pdf#page=1>
- <https://bitsavers.trailing-edge.com/components/mmi/_dataBooks/1980_MMI_Bipolar_LSI_Databook_2ed.pdf#page=77>
- <https://www.ti.com/lit/ds/symlink/pal16r8am.pdf#page=2>

## Pin-compatible positions

- PAL16L8CN / PAL16L8CJ — DIP-20 / CDIP-20
- PAL16R8CN / PAL16R8CJ — DIP-20 / CDIP-20

## PAL16L8CN / PAL16L8CJ

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | I | Dedicated logic input | io |
| 2 | I | Dedicated logic input | io |
| 3 | I | Dedicated logic input | io |
| 4 | I | Dedicated logic input | io |
| 5 | I | Dedicated logic input | io |
| 6 | I | Dedicated logic input | io |
| 7 | I | Dedicated logic input | io |
| 8 | I | Dedicated logic input | io |
| 9 | I | Dedicated logic input | io |
| 10 | GND | Ground | ground |
| 11 | I | Dedicated logic input | io |
| 12 | /O | Active-low combinational output | signal |
| 13 | I/O | Programmable input or output with feedback | io |
| 14 | I/O | Programmable input or output with feedback | io |
| 15 | I/O | Programmable input or output with feedback | io |
| 16 | I/O | Programmable input or output with feedback | io |
| 17 | I/O | Programmable input or output with feedback | io |
| 18 | I/O | Programmable input or output with feedback | io |
| 19 | /O | Active-low combinational output | signal |
| 20 | VCC | Positive supply | power |

## PAL16R8CN / PAL16R8CJ

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | CLK | Rising-edge register clock | signal |
| 2 | I | Dedicated logic input | io |
| 3 | I | Dedicated logic input | io |
| 4 | I | Dedicated logic input | io |
| 5 | I | Dedicated logic input | io |
| 6 | I | Dedicated logic input | io |
| 7 | I | Dedicated logic input | io |
| 8 | I | Dedicated logic input | io |
| 9 | I | Dedicated logic input | io |
| 10 | GND | Ground | ground |
| 11 | /OE | Active-low register output enable | signal |
| 12 | /Q | Inverted register output | signal |
| 13 | /Q | Inverted register output | signal |
| 14 | /Q | Inverted register output | signal |
| 15 | /Q | Inverted register output | signal |
| 16 | /Q | Inverted register output | signal |
| 17 | /Q | Inverted register output | signal |
| 18 | /Q | Inverted register output | signal |
| 19 | /Q | Inverted register output | signal |
| 20 | VCC | Positive supply | power |

## Key data

- type — Bipolar programmable array logic
- interface — PAL · TTL
