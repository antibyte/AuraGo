# PIC16F84A (DIP-18)

Classic PIC with 13 port pins and data EEPROM. DIP-18, top view.

RA4 doubles as the Timer0 input and has an open-drain output. Serial programming uses RB6 for clock and RB7 for data.

## Evidence

- [Microchip PIC16F84A DS35007B, pp. 3 and 6, 18-pin PDIP and Table 1-1, ICSP section](https://ww1.microchip.com/downloads/en/DeviceDoc/35007b.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | RA2 | Port A bit 2 |
| 2 | RA3 | Port A bit 3 |
| 3 | RA4/T0CKI | Port A bit 4, Timer 0 clock input |
| 4 | MCLR/VPP | Active-low master clear and programming voltage |
| 5 | VSS | Ground |
| 6 | RB0/INT | Port B bit 0, External interrupt |
| 7 | RB1 | Port B bit 1 |
| 8 | RB2 | Port B bit 2 |
| 9 | RB3 | Port B bit 3 |
| 10 | RB4 | Port B bit 4 |
| 11 | RB5 | Port B bit 5 |
| 12 | RB6/PGC | Port B bit 6, Programming clock |
| 13 | RB7/PGD | Port B bit 7, Programming data |
| 14 | VDD | Positive supply |
| 15 | OSC2 | Oscillator output |
| 16 | OSC1 | Oscillator input |
| 17 | RA0 | Port A bit 0 |
| 18 | RA1 | Port A bit 1 |
