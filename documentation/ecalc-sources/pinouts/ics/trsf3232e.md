# TRSF3232E (TSSOP-16)

Two-channel RS-232 transceiver rated for up to 1 Mbit/s. TSSOP-16, top view.

DIN and ROUT are logic pins. DOUT and RIN face the RS-232 cable. V+ and V− belong to the charge pump.

## Evidence

- [Texas Instruments TRSF3232E SLLS825C, p. 3, Fig. 4-1, PW package](https://www.ti.com/lit/ds/symlink/trsf3232e.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | C1+ | First charge pump capacitor, positive end |
| 2 | V+ | Positive charge pump rail |
| 3 | C1- | First charge pump capacitor, negative end |
| 4 | C2+ | Second charge pump capacitor, positive end |
| 5 | C2- | Second charge pump capacitor, negative end |
| 6 | V- | Negative charge pump rail |
| 7 | DOUT2 | RS-232 output of driver 2 |
| 8 | RIN2 | RS-232 input of receiver 2 |
| 9 | ROUT2 | Logic output of receiver 2 |
| 10 | DIN2 | Logic input of driver 2 |
| 11 | DIN1 | Logic input of driver 1 |
| 12 | ROUT1 | Logic output of receiver 1 |
| 13 | RIN1 | RS-232 input of receiver 1 |
| 14 | DOUT1 | RS-232 output of driver 1 |
| 15 | GND | Ground |
| 16 | VCC | Positive supply |
