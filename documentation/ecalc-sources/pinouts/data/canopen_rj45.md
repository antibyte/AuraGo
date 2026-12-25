# canopen_rj45 — CANopen (RJ45)

CiA 303-1 eight-contact CAN bus connector.

Jack, latch recess down Leave pins 4 and 5 open. Pins 6–8 are optional. Keep this port separate from Ethernet.

## References

- [CiA 303-1, Table 7, Pinning for RJ45 connector](https://paulfertser.info/files/canopen/303_1_Cabling%20and%20connector%20pin%20assignment.pdf)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | CAN_H | CAN high bus line | CAN-Busleitung High | data |
| 2 | CAN_L | CAN low bus line | CAN-Busleitung Low | data |
| 3 | CAN_GND | CAN reference potential | CAN-Bezugspotenzial | ground |
| 4 | RES | Reserved, leave open | Reserviert, offen lassen | nc |
| 5 | RES | Reserved, leave open | Reserviert, offen lassen | nc |
| 6 | CAN_SHLD | Optional cable shield | Optionaler Kabelschirm | ground |
| 7 | GND* | Optional ground connection | Optionale Masseverbindung | ground |
| 8 | CAN_V+ | Optional transceiver supply | Optionale Transceiverversorgung | power |

## Key data

- type — Bus connector
- interface — CANopen
