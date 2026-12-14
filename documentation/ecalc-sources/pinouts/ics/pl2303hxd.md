# PL2303HXD (SSOP-28)

PL-2303HX revision D USB serial bridge. SSOP-28, top view.

Only the HXD revision is shown. VDD_325 supplies the UART pins. The reserved pin 28 must remain open. A hash marks active-low signals.

## Evidence

- [Prolific PL-2303HX Rev D v1.4.4, pp. 11 and 13, Fig. 4-1 and SSOP28 pin descriptions](https://robu-prod-media.s3.ap-south-1.amazonaws.com/uploads/2025/03/PL-2303HX.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | TXD | UART transmit output, to the target RX |
| 2 | DTR# | Data terminal ready output, active low |
| 3 | RTS# | Request to send output, active low |
| 4 | VDD_325 | I/O supply for the serial interface |
| 5 | RXD | UART receive input, from the target TX |
| 6 | RI# | Ring indicator input, active low |
| 7 | GND | Ground |
| 8 | NC | No connection |
| 9 | DSR# | Data set ready input, active low |
| 10 | DCD# | Carrier detect input, active low |
| 11 | CTS# | Clear to send input, active low |
| 12 | SHTD_N | External RS-232 transceiver shutdown control |
| 13 | GP3 | Configurable I/O 3 |
| 14 | GP2 | Configurable I/O 2 |
| 15 | DP | USB differential data line D+ |
| 16 | DM | USB differential data line D− |
| 17 | VO_33 | 3.3 V regulator output |
| 18 | GND | Ground |
| 19 | RESET# | Active-low reset input |
| 20 | VDD_5 | Supply input for the internal regulator |
| 21 | NC | No connection |
| 22 | GP0 | Configurable I/O 0 |
| 23 | GP1 | Configurable I/O 1 |
| 24 | NC | No connection |
| 25 | GND | Ground |
| 26 | TEST | Test mode control |
| 27 | NC | No connection |
| 28 | RESERVED | Reserved, leave floating |
