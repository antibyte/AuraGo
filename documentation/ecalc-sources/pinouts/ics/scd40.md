# Sensirion SCD40

Photoacoustic CO₂ sensor. The cut corner of the white membrane marks pad 1. The four central ground lands share the number 21 and are distinguished here by A–D.

Drawing reference — Top view. The opposite face mirrors these positions. VDD and VDDH share the same supply. DNC contacts need isolated solder pads. Keep the membrane intact.

## Evidence

Sensirion SCD4x, Table 6 Pin assignment (top view) and §4.2 land pattern

- <https://sensirion.com/en/media/documents/E0F04247/631EF271/CD_DS_SCD40_SCD41_Datasheet_D1.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | DNC | Leave unconnected | nc |
| 2 | DNC | Leave unconnected | nc |
| 3 | DNC | Leave unconnected | nc |
| 4 | DNC | Leave unconnected | nc |
| 5 | DNC | Leave unconnected | nc |
| 6 | GND | Ground | ground |
| 7 | VDD | Positive supply | power |
| 8 | DNC | Leave unconnected | nc |
| 9 | SCL | I²C serial clock | signal |
| 10 | SDA | I²C serial data | data |
| 11 | DNC | Leave unconnected | nc |
| 12 | DNC | Leave unconnected | nc |
| 13 | DNC | Leave unconnected | nc |
| 14 | DNC | Leave unconnected | nc |
| 15 | DNC | Leave unconnected | nc |
| 16 | DNC | Leave unconnected | nc |
| 17 | DNC | Leave unconnected | nc |
| 18 | DNC | Leave unconnected | nc |
| 19 | VDDH | Infrared emitter supply, same voltage as VDD | power |
| 20 | GND | Ground | ground |
| 21A | GND | Ground | ground |
| 21B | GND | Ground | ground |
| 21C | GND | Ground | ground |
| 21D | GND | Ground | ground |

## Key data

- type — SCD4x · 10.1 × 10.1 mm
- interface — I²C · 0x62
