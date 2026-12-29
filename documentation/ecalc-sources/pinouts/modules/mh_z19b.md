# Winsen MH-Z19B

Infrared CO₂ module, solder side facing up. The green PCB shows five contacts on the left and four on the right, with Vin at the lower right.

Component side, oriented as described. This is the nine-pad version. Leave Vo, SR and AOT open according to the pictured revision. HD can initiate calibration. The seven-way cable socket has its own numbering.

## Evidence

Winsen MH-Z19B User Manual, Pins connection type, p. 2 · eMariete, solder side and pin diagrams

- <https://alcyonelectronique.fr/wp-content/uploads/2023/02/MH-Z19B.pdf>
- <https://emariete.com/en/sensor-co2-mh-z19b/>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | Vo | Reserved | nc |
| 2 | Rx | UART receive data | data |
| 3 | Tx | UART transmit data | data |
| 4 | SR | Reserved | nc |
| 5 | HD | Low-active zero calibration input | signal |
| 6 | Vin | Supply input | power |
| 7 | GND | Ground | ground |
| 8 | AOT | Reserved | nc |
| 9 | PWM | Pulse width output for CO₂ concentration | signal |

## Key data

- type — NDIR · 5 + 4
- interface — UART / PWM
