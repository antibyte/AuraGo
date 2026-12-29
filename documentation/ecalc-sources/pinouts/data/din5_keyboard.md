# IBM PC / XT / AT · DIN-5 Keyboard

Original PC keyboard port with the locating notch at the top. The serial protocol depends on the system.

Drawing reference — Socket, mating face. The opposite face mirrors these positions. Only the early keyboard uses a separate reset. Matching connector shapes do not ensure protocol compatibility.

## Evidence

IBM PC XT Technical Reference, keyboard · TMK IBM PC/AT Keyboard Protocol, pinouts

- <https://bitsavers.trailing-edge.com/pdf/ibm/pc/xt/6361459_PC_XT_Technical_Reference_Apr84.pdf>
- <https://github.com/tmk/tmk_keyboard/wiki/IBM-PC-AT-Keyboard-Protocol>

## AT

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | CLK | Keyboard clock | signal |
| 2 | DATA | Keyboard serial data | data |
| 3 | NC | No connection | nc |
| 4 | GND | Ground | ground |
| 5 | +5V | +5 V supply | power |

## PC / XT · Type 1

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | CLK | Keyboard clock | signal |
| 2 | DATA | Keyboard serial data | data |
| 3 | /RESET | Reset, active low | signal |
| 4 | GND | Ground | ground |
| 5 | +5V | +5 V supply | power |

## Key data

- type — DIN 5 · 180°
- interface — XT / AT
