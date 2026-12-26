# rpi_debug_uart — Raspberry Pi Debug UART (JST SH)

Raspberry Pi three-pin debug connector, signals named at the target.

Board connector, pin 1 on the left Pin 1 receives from the host. Pin 3 transmits to it. The debug probe labels these lines from the opposite end.

## References

- [Raspberry Pi RP-003139-SP rev. 4, Pinout at target](https://pip-assets.raspberrypi.com/categories/885-raspberry-pi-debug-probe/documents/RP-008189-DS-1-debug-connector-specification.pdf)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | RX | Data into the target | Empfangsdaten des Zielgeräts | data |
| 2 | GND | Ground | Masse | ground |
| 3 | TX | Data from the target | Sendedaten des Zielgeräts | data |

## Key data

- type — Target connector
- interface — UART
