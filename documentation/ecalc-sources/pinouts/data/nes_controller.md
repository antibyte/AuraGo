# Nintendo NES · Controller

Seven-way NES connector. The clipped corner is at the top right on the console.

Drawing reference — Console, front view. The opposite face mirrors these positions. The standard controller returns its serial data on D0. Accessories such as the Zapper use D3 and D4.

## Evidence

NESdev Wiki, Controller port pinout · Game Programming for the Propeller Powered HYDRA p. 98, Fig. 6:6

- <https://www.nesdev.org/wiki/Controller_port_pinout>
- <https://www.ic0nstrux.com/download/controllers/NES-controller-Hydra-Ch6All-v1.0.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | CLK | Serial shift clock from console | signal |
| 3 | OUT | Capture button states | signal |
| 4 | D0 | Serial input from controller or accessory | data |
| 5 | D4 | Serial input from controller or accessory | data |
| 6 | D3 | Serial input from controller or accessory | data |
| 7 | +5V | +5 V supply | power |

## Key data

- type — NES · 4 + 3
- interface — CLK / OUT / D0
