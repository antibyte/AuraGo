# FT230XS (SSOP-16)

FTDI X-series UART bridge with RTS and CTS. SSOP-16, top view.

VCCIO sets the serial logic level. CBUS0 to CBUS3 have programmable functions. The QFN variant uses different numbers.

## Evidence

- [FTDI FT230X FT_000566 v1.6, pp. 8–9, Fig. 3.2 and Tables 3.4–3.6, SSOP](https://www.es.co.th/Schemetic/PDF/DS_FT230X.PDF)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | TXD | UART transmit output, to the target RX |
| 2 | RTS# | Request to send output, active low |
| 3 | VCCIO | I/O supply for the serial interface |
| 4 | RXD | UART receive input, from the target TX |
| 5 | GND | Ground |
| 6 | CTS# | Clear to send input, active low |
| 7 | CBUS2 | Configurable I/O 2 |
| 8 | USBDP | USB differential data line D+ |
| 9 | USBDM | USB differential data line D− |
| 10 | 3V3OUT | 3.3 V regulator output or input in 3.3 V mode |
| 11 | RESET# | Active-low reset input |
| 12 | VCC | Positive supply |
| 13 | GND | Ground |
| 14 | CBUS1 | Configurable I/O 1 |
| 15 | CBUS0 | Configurable I/O 0 |
| 16 | CBUS3 | Configurable I/O 3 |
