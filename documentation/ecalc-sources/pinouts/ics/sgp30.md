# Sensirion SGP30

Heated metal-oxide gas sensor for total volatile organic compounds and calculated CO₂ equivalent.

Top view, pin 1 upper left, counterclockwise. The bare sensor uses a 1.8 V supply. Connect R to ground. The central pad is internally connected to VSS.

## Evidence

Sensirion SGP30 datasheet, Table 4 and application circuit

- <https://sensirion.com/file/datasheet_sgp30>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VDD | Positive supply | power |
| 2 | VSS | Ground | ground |
| 3 | SDA | I²C serial data | data |
| 4 | R | No signal function, connect to ground | ground |
| 5 | VDDH | Heater supply | power |
| 6 | SCL | I²C serial clock | signal |

## Key data

- type — DFN-6
- interface — I²C · 0x58
