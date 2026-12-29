# Commodore IEC · C64 / VIC-20

Serial bus for Commodore disk drives and printers. View into the computer with the key at the top.

Drawing reference — Socket, mating face. The opposite face mirrors these positions. Pin 6 in the centre carries reset. The bus provides no supply pin.

## Evidence

Commodore port diagrams, p. 3 · C64 Wiki, Serial Port

- <https://www.commodore.ca/wp-content/uploads/2018/11/commodore_pet_vic-20_c64_port_pinouts.pdf>
- <https://k1.spdns.de/Develop/Hardware/Infomix/Stecker%20und%20Kabel/hwbook/connector/serial/serialioc64.html>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /SRQIN | Serial service request | signal |
| 2 | GND | Ground | ground |
| 3 | /ATN | Attention line on the IEC serial bus | signal |
| 4 | CLK | Shared serial clock | signal |
| 5 | DATA | Bidirectional serial data | data |
| 6 | /RESET | Reset, active low | signal |

## Key data

- type — DIN 6 · 240°
- interface — IEC Serial / CBM
