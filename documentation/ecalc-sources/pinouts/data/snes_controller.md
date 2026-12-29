# Nintendo Super NES · Controller

Super Nintendo controller connector, shown with the rounded end to the right.

Drawing reference — Console, front view. The opposite face mirrors these positions. The separator divides the four main contacts from the accessory lines and ground. Port 2 also supports the Super Scope.

## Evidence

SNESdev Wiki, Controller connector · NESdev, Super NES

- <https://snes.nesdev.org/wiki/Controller_connector>
- <https://www.nesdev.org/wiki/Controller_port_pinout>

## Port 1

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | +5V | +5 V supply | power |
| 2 | /OE | Serial shift clock from console | signal |
| 3 | OUT0 | Capture button states | signal |
| 4 | D0 | Serial input from controller or accessory | data |
| 5 | D1 | Serial input from controller or accessory | data |
| 6 | IO_D6 | Bidirectional accessory line | io |
| 7 | GND | Ground | ground |

## Port 2

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | +5V | +5 V supply | power |
| 2 | /OE | Serial shift clock from console | signal |
| 3 | OUT0 | Capture button states | signal |
| 4 | D0 | Serial input from controller or accessory | data |
| 5 | D1 | Serial input from controller or accessory | data |
| 6 | IO_D7 | Bidirectional accessory line | io |
| 7 | GND | Ground | ground |

## Key data

- type — SNES · 4 + 3
- interface — JOYOUT / JOYSER
