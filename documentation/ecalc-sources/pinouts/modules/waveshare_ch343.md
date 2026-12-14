# Waveshare CH343 USB UART Board (Type A)

WCH serial adapter, six-pin UART header with USB on the right.

Read the main header from VCC to CTS#. The jumper selects 5 V or 3.3 V for VCC. Numbers indicate positions in this view.

## Evidence

- [Waveshare CH343 USB UART Board, Pinouts table and Type A drawing](https://www.waveshare.com/wiki/CH343_USB_UART_Board)
- [Waveshare annotated header photograph, connector on right](https://www.waveshare.com/w/upload/6/6d/CH343-USB-UART-Board-details-5.jpg)

## Pin assignment

Header only, arranged in pin number order from top to bottom. The connector symbol on the opposite edge identifies the adapter side. Use the first listed signal as the orientation reference.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | VCC | Jumper-selected auxiliary supply |
| 2 | GND | Ground |
| 3 | TXD | UART transmit output, to the target RX |
| 4 | RXD | UART receive input, from the target TX |
| 5 | RTS# | Request to send output, active low |
| 6 | CTS# | Clear to send input, active low |
