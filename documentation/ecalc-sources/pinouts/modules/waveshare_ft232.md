# Waveshare FT232 USB UART Board (Type A, PORT3)

FT232RL USB adapter, six-pin PORT3 in schematic order from VCCIO.

J1 selects VCCIO for the FT232RL and pin 1 of PORT3. The separate PORT1 and PORT2 headers are outside this diagram.

## Evidence

- [Waveshare FT232 USB UART Board Type A schematic, PORT3 pins 1–6, J1 and FT232RL](https://files.waveshare.com/upload/c/c2/FT232-USB-UART-Board-type-A-Schematic.pdf)

## Pin assignment

Header only, arranged in pin number order from top to bottom. The connector symbol on the opposite edge identifies the adapter side. Use the first listed signal as the orientation reference.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | VCCIO | Jumper-selected supply output |
| 2 | GND | Ground |
| 3 | TXD | UART transmit output, to the target RX |
| 4 | RXD | UART receive input, from the target TX |
| 5 | RTS# | Request to send output, active low |
| 6 | CTS# | Clear to send input, active low |
