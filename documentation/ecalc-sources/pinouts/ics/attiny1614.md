# ATtiny1614 (SOIC-14)

tinyAVR 1-series MCU with single-wire programming. SOIC-14, top view.

PA0 shares UPDI with the configurable reset function. The standard UART route receives on PB3 and transmits on PB2.

## Evidence

- [Microchip ATtiny1614/1616/1617 DS40001893B, pp. 14–15 and 18, SOIC-14 and multiplexing table](https://ww1.microchip.com/downloads/aemDocuments/documents/MCU08/ProductDocuments/DataSheets/40001893B.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | VDD | Positive supply |
| 2 | PA4 | Port A bit 4 |
| 3 | PA5 | Port A bit 5 |
| 4 | PA6 | Port A bit 6 |
| 5 | PA7 | Port A bit 7 |
| 6 | PB3/RXD | Port B bit 3, UART receive |
| 7 | PB2/TXD | Port B bit 2, UART transmit |
| 8 | PB1/SDA | Port B bit 1, I²C data |
| 9 | PB0/SCL | Port B bit 0, I²C clock |
| 10 | PA0/UPDI | Port A bit 0, Programming and debugging |
| 11 | PA1 | Port A bit 1 |
| 12 | PA2 | Port A bit 2 |
| 13 | PA3/EXTCLK | Port A bit 3, External clock input |
| 14 | GND | Ground |
