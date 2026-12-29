# Atari 2600 / VCS · Cartridge Slot

Game cartridge interface of the Atari VCS. The front row runs from 1 to 12 with the console controls toward you.

Drawing reference — Slot, mating face. The opposite face mirrors these positions. The rear row runs back from 13 to 24. A12 is the active-high ROM select. Some schematics start numbering on the opposite face.

## Evidence

Atari 2600 ConsoleMods, Cartridge Port numbering · Deathskull Labs, cart slot · Grand Idea Studio, JP1 continuity

- <https://consolemods.org/wiki/Atari_2600%3AConnector_Pinouts>
- <https://arcarc.xmission.com/Web%20Archives/Deathskull%20%28May-2006%29/games/tech/2600cart.html>
- <https://grandideastudio.com/media/pp_atari2600_bankswitch_schematic.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A7 | Address bit 7 | data |
| 2 | A6 | Address bit 6 | data |
| 3 | A5 | Address bit 5 | data |
| 4 | A4 | Address bit 4 | data |
| 5 | A3 | Address bit 3 | data |
| 6 | A2 | Address bit 2 | data |
| 7 | A1 | Address bit 1 | data |
| 8 | A0 | Address bit 0 | data |
| 9 | D0 | Data bit 0 | data |
| 10 | D1 | Data bit 1 | data |
| 11 | D2 | Data bit 2 | data |
| 12 | GND | Ground | ground |
| 13 | GND | Ground | ground |
| 14 | +5V | +5 V supply | power |
| 15 | A8 | Address bit 8 | data |
| 16 | A9 | Address bit 9 | data |
| 17 | A11 | Address bit 11 | data |
| 18 | A10 | Address bit 10 | data |
| 19 | A12/CE | Address bit 12 selects the cartridge at high level | signal |
| 20 | D7 | Data bit 7 | data |
| 21 | D6 | Data bit 6 | data |
| 22 | D5 | Data bit 5 | data |
| 23 | D4 | Data bit 4 | data |
| 24 | D3 | Data bit 3 | data |

## Key data

- type — 2 × 12 · 2.54 mm
- interface — 6507 / ROM
