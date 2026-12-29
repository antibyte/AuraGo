# Intel 8284A (DIP-18)

Generates the processor and peripheral clocks and synchronizes the READY and reset signals.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. F/C chooses the crystal or EFI clock source. CLK drives the CPU, while PCLK runs at half the CLK frequency.

## Evidence

Intel 8284A Clock Generator and Driver, figure 2

- <https://rutronic.eu/opisy/procowe/8284.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | CSYNC | Synchronize the clock divider | signal |
| 2 | PCLK | Peripheral clock output | signal |
| 3 | /AEN1 | Enable the corresponding ready input | signal |
| 4 | RDY1 | Peripheral ready input | signal |
| 5 | READY | Ready for data transfer | signal |
| 6 | RDY2 | Peripheral ready input | signal |
| 7 | /AEN2 | Enable the corresponding ready input | signal |
| 8 | CLK | Clock output | signal |
| 9 | GND | Ground | ground |
| 10 | RESET | Reset output | signal |
| 11 | /RES | Reset, active low | signal |
| 12 | OSC | Oscillator clock output | signal |
| 13 | F/C | External frequency or crystal selection | signal |
| 14 | EFI | External frequency input | signal |
| 15 | /ASYNC | Select ready synchronization stages | signal |
| 16 | X2 | Oscillator output | signal |
| 17 | X1 | Oscillator input | signal |
| 18 | VCC | Positive supply | power |

## Key data

- type — Clock generator
- interface — 8086 / 8088
