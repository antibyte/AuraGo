# FT231XS (SSOP-20)

FTDI X-series UART bridge with full modem handshake. SSOP-20, top view.

TXD and DTR# face each other at the pin 1 end. VCCIO supplies the serial I/O. Use the SSOP pin numbering here.

## Evidence

- [FTDI FT231X FT_000565 v1.2, pp. 9–10, SSOP20 schematic and pin descriptions](https://cdn.sparkfun.com/datasheets/Components/General%20IC/DS_FT231X.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | DTR# | Data terminal ready output, active low |
| 2 | RTS# | Request to send output, active low |
| 3 | VCCIO | I/O supply for the serial interface |
| 4 | RXD | UART receive input, from the target TX |
| 5 | RI# | Ring indicator input, active low |
| 6 | GND | Ground |
| 7 | DSR# | Data set ready input, active low |
| 8 | DCD# | Carrier detect input, active low |
| 9 | CTS# | Clear to send input, active low |
| 10 | CBUS2 | Configurable I/O 2 |
| 11 | USBDP | USB differential data line D+ |
| 12 | USBDM | USB differential data line D− |
| 13 | 3V3OUT | 3.3 V regulator output or input in 3.3 V mode |
| 14 | RESET# | Active-low reset input |
| 15 | VCC | Positive supply |
| 16 | GND | Ground |
| 17 | CBUS1 | Configurable I/O 1 |
| 18 | CBUS0 | Configurable I/O 0 |
| 19 | CBUS3 | Configurable I/O 3 |
| 20 | TXD | UART transmit output, to the target RX |
