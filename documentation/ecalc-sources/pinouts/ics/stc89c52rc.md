# STC89C52RC HD (DIP-40)

STC 8051-compatible flash MCU, HD revision. DIP-40, top view.

This HD drawing uses PSEN, ALE and EA on pins 29–31. UART programming uses P3.0 and P3.1.

## Evidence

- [STC89/90 series technical manual, section 2.4.1, p. 46, STC89C52RC/RD+ HD PDIP40 diagram](https://atta.szlcsc.com/upload/public/pdf/source/20250113/3155B94FD542AC25BCD456F6E5C00A90.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | P1.0/T2 | Port 1 bit 0, T2 |
| 2 | P1.1/T2EX | Port 1 bit 1, T2EX |
| 3 | P1.2 | Port 1 bit 2 |
| 4 | P1.3 | Port 1 bit 3 |
| 5 | P1.4 | Port 1 bit 4 |
| 6 | P1.5 | Port 1 bit 5 |
| 7 | P1.6 | Port 1 bit 6 |
| 8 | P1.7 | Port 1 bit 7 |
| 9 | RST | Active-high reset input |
| 10 | P3.0/RXD | Port 3 bit 0, UART receive |
| 11 | P3.1/TXD | Port 3 bit 1, UART transmit |
| 12 | P3.2/INT0 | Port 3 bit 2, INT0 |
| 13 | P3.3/INT1 | Port 3 bit 3, INT1 |
| 14 | P3.4/T0 | Port 3 bit 4, T0 |
| 15 | P3.5/T1 | Port 3 bit 5, T1 |
| 16 | P3.6/WR | Port 3 bit 6, External memory write |
| 17 | P3.7/RD | Port 3 bit 7, External memory read |
| 18 | XTAL2 | Oscillator output |
| 19 | XTAL1 | Oscillator input |
| 20 | GND | Ground |
| 21 | P2.0/A8 | Port 2 bit 0, address bit 8 |
| 22 | P2.1/A9 | Port 2 bit 1, address bit 9 |
| 23 | P2.2/A10 | Port 2 bit 2, address bit 10 |
| 24 | P2.3/A11 | Port 2 bit 3, address bit 11 |
| 25 | P2.4/A12 | Port 2 bit 4, address bit 12 |
| 26 | P2.5/A13 | Port 2 bit 5, address bit 13 |
| 27 | P2.6/A14 | Port 2 bit 6, address bit 14 |
| 28 | P2.7/A15 | Port 2 bit 7, address bit 15 |
| 29 | /PSEN | Read strobe for external program memory |
| 30 | ALE | Address latch enable |
| 31 | /EA | External program memory selection |
| 32 | P0.7/AD7 | Port 0 bit 7, multiplexed address/data bit 7 |
| 33 | P0.6/AD6 | Port 0 bit 6, multiplexed address/data bit 6 |
| 34 | P0.5/AD5 | Port 0 bit 5, multiplexed address/data bit 5 |
| 35 | P0.4/AD4 | Port 0 bit 4, multiplexed address/data bit 4 |
| 36 | P0.3/AD3 | Port 0 bit 3, multiplexed address/data bit 3 |
| 37 | P0.2/AD2 | Port 0 bit 2, multiplexed address/data bit 2 |
| 38 | P0.1/AD1 | Port 0 bit 1, multiplexed address/data bit 1 |
| 39 | P0.0/AD0 | Port 0 bit 0, multiplexed address/data bit 0 |
| 40 | VCC | Positive supply |
