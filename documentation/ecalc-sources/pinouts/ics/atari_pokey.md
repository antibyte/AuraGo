# Atari POKEY (DIP-40)

POKEY combines four audio channels with keyboard scanning, eight paddle inputs and serial I/O.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The paddle channels are paired in the order 6/7, 4/5, 2/3, 0/1 down the left side. The audio signal is on pin 37.

## Evidence

Atari 800XL Field Service Manual, Rev. 2, figure 1-6

- <https://hardwarecomputerist.atariverse.com/media/pdf/manual/Atari%20800XL%20-%20Service%20%28Rev.%202%29.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VSS | Ground | ground |
| 2 | D3 | Data bit 3 | data |
| 3 | D4 | Data bit 4 | data |
| 4 | D5 | Data bit 5 | data |
| 5 | D6 | Data bit 6 | data |
| 6 | D7 | Data bit 7 | data |
| 7 | φ2 | Clock phase | signal |
| 8 | P6 | Paddle input 6 | signal |
| 9 | P7 | Paddle input 7 | signal |
| 10 | P4 | Paddle input 4 | signal |
| 11 | P5 | Paddle input 5 | signal |
| 12 | P2 | Paddle input 2 | signal |
| 13 | P3 | Paddle input 3 | signal |
| 14 | P0 | Paddle input 0 | signal |
| 15 | P1 | Paddle input 1 | signal |
| 16 | /KR2 | Keyboard matrix return | signal |
| 17 | VCC | Positive supply | power |
| 18 | /K5 | Keyboard scan line 5 | signal |
| 19 | /K4 | Keyboard scan line 4 | signal |
| 20 | /K3 | Keyboard scan line 3 | signal |
| 21 | /K2 | Keyboard scan line 2 | signal |
| 22 | /K1 | Keyboard scan line 1 | signal |
| 23 | /K0 | Keyboard scan line 0 | signal |
| 24 | SID | Serial data input | data |
| 25 | /KR1 | Keyboard matrix return | signal |
| 26 | BCLK | Bidirectional serial clock | signal |
| 27 | ACLK | Serial output clock | signal |
| 28 | SOD | Serial data output | data |
| 29 | /IRQ | Interrupt request, active low | signal |
| 30 | /CS0 | Chip select, active low | signal |
| 31 | CS1 | Chip select, active high | signal |
| 32 | R/W | Read high, write low | signal |
| 33 | A3 | Address bit 3 | data |
| 34 | A2 | Address bit 2 | data |
| 35 | A1 | Address bit 1 | data |
| 36 | A0 | Address bit 0 | data |
| 37 | AUDIO | Analogue audio output | signal |
| 38 | D0 | Data bit 0 | data |
| 39 | D1 | Data bit 1 | data |
| 40 | D2 | Data bit 2 | data |

## Key data

- type — Audio and I/O controller
- interface — Atari 8-bit / SIO
