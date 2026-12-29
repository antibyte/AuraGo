# Sega Mega Drive / Genesis · Controller

Controller port of the Mega Drive and Genesis. TH selects the two normal read phases of a three-button pad.

Drawing reference — Console, front view. The opposite face mirrors these positions. The console uses pins and the cable has sockets. Six-button pads add further phases. Other DE-9 joystick ports may put power on different pins.

## Evidence

Plutiedev, Mega Drive I/O port · Raspberryfield, 3-button controller measurements

- <https://plutiedev.com/io-pinout>
- <https://www.raspberryfield.life/2019/02/15/sega-mega-drive-genesis-3-button-abc-controller/>

## TH = 1

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | UP | Direction button, active low | io |
| 2 | DOWN | Direction button, active low | io |
| 3 | LEFT | Direction button, active low | io |
| 4 | RIGHT | Direction button, active low | io |
| 5 | +5V | +5 V supply | power |
| 6 | B/TL | Button input, active low | io |
| 7 | TH | Controller bank select from console | signal |
| 8 | GND | Ground | ground |
| 9 | C/TR | Button input, active low | io |

## TH = 0

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | UP | Direction button, active low | io |
| 2 | DOWN | Direction button, active low | io |
| 3 | ID0 | Low for three-button controller identification | signal |
| 4 | ID1 | Low for three-button controller identification | signal |
| 5 | +5V | +5 V supply | power |
| 6 | A/TL | Button input, active low | io |
| 7 | TH | Controller bank select from console | signal |
| 8 | GND | Ground | ground |
| 9 | START/TR | Button input, active low | io |

## Key data

- type — DE-9
- interface — TH / TR / TL
