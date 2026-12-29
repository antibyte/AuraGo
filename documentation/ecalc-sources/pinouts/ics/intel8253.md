# Intel 8253 / 8254 PIT (DIP-24)

Three separate counters for time bases, periodic interrupts and tone generation in early PCs.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Each counter has its own CLK, GATE and OUT. The pin arrangement is shared, but only the 8254 supports the read-back command.

## Evidence

Intel 8253-5 and 8254 programmable interval timer data sheets, DIP pin configurations

- <https://radio-hobby.org/uploads/datasheet/155/8253/8253-5.pdf>
- <https://www.scs.stanford.edu/10wi-cs140/pintos/specs/8254.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | D7 | Data bit 7 | data |
| 2 | D6 | Data bit 6 | data |
| 3 | D5 | Data bit 5 | data |
| 4 | D4 | Data bit 4 | data |
| 5 | D3 | Data bit 3 | data |
| 6 | D2 | Data bit 2 | data |
| 7 | D1 | Data bit 1 | data |
| 8 | D0 | Data bit 0 | data |
| 9 | CLK0 | Clock of counter 0 | signal |
| 10 | OUT0 | Output of counter 0 | signal |
| 11 | GATE0 | Gate of counter 0 | signal |
| 12 | GND | Ground | ground |
| 13 | OUT1 | Output of counter 1 | signal |
| 14 | GATE1 | Gate of counter 1 | signal |
| 15 | CLK1 | Clock of counter 1 | signal |
| 16 | GATE2 | Gate of counter 2 | signal |
| 17 | OUT2 | Output of counter 2 | signal |
| 18 | CLK2 | Clock of counter 2 | signal |
| 19 | A0 | Address bit 0 | data |
| 20 | A1 | Address bit 1 | data |
| 21 | /CS | Chip select, active low | signal |
| 22 | /RD | Read strobe, active low | signal |
| 23 | /WR | Write strobe, active low | signal |
| 24 | VCC | Positive supply | power |

## Key data

- type — Programmable interval timer
- interface — 3 × 16 Bit
