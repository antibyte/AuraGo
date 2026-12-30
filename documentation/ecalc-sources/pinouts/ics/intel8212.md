# Intel 8212

The 8212 combines an eight-bit latch with three-state output buffers and a service request flip-flop. It can buffer a parallel input or hold output data while the CPU continues.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Data numbering starts at 1 on this part. DI1 is paired with DO1 and DI8 with DO8. The two device-select inputs use opposite polarities.

## Evidence

Checked 2026-12-30. Intel Peripheral Design Handbook, 8212, p. 1-24. Vintage Intel Microchips, 8212 packages.

- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1979_Intel_Peripheral_Design_Handbook.pdf#page=29>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1092>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /DS1 | Device select 1, active low | signal |
| 2 | MD | Port mode input | signal |
| 3 | DI1 | Data input 1 | data |
| 4 | DO1 | Data output 1 | data |
| 5 | DI2 | Data input 2 | data |
| 6 | DO2 | Data output 2 | data |
| 7 | DI3 | Data input 3 | data |
| 8 | DO3 | Data output 3 | data |
| 9 | DI4 | Data input 4 | data |
| 10 | DO4 | Data output 4 | data |
| 11 | STB | Data strobe | signal |
| 12 | GND | Ground | ground |
| 13 | DS2 | Device select 2, active high | signal |
| 14 | /CLR | Clear latch | signal |
| 15 | DO5 | Data output 5 | data |
| 16 | DI5 | Data input 5 | data |
| 17 | DO6 | Data output 6 | data |
| 18 | DI6 | Data input 6 | data |
| 19 | DO7 | Data output 7 | data |
| 20 | DI7 | Data input 7 | data |
| 21 | DO8 | Data output 8 | data |
| 22 | DI8 | Data input 8 | data |
| 23 | /INT | Interrupt request, active low | signal |
| 24 | VCC | Positive supply | power |

## Key data

- type — Eight-bit I/O port with latch
- interface — MCS-80 · MCS-85 · S-100
