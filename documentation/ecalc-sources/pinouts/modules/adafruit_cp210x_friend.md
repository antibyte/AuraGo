# Adafruit CP2102N / CP2104 Friend (UART)

Adafruit CP2102N and CP2104 Friend, six-pin end header with USB on the right.

The 5 V power output is distinct from the 3.3 V logic. This view counts from GND to RTS. DTR is on the separate side header.

## Evidence

- [Adafruit CP2104 and CP2102N Friend guide, pp. 6–8, Pinouts photographs and FTDI Data Pins](https://cdn-learn.adafruit.com/downloads/pdf/adafruit-cp2102n-cp2104-friend-usb-to-serial-converter.pdf)

## Pin assignment

Header only, arranged in pin number order from top to bottom. The connector symbol on the opposite edge identifies the adapter side. Use the first listed signal as the orientation reference.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | GND | Ground |
| 2 | CTS | Clear to send input, active low |
| 3 | 5V | USB 5 V output |
| 4 | TXD | UART transmit output, to the target RX |
| 5 | RXD | UART receive input, from the target TX |
| 6 | RTS | Request to send output, active low |
