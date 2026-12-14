# SparkFun RS232 Shifter (JP2)

Four-pin JP2 logic header on the SparkFun RS232 Shifter.

Read from VCC toward RX. The adapter sends data out of TX to the controller and receives on RX. The DE-9 is on the RS-232 side.

## Evidence

- [SparkFun RS232 Shifter schematic v15, JP2, U2 and JP1 RS-IN and RS-OUT nets](https://cdn.sparkfun.com/datasheets/Prototyping/Sparkfun_RS232.pdf)

## Pin assignment

JP2 numbered as in the circuit diagram, with VCC first. Connector symbol represents the DE-9 side.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | VCC | Positive supply |
| 2 | GND | Ground |
| 3 | TX | UART transmit output, to the target RX |
| 4 | RX | UART receive input, from the target TX |
