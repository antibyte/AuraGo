# adafruit_ina260 — Adafruit INA260

Power monitor with integrated shunt and two screw terminals. Top view. Read the lower row first, then the upper row if fitted, each from left to right.

Component side. Rows follow the header positions in the top view. IN+ and IN− are repeated on the header. VBUS is a measurement input. Use the terminals for load current.

Board width 22.86 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against X1, JP2.

## References

- [Adafruit INA260, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-INA260-PCB/blob/master/Adafruit%20INA260.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | GND | Ground | Masse | ground |
| 3 | SCL | I²C serial clock | I²C-Takt | signal |
| 4 | SDA | I²C serial data | I²C-Daten | data |
| 5 | ALERT | Threshold alert output | Alarmausgang für Grenzwerte | signal |
| 6 | VBUS | Bus voltage measurement input | Messeingang für die Busspannung | signal |
| 7 | IN+ | Positive current path terminal | Positiver Anschluss des Strompfads | power |
| 8 | IN- | Negative current path terminal | Negativer Anschluss des Strompfads | power |
| 9 | IN+ | Positive current path terminal | Positiver Anschluss des Strompfads | power |
| 10 | IN- | Negative current path terminal | Negativer Anschluss des Strompfads | power |

## Key data

- type — Current and power monitor
- interface — I²C
