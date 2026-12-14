# SparkFun Serial Basic (CH340, J2)

CH340 USB serial adapter, header J2 numbered from ground.

J2 pin 6 carries DTR for automatic reset. The default solder jumper selects 3.3 V for power and logic. The 5 V position changes both.

## Evidence

- [SparkFun Serial Basic CH340 v1.0 schematic, J2 and voltage select JP1](https://cdn.sparkfun.com/datasheets/Dev/Arduino/Other/SparkFun-Serial-Basic-CH340-v10.pdf)

## Pin assignment

Header only, arranged in pin number order from top to bottom. The connector symbol on the opposite edge identifies the adapter side. Use the first listed signal as the orientation reference.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | GND | Ground |
| 2 | CTS | Clear to send input, active low |
| 3 | VCC | Jumper-selected auxiliary supply |
| 4 | TXO | UART transmit output, to the target RX |
| 5 | RXI | UART receive input, from the target TX |
| 6 | DTR | Data terminal ready output, active low |
