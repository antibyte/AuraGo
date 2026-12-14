# Waveshare CP2102 USB UART Board (Type A, H3)

Waveshare USB adapter, six-pin H3 header in schematic order from VCCIO.

Pin 1 is the jumper-selected supply output. It does not set the CP2102 logic voltage. TXD connects to RX on the target. Side headers P1 and P2 are separate.

## Evidence

- [Waveshare CP2102 Board schematic, H3 pins 1–6, H2 supply jumper and U2](https://files.waveshare.com/upload/7/7f/CP2102-Board-Schematic.pdf)
- [Silicon Labs CP2102, Table 5, UART directions](https://robu-prod-media.s3.ap-south-1.amazonaws.com/uploads/2025/03/CP2102.pdf)

## Pin assignment

Header only, arranged in pin number order from top to bottom. The connector symbol on the opposite edge identifies the adapter side. Use the first listed signal as the orientation reference.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | VCCIO | Jumper-selected supply output |
| 2 | GND | Ground |
| 3 | TXD | UART transmit output, to the target RX |
| 4 | RXD | UART receive input, from the target TX |
| 5 | RTS | Request to send output, active low |
| 6 | CTS | Clear to send input, active low |
