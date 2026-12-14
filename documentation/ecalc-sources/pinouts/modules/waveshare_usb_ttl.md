# Waveshare USB TO TTL (FT232, 2×4)

FT232RL module, two-row Header 1 as numbered in the schematic.

The diagram places pins 1 and 2 at the bottom, with RXD on the right. The upper pair is VCCIO and USB 5 V. Use the pin numbers to orient the connector.

## Evidence

- [Waveshare USB TO TTL schematic, FT232 PORT3 Header 1 (4×2) and supply jumpers](https://files.waveshare.com/upload/b/bf/USB-TO-TTL-Schematic.pdf)

## Pin assignment

Header numbering and paired rows follow the manufacturer schematic. The board spacing is schematic.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | RXD | UART receive input, from the target TX |
| 2 | RTS# | Request to send output, active low |
| 3 | TXD | UART transmit output, to the target RX |
| 4 | CTS# | Clear to send input, active low |
| 5 | GND | Ground |
| 6 | GND | Ground |
| 7 | VCCIO | Jumper-selected supply output |
| 8 | 5V | USB 5 V output |
