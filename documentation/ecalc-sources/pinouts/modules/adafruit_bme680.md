# adafruit_bme680 — Adafruit BME680 STEMMA QT

Measures pressure, humidity, temperature and gas resistance. Top view with the pin header at the bottom, numbered from the left.

Component side. Rows follow the header positions in the top view. In I²C mode SDI carries SDA and SDO selects the address. Use CS# for SPI selection.

Board width 25.4 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against JP1. The two STEMMA QT connectors duplicate the bus and are omitted from this header map.

## References

- [Adafruit BME680 STEMMA QT, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-BME680-PCB/blob/master/Adafruit%20BME680.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | 3Vo | Regulated 3.3 V output | Geregelter 3,3-V-Ausgang | power |
| 3 | GND | Ground | Masse | ground |
| 4 | SCK/SCL | SPI clock or I²C clock | SPI-Takt oder I²C-Takt | signal |
| 5 | SDO/ADR | SPI data out or I²C address selection | SPI-Datenausgang oder I²C-Adresswahl | data |
| 6 | SDI/SDA | SPI data in or I²C data | SPI-Dateneingang oder I²C-Daten | data |
| 7 | CS# | Chip select, active low | Chipauswahl, aktiv bei Low | signal |

## Key data

- type — Environmental sensor
- interface — I²C / SPI
