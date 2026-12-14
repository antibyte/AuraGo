# Adafruit CP2105 Friend (Dual UART)

Dual UART adapter with USB-C at the top and the components facing you.

The diagram numbers the left edge from top to bottom (port 1), then the right edge (port 2), then the bottom row from left to right. The four bottom data pads repeat the side signals. T1 and R2 stand for TX1 and RX2.

## Evidence

- [Adafruit CP2105 Friend guide, pp. 6–7, component photo, enhanced and standard port descriptions](https://cdn-learn.adafruit.com/downloads/pdf/adafruit-cp2105-friend-usb-to-dual-uart-serial-converters.pdf)

## Pin assignment

Component side with USB at the top. Diagram indices 1–8 follow the left edge, 9–16 the right edge, then 17–22 across the bottom.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | 3V | 3.3 V regulator output |
| 2 | DSR1 | Data set ready input, active low on port 1 |
| 3 | CTS1 | Clear to send input, active low on port 1 |
| 4 | RTS1 | Request to send output, active low on port 1 |
| 5 | RX1 | UART receive input, from the target TX on port 1 |
| 6 | TX1 | UART transmit output, to the target RX on port 1 |
| 7 | DTR1 | Data terminal ready output, active low on port 1 |
| 8 | RI1 | Ring indicator input, active low on port 1 |
| 9 | 5V | USB 5 V output |
| 10 | GND | Ground |
| 11 | RI2 | Ring indicator input, active low on port 2 |
| 12 | DTR2 | Data terminal ready output, active low on port 2 |
| 13 | TX2 | UART transmit output, to the target RX on port 2 |
| 14 | RX2 | UART receive input, from the target TX on port 2 |
| 15 | RTS2 | Request to send output, active low on port 2 |
| 16 | CTS2 | Clear to send input, active low on port 2 |
| 17 | GND | Ground |
| 18 | RX1 | UART receive input, from the target TX on port 1 |
| 19 | TX1 | UART transmit output, to the target RX on port 1 |
| 20 | RX2 | UART receive input, from the target TX on port 2 |
| 21 | TX2 | UART transmit output, to the target RX on port 2 |
| 22 | 5V | USB 5 V output |
