# IEEE-488 · GPIB / HP-IB

Parallel instrument bus. Eight DIO lines share a three-wire handshake and five bus management signals.

Drawing reference — Plug, mating face. The opposite face mirrors these positions. The shield is pin 12. Pair the six returns on 18–23 with 6–11 in order and use 24 as signal ground.

## Evidence

Keithley KPCI-488LPA Quick Start Guide, table 3-1 · Tektronix IEEE-488 documentation

- <https://download.tek.com/manual/KPCI-488LPA-903-01%28A-Dec2008%29%28QSG%29.pdf>
- <https://download.tek.com/manual/3940_900_01A.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | DIO1 | Instrument bus data bit 1 | data |
| 2 | DIO2 | Instrument bus data bit 2 | data |
| 3 | DIO3 | Instrument bus data bit 3 | data |
| 4 | DIO4 | Instrument bus data bit 4 | data |
| 5 | EOI | End of message or identify | signal |
| 6 | DAV | Data valid | signal |
| 7 | NRFD | Listener not ready | signal |
| 8 | NDAC | Listener has not accepted data | signal |
| 9 | IFC | Clear instrument interface | signal |
| 10 | SRQ | Request service from controller | signal |
| 11 | ATN | Controller command phase | signal |
| 12 | SHIELD | Chassis or cable shield | ground |
| 13 | DIO5 | Instrument bus data bit 5 | data |
| 14 | DIO6 | Instrument bus data bit 6 | data |
| 15 | DIO7 | Instrument bus data bit 7 | data |
| 16 | DIO8 | Instrument bus data bit 8 | data |
| 17 | REN | Enable remote mode | signal |
| 18 | DAV_RTN | Ground | ground |
| 19 | NRFD_RTN | Ground | ground |
| 20 | NDAC_RTN | Ground | ground |
| 21 | IFC_RTN | Ground | ground |
| 22 | SRQ_RTN | Ground | ground |
| 23 | ATN_RTN | Ground | ground |
| 24 | SGND | Signal ground | ground |

## Key data

- type — Micro Ribbon · 2 × 12
- interface — IEEE-488
