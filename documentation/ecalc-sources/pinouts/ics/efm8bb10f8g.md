# EFM8BB10F8G (SOIC-16)

Silicon Labs EFM8 Busy Bee 1 with a configurable I/O crossbar. SOIC-16, top view.

The C2 debug clock shares the reset pin. C2D uses P2.0. Peripheral routing depends on the crossbar configuration.

## Evidence

- [Silicon Labs EFM8BB1 data sheet, pp. 42–43, Fig. 6.3 and Table 6.3, SOIC16](https://atta.szlcsc.com/upload/public/pdf/source/20190729/C406735_50095415ED2BAEF19CCDB3BF22D73253.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | P0.2 | Port 0 bit 2 |
| 2 | P0.1 | Port 0 bit 1 |
| 3 | P0.0 | Port 0 bit 0 |
| 4 | GND | Ground |
| 5 | VDD | Positive supply |
| 6 | /RST/C2CK | Active-low reset and C2 debug clock |
| 7 | P2.0/C2D | Port 2 bit 0, Programming data |
| 8 | P1.3 | Port 1 bit 3 |
| 9 | P1.2 | Port 1 bit 2 |
| 10 | P1.1 | Port 1 bit 1 |
| 11 | P1.0 | Port 1 bit 0 |
| 12 | P0.7 | Port 0 bit 7 |
| 13 | P0.6 | Port 0 bit 6 |
| 14 | P0.5 | Port 0 bit 5 |
| 15 | P0.4 | Port 0 bit 4 |
| 16 | P0.3 | Port 0 bit 3 |
