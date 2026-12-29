# Atari GTIA / CTIA (DIP-40)

The graphics interface converts ANTIC data to colour and luminance signals, and also reads controller triggers and console keys.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The drawing follows the GTIA in the 800XL. LUM3 sits on pin 31 apart from LUM0 to LUM2. Check colour timing and the television standard on older CTIA boards.

## Evidence

Atari 800XL Field Service Manual, Rev. 2, figure 1-5, GTIA

- <https://hardwarecomputerist.atariverse.com/media/pdf/manual/Atari%20800XL%20-%20Service%20%28Rev.%202%29.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A1 | Address bit 1 | data |
| 2 | A0 | Address bit 0 | data |
| 3 | VSS | Ground | ground |
| 4 | D3 | Data bit 3 | data |
| 5 | D2 | Data bit 2 | data |
| 6 | D1 | Data bit 1 | data |
| 7 | D0 | Data bit 0 | data |
| 8 | T0 | Controller trigger 0 | signal |
| 9 | T1 | Controller trigger 1 | signal |
| 10 | T2 | Controller trigger 2 | signal |
| 11 | T3 | Controller trigger 3 | signal |
| 12 | S0 | Console switch line 0 | io |
| 13 | S1 | Console switch line 1 | io |
| 14 | S2 | Console switch line 2 | io |
| 15 | S3 | Console switch line 3 | io |
| 16 | PAL | PAL colour delay | signal |
| 17 | CADJ | Colour delay adjustment | signal |
| 18 | AN0 | ANTIC to GTIA data 0 | data |
| 19 | AN1 | ANTIC to GTIA data 1 | data |
| 20 | AN2 | ANTIC to GTIA data 2 | data |
| 21 | COL | Colour signal | signal |
| 22 | LUM0 | Luminance output 0 | signal |
| 23 | LUM1 | Luminance output 1 | signal |
| 24 | LUM2 | Luminance output 2 | signal |
| 25 | CSYNC | Composite sync | signal |
| 26 | /HALT | Processor halt, active low | signal |
| 27 | VCC | Positive supply | power |
| 28 | OSC | Oscillator input | signal |
| 29 | Fφ0 | Fast phase zero clock | signal |
| 30 | φ2 | Clock phase | signal |
| 31 | LUM3 | Luminance output 3 | signal |
| 32 | /CS | Chip select, active low | signal |
| 33 | R/W | Read high, write low | signal |
| 34 | D7 | Data bit 7 | data |
| 35 | D6 | Data bit 6 | data |
| 36 | D5 | Data bit 5 | data |
| 37 | D4 | Data bit 4 | data |
| 38 | A4 | Address bit 4 | data |
| 39 | A3 | Address bit 3 | data |
| 40 | A2 | Address bit 2 | data |

## Key data

- type — Graphics interface
- interface — Atari 8-bit / ANTIC
