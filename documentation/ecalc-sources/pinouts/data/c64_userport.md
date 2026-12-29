# Commodore 64 · User Port

Rear expansion for parallel data and CIA shift registers. The numbered fingers are on top.

Drawing reference — Card edge, end on. The opposite face mirrors these positions. Pins 10 and 11 form an AC pair. Do not use either as a logic return.

## Evidence

Commodore 64 port diagrams, p. 4 · C64 Wiki, User Port

- <https://www.commodore.ca/wp-content/uploads/2018/11/commodore_pet_vic-20_c64_port_pinouts.pdf>
- <https://www.c64-wiki.com/wiki/User_Port>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | +5V | +5 V supply | power |
| 3 | /RESET | Reset, active low | signal |
| 4 | CNT1 | CIA serial clock or counter input | signal |
| 5 | SP1 | CIA serial shift register | data |
| 6 | CNT2 | CIA serial clock or counter input | signal |
| 7 | SP2 | CIA serial shift register | data |
| 8 | /PC2 | CIA 2 parallel port handshake output | signal |
| 9 | ATN | Attention line on the IEC serial bus | signal |
| 10 | 9VAC | 9 V AC winding, one of two ends | power |
| 11 | 9VAC | 9 V AC winding, one of two ends | power |
| 12 | GND | Ground | ground |
| A | GND | Ground | ground |
| B | /FLAG2 | CIA 2 falling-edge interrupt input | signal |
| C | PB0 | Port B, bit 0 | io |
| D | PB1 | Port B, bit 1 | io |
| E | PB2 | Port B, bit 2 | io |
| F | PB3 | Port B, bit 3 | io |
| H | PB4 | Port B, bit 4 | io |
| J | PB5 | Port B, bit 5 | io |
| K | PB6 | Port B, bit 6 | io |
| L | PB7 | Port B, bit 7 | io |
| M | PA2 | Port A, bit 2 | io |
| N | GND | Ground | ground |

## Key data

- type — 2 × 12 · 3.96 mm
- interface — CIA 1 / CIA 2
