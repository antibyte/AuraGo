# Adafruit FTDI Friend (FT232RL)

FTDI Friend serial header, component side up with USB on the right.

The default header supplies 5 V while data uses 3.3 V logic. Read from the BLACK end toward GREEN. The sixth signal is RTS in the factory configuration.

## Evidence

- [Adafruit FTDI Friend guide, overview photograph on p. 3 and default wiring](https://cdn-learn.adafruit.com/downloads/pdf/ftdi-friend.pdf)

## Pin assignment

Header only, arranged in pin number order from top to bottom. The connector symbol on the opposite edge identifies the adapter side. Use the first listed signal as the orientation reference.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | GND | Ground |
| 2 | CTS | Clear to send input, active low |
| 3 | VCC | 5 V output in the default configuration |
| 4 | TX | UART transmit output, to the target RX |
| 5 | RX | UART receive input, from the target TX |
| 6 | RTS | Request to send output, active low |
