# LILYGO T-Deck · ESP32-S3

Original keyboard handheld. G identifies the four-pin Grove UART and K the six pads by RESET for the separate keyboard controller.

Component side, oriented as described. Rear view with USB-C at the bottom. The Grove socket is at the upper right. G1 and K1 are the bottom contacts of their respective rows. The T-Deck Plus uses GPIO43 and 44 for the internal GNSS receiver.

## Evidence

LILYGO T-Deck hardware notes, keyboard UART schematic and pin map · Chiptron cable order

- <https://raw.githubusercontent.com/Xinyuan-LilyGO/LilyGoLib/master/docs/hardware/lilygo-t-deck.md>
- <https://raw.githubusercontent.com/Xinyuan-LilyGO/T-Deck/master/schematic/schematic.pdf>
- <https://wiki.lilygo.cc/products/t-deck-series/t-deck/>
- <https://chiptron.eu/pinouts/lilygo-t-deck-pinout/>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| G1 | GND | Ground | ground |
| G2 | 3V3 | 3.3 V supply | power |
| G3 | IO43/TX | UART transmit data | data |
| G4 | IO44/RX | UART receive data | data |
| K1 | 3V3 | Switched keyboard supply | power |
| K2 | GND | Ground | ground |
| K3 | C3_RST | Reset, active low | signal |
| K4 | C3_IO9 | Keyboard download strap and backlight control | signal |
| K5 | C3_RX | UART receive data | data |
| K6 | C3_TX | UART transmit data | data |

## Key data

- type — HY2.0-4P / J1
- interface — ESP32-S3 / ESP32-C3 · UART
