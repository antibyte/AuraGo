# TRSF3221E (TSSOP-16)

Single-channel RS-232 transceiver for up to 1 Mbit/s. TSSOP-16, top view.

Pin 1 enables the receiver output. The logic side uses DIN and ROUT. Pins 8 and 13 are the cable side.

## Evidence

- [Texas Instruments TRSF3221E SLLS822C, p. 3, PW pin configuration and Table 4-1](https://www.ti.com/lit/ds/symlink/trsf3221e.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | /EN | Receiver output enable, active low |
| 2 | C1+ | First charge pump capacitor, positive end |
| 3 | V+ | Positive charge pump rail |
| 4 | C1- | First charge pump capacitor, negative end |
| 5 | C2+ | Second charge pump capacitor, positive end |
| 6 | C2- | Second charge pump capacitor, negative end |
| 7 | V- | Negative charge pump rail |
| 8 | RIN | RS-232 input of receiver 1 |
| 9 | ROUT | Logic output of receiver 1 |
| 10 | /INVALID | Low when no valid RS-232 input is detected |
| 11 | DIN | Logic input of driver 1 |
| 12 | FORCEON | Override automatic power-down |
| 13 | DOUT | RS-232 output of driver 1 |
| 14 | GND | Ground |
| 15 | VCC | Positive supply |
| 16 | /FORCEOFF | Forced shutdown, active low |
