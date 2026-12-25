# adafruit_mcp4728 — Adafruit MCP4728 STEMMA QT

Four independently adjustable voltage outputs. Top view. Read the lower row first, then the upper row if fitted, each from left to right.

Component side. Rows follow the header positions in the top view. LDAC# can update the outputs together. RDY reports device status.

Board width 25.4 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against JP1, JP2. The two STEMMA QT connectors duplicate the bus and are omitted from this header map.

## References

- [Adafruit MCP4728 STEMMA QT, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-MCP4728-PCB/blob/master/Adafruit%20MCP4728.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | GND | Ground | Masse | ground |
| 3 | SCL | I²C serial clock | I²C-Takt | signal |
| 4 | SDA | I²C serial data | I²C-Daten | data |
| 5 | LDAC# | Transfer data to the DAC output register | Daten ins DAC-Ausgangsregister übernehmen | signal |
| 6 | RDY | Ready or busy status | Bereitschafts- oder Belegtsignal | signal |
| 7 | GND | Ground | Masse | ground |
| 8 | VOUTA | Analogue output A | Analogausgang A | signal |
| 9 | VOUTB | Analogue output B | Analogausgang B | signal |
| 10 | VOUTC | Analogue output C | Analogausgang C | signal |
| 11 | VOUTD | Analogue output D | Analogausgang D | signal |
| 12 | VIN | Supply input | Versorgungseingang | power |

## Key data

- type — Quad 12-bit DAC
- interface — I²C
