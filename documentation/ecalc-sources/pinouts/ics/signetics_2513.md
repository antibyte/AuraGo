# Signetics 2513

The 2513 generates five pixels of a character row at once. Six character bits select one of 64 glyphs and three row bits step through the strokes.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The original three-supply chip needs −12 V at 1, ground at 10, −5 V at 12 and +5 V at 24. Check the exact mask and supply requirements of replacements.

## Evidence

Checked 2026-12-30. Signetics 2513, Silicon Gate MOS 2500 series, N/I package diagram, output rows and supply table.

- <https://amigan.yatho.com/2513.pdf#page=1>
- <https://amigan.yatho.com/2513.pdf#page=2>
- <https://amigan.yatho.com/2513.pdf#page=3>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VGG | Gate supply −12 V | power |
| 2 | NC | No connection | nc |
| 3 | NC | No connection | nc |
| 4 | OUT1 | Dot column output 1 | data |
| 5 | OUT2 | Dot column output 2 | data |
| 6 | OUT3 | Dot column output 3 | data |
| 7 | OUT4 | Dot column output 4 | data |
| 8 | OUT5 | Dot column output 5 | data |
| 9 | NC | No connection | nc |
| 10 | GND | Ground | ground |
| 11 | CE | Character output enable | signal |
| 12 | VDD | Negative supply −5 V | power |
| 13 | NC | No connection | nc |
| 14 | A1 | Row address input A1 | data |
| 15 | A2 | Row address input A2 | data |
| 16 | A3 | Row address input A3 | data |
| 17 | A4 | Character code input A4 | data |
| 18 | A5 | Character code input A5 | data |
| 19 | A6 | Character code input A6 | data |
| 20 | A7 | Character code input A7 | data |
| 21 | A8 | Character code input A8 | data |
| 22 | A9 | Character code input A9 | data |
| 23 | NC | No connection | nc |
| 24 | VCC | Positive supply +5 V | power |

## Key data

- type — Character generator ROM
- interface — ASCII · 64 × 8 × 5
