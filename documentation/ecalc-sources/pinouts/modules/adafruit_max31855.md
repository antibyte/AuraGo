# adafruit_max31855 — Adafruit MAX31855 v2

Thermocouple interface with a read-only serial port. Top view. Read the lower row first, then the upper row if fitted, each from left to right.

Component side. Rows follow the header positions in the top view. Check the thermocouple polarity and the supported probe type. DO goes to the controller data input.

Board width 20.325 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against J1, JP1. J1.2 goes through FB1 to IC1.2 (T−). JP1.5 and JP1.6 reach CS and SCK via D2 and D1.

## References

- [Adafruit MAX31855 v2, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-MAX31855-breakout-board/blob/master/Adafruit_MAX31855%20v2.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | 3Vo | Regulated 3.3 V output | Geregelter 3,3-V-Ausgang | power |
| 3 | GND | Ground | Masse | ground |
| 4 | DO | Serial data output | Serieller Datenausgang | data |
| 5 | CS# | Chip select, active low | Chipauswahl, aktiv bei Low | signal |
| 6 | CLK | Serial clock input | Serieller Takteingang | signal |
| 7 | T- | Negative thermocouple lead | Minusleitung des Thermoelements | signal |
| 8 | T+ | Positive thermocouple lead | Plusleitung des Thermoelements | signal |

## Key data

- type — Thermocouple amplifier
- interface — SPI
