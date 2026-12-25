# rpi_debug_swd — Raspberry Pi Debug SWD (JST SH)

Raspberry Pi three-pin debug connector, signals named at the target.

Board connector, pin 1 on the left Check pin 1 on the target. The middle contact is ground. A UART connection uses different signals.

## References

- [Raspberry Pi RP-003139-SP rev. 4, Pinout at target](https://pip-assets.raspberrypi.com/categories/885-raspberry-pi-debug-probe/documents/RP-008189-DS-1-debug-connector-specification.pdf)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | SWCLK | Serial Wire Debug clock | Takt für Serial Wire Debug | signal |
| 2 | GND | Ground | Masse | ground |
| 3 | SWDIO | Bidirectional debug data | Bidirektionale Debugdaten | data |

## Key data

- type — Target connector
- interface — SWD
