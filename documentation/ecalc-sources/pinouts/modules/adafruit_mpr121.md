# adafruit_mpr121 — Adafruit MPR121 STEMMA QT

Touch controller with twelve electrode connections. Top view. Read the lower row first, then the upper row if fitted, each from left to right.

Component side. Rows follow the header positions in the top view. The electrode row starts with E11 and ends with E0 and GND.

Board width 33.02 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against JP1, JP2. The two STEMMA QT connectors duplicate the bus and are omitted from this header map.

## References

- [Adafruit MPR121 STEMMA QT, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-MPR121-PCB/blob/master/Adafruit%20MPR121Q%20QT.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | 3Vo | Regulated 3.3 V output | Geregelter 3,3-V-Ausgang | power |
| 3 | GND | Ground | Masse | ground |
| 4 | SCL | I²C serial clock | I²C-Takt | signal |
| 5 | SDA | I²C serial data | I²C-Daten | data |
| 6 | IRQ# | Touch interrupt, active low | Berührungsinterrupt, aktiv bei Low | signal |
| 7 | ADDR | I²C address selection | Auswahl der I²C-Adresse | signal |
| 8 | E11 | Capacitive electrode 11 | Kapazitive Elektrode 11 | signal |
| 9 | E10 | Capacitive electrode 10 | Kapazitive Elektrode 10 | signal |
| 10 | E9 | Capacitive electrode 9 | Kapazitive Elektrode 9 | signal |
| 11 | E8 | Capacitive electrode 8 | Kapazitive Elektrode 8 | signal |
| 12 | E7 | Capacitive electrode 7 | Kapazitive Elektrode 7 | signal |
| 13 | E6 | Capacitive electrode 6 | Kapazitive Elektrode 6 | signal |
| 14 | E5 | Capacitive electrode 5 | Kapazitive Elektrode 5 | signal |
| 15 | E4 | Capacitive electrode 4 | Kapazitive Elektrode 4 | signal |
| 16 | E3 | Capacitive electrode 3 | Kapazitive Elektrode 3 | signal |
| 17 | E2 | Capacitive electrode 2 | Kapazitive Elektrode 2 | signal |
| 18 | E1 | Capacitive electrode 1 | Kapazitive Elektrode 1 | signal |
| 19 | E0 | Capacitive electrode 0 | Kapazitive Elektrode 0 | signal |
| 20 | GND | Ground | Masse | ground |

## Key data

- type — 12-channel touch sensor
- interface — I²C
