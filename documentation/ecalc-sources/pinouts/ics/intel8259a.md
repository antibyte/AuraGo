# Intel 8259A PIC (DIP-28)

Resolves priority among eight interrupt sources. CAS0 to CAS2 support a cascade of interrupt controllers.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The eight requests enter at IR0 to IR7. INT goes to the processor and /INTA returns its acknowledgement.

## Evidence

Intel 8259A 231468-003, figure 2, DIP

- <https://www.scs.stanford.edu/05au-cs240c/lab/hardware/8259A.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /CS | Chip select, active low | signal |
| 2 | /WR | Write strobe, active low | signal |
| 3 | /RD | Read strobe, active low | signal |
| 4 | D7 | Data bit 7 | data |
| 5 | D6 | Data bit 6 | data |
| 6 | D5 | Data bit 5 | data |
| 7 | D4 | Data bit 4 | data |
| 8 | D3 | Data bit 3 | data |
| 9 | D2 | Data bit 2 | data |
| 10 | D1 | Data bit 1 | data |
| 11 | D0 | Data bit 0 | data |
| 12 | CAS0 | Cascade line 0 | signal |
| 13 | CAS1 | Cascade line 1 | signal |
| 14 | GND | Ground | ground |
| 15 | CAS2 | Cascade line 2 | signal |
| 16 | SP/EN | Master selection or transceiver enable | signal |
| 17 | INT | Interrupt request | signal |
| 18 | IR0 | Interrupt request 0 | signal |
| 19 | IR1 | Interrupt request 1 | signal |
| 20 | IR2 | Interrupt request 2 | signal |
| 21 | IR3 | Interrupt request 3 | signal |
| 22 | IR4 | Interrupt request 4 | signal |
| 23 | IR5 | Interrupt request 5 | signal |
| 24 | IR6 | Interrupt request 6 | signal |
| 25 | IR7 | Interrupt request 7 | signal |
| 26 | /INTA | Interrupt acknowledge, active low | signal |
| 27 | A0 | Address bit 0 | data |
| 28 | VCC | Positive supply | power |

## Key data

- type — Interrupt controller
- interface — 8 × IRQ
