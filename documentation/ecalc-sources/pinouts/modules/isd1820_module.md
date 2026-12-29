# ISD1820 · Voice recorder

Blue voice recorder board, with the three buttons at the bottom. P1 is on the right, with VCC at the top. A and B label the two speaker terminals at the left.

Component side, oriented as described. The loudspeaker connects across both outputs. Neither terminal is ground. PLAYE starts playback on an edge, PLAYL follows the level.

## Evidence

EIModule ISD1820 Module Manual, §2 P1 schematic and board photo · ISD1820 Voice Record Module guide

- <https://www.gotronik.pl/img/isd1820_module_manual_v01.pdf>
- <https://dl.dragonwake.com/download/Ex-Module/isd1820/ISD1820_manual.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VCC | Positive supply | power |
| 2 | VCC | Positive supply | power |
| 3 | LED | Recording indicator output | signal |
| 4 | REC | Record while high | signal |
| 5 | NC | No connection | nc |
| 6 | PLAYE | Start playback on rising edge | signal |
| 7 | FT | Microphone feed-through control | signal |
| 8 | PLAYL | Play while high | signal |
| 9 | GND | Ground | ground |
| 10 | GND | Ground | ground |
| A | SPK_A | Bridge amplifier output to loudspeaker | signal |
| B | SPK_B | Bridge amplifier output to loudspeaker | signal |

## Key data

- type — ISD1820P · 2 × 5
- interface — REC / PLAYE / PLAYL
