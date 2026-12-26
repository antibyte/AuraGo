# adafruit_max31865 — Adafruit MAX31865 RTD

Resistance thermometer interface with four terminal positions. Top view. Read the lower row first, then the upper row if fitted, each from left to right.

Component side. Rows follow the header positions in the top view. F supplies excitation and RTD senses voltage. Match the jumpers and reference resistor to the sensor and lead count.

Board width 25.4 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against X1, X2, JP1.

## References

- [Adafruit MAX31865 RTD, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-MAX31865-PCB/blob/master/Adafruit%20MAX31865.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | GND | Ground | Masse | ground |
| 3 | 3Vo | Regulated 3.3 V output | Geregelter 3,3-V-Ausgang | power |
| 4 | SCLK | Serial clock input | Serieller Takteingang | signal |
| 5 | SDO | Serial data output | Serieller Datenausgang | data |
| 6 | SDI | Serial data input | Serieller Dateneingang | data |
| 7 | CS# | Chip select, active low | Chipauswahl, aktiv bei Low | signal |
| 8 | DRDY# | Conversion ready, active low | Messwert bereit, aktiv bei Low | signal |
| 9 | F- | Negative excitation lead | Negative Stromleitung | signal |
| 10 | RTD- | Negative sense lead | Negative Messleitung | signal |
| 11 | RTD+ | Positive sense lead | Positive Messleitung | signal |
| 12 | F+ | Positive excitation lead | Positive Stromleitung | signal |

## Key data

- type — RTD converter
- interface — SPI
