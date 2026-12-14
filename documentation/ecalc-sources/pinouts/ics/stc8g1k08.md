# STC8G1K08 (SOP-8)

STC 1T MCU with six port pins. SOP-8, top view.

UART programming uses RXD on pin 5 and TXD on pin 6. P5.4 can be configured as reset.

## Evidence

- [STC8G1K08 Series Features, section 2.2.2, p. 12, SOP8](https://stcmicro.com/datasheet/STC8G1K08_Features.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | P5.4/RST | Port 5 bit 4, Active-low reset |
| 2 | VCC | Positive supply |
| 3 | P5.5 | Port 5 bit 5 |
| 4 | GND | Ground |
| 5 | P3.0/RXD | Port 3 bit 0, UART receive |
| 6 | P3.1/TXD | Port 3 bit 1, UART transmit |
| 7 | P3.2/SCL | Port 3 bit 2, I²C clock |
| 8 | P3.3/SDA | Port 3 bit 3, I²C data |
