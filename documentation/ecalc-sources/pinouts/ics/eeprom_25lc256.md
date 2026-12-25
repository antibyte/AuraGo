# eeprom_25lc256 — 25LC256 (PDIP-8)

Serial nonvolatile memory organised as 32 K × 8 bits. PDIP-8, top view.

Top view, pin 1 at the upper left. WP# controls protection of the status register. HOLD# pauses a transfer.

## References

- [Microchip 25LC256, Package Types](https://ww1.microchip.com/downloads/en/DeviceDoc/20005715A.pdf)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | CS# | Chip select, active low | Chipauswahl, aktiv bei Low | signal |
| 2 | SO | Serial data output | Serieller Datenausgang | data |
| 3 | WP# | Write protection, active low | Schreibschutz, aktiv bei Low | signal |
| 4 | VSS | Ground | Masse | ground |
| 5 | SI | Serial data input | Serieller Dateneingang | data |
| 6 | SCK | Serial clock input | Serieller Takteingang | signal |
| 7 | HOLD# | Pause serial transfer, active low | Serielle Übertragung anhalten, aktiv bei Low | signal |
| 8 | VCC | Supply voltage | Versorgungsspannung | power |

## Key data

- type — 256 Kbit EEPROM
- interface — SPI
