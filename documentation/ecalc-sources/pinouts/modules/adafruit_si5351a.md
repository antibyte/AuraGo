# adafruit_si5351a — Adafruit Si5351A

Three programmable clock outputs on the seven-pin header. Top view with the pin header at the bottom, numbered from the left.

Component side. Rows follow the header positions in the top view. The SMA footprints above repeat CLK0, CLK1 and CLK2 in that order. VIN is at the far right.

Board width 30.48 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against JP1. Header JP1 is rotated 180 degrees. X1, X2 and X3 share CLK0, CLK1 and CLK2 with JP1.

## References

- [Adafruit Si5351A, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-Si5351A-Clock-Generator-Breakout-PCB/blob/master/Adafruit%20Si5351A.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | CLK0 | Programmable clock output 0 | Programmierbarer Taktausgang 0 | signal |
| 2 | CLK1 | Programmable clock output 1 | Programmierbarer Taktausgang 1 | signal |
| 3 | CLK2 | Programmable clock output 2 | Programmierbarer Taktausgang 2 | signal |
| 4 | SCL | I²C serial clock | I²C-Takt | signal |
| 5 | SDA | I²C serial data | I²C-Daten | data |
| 6 | GND | Ground | Masse | ground |
| 7 | VIN | Supply input | Versorgungseingang | power |

## Key data

- type — Clock generator
- interface — I²C
