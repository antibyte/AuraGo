# Waveshare RS232 Board (H3)

Logic header H3 of the Waveshare RS232 Board, counted from VCC.

Pin 3 drives MCU RX and pin 4 accepts MCU TX. Pins 5 and 6 provide handshake. Only the logic header is shown. The DE-9 side carries RS-232 levels.

## Evidence

- [Waveshare RS232 Board schematic, 232_H3 and U7_232 driver and receiver nets](https://files.waveshare.com/upload/d/d3/RS232-Board-Schematic.pdf)
- [SP3232E data sheet, driver and receiver directions](https://files.waveshare.com/upload/6/64/SP3232EEN.pdf)

## Pin assignment

Header only, arranged in pin number order from top to bottom. The connector symbol on the opposite edge identifies the adapter side. Use the first listed signal as the orientation reference.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | VCC | Positive supply |
| 2 | GND | Ground |
| 3 | R1O | Logic output to the MCU receive pin |
| 4 | T1I | Logic input from the MCU transmit pin |
| 5 | MCU-CTS | Receiver output to MCU CTS |
| 6 | MCU-RTS | Driver input from MCU RTS |
