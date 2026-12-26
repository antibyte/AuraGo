# adafruit_sht31 — Adafruit SHT31-D STEMMA QT

Digital humidity sensor with a separate alert pin. Top view with the pin header at the bottom, numbered from the left.

Component side. Rows follow the header positions in the top view. ADDR selects the bus address. RST# resets the sensor when pulled low.

Board width 25.4 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against JP1. The two STEMMA QT connectors duplicate the bus and are omitted from this header map.

## References

- [Adafruit SHT31-D STEMMA QT, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-SHT31-Sensor-Breakout-PCB/blob/master/Adafruit%20SHT31-D%20STEMMA%20QT%20Breakout.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | GND | Ground | Masse | ground |
| 3 | SCL | I²C serial clock | I²C-Takt | signal |
| 4 | SDA | I²C serial data | I²C-Daten | data |
| 5 | ADDR | I²C address selection | Auswahl der I²C-Adresse | signal |
| 6 | RST# | Reset input, active low | Reset-Eingang, aktiv bei Low | signal |
| 7 | ALERT | Threshold alert output | Alarmausgang für Grenzwerte | signal |

## Key data

- type — Humidity and temperature
- interface — I²C
