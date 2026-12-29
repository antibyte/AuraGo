# Nordic nRF52840 Dongle · PCA10059

Castellated GPIO, supply and debug pads with the antenna on the left and USB contacts on the right. T marks the upper edge and B the lower edge, both left to right.

Component side, oriented as described. The two SWD contacts sit on the narrower USB neck. VDD OUT is a regulated output in the default USB-powered configuration.

## Evidence

Nordic Semiconductor, nRF52840 Dongle User Guide v1.1, §6.3 Fig. 6

- <https://docs.rs-online.com/7921/0900766b816c2a9b.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| T1 | GND | Ground | ground |
| T2 | P0.10 | Port 0, GPIO 10 | io |
| T3 | P0.09 | Port 0, GPIO 9 | io |
| T4 | P1.00 | Port 1, GPIO 0 | io |
| T5 | P0.24 | Port 0, GPIO 24 | io |
| T6 | P0.22 | Port 0, GPIO 22 | io |
| T7 | P0.20 | Port 0, GPIO 20 | io |
| T8 | P0.17 | Port 0, GPIO 17 | io |
| T9 | P0.15 | Port 0, GPIO 15 | io |
| T10 | P0.13 | Port 0, GPIO 13 | io |
| T11 | SWDIO | Serial Wire Debug data | data |
| B1 | GND | Ground | ground |
| B2 | P1.10 | Port 1, GPIO 10 | io |
| B3 | P1.13 | Port 1, GPIO 13 | io |
| B4 | P1.15 | Port 1, GPIO 15 | io |
| B5 | P0.02 | Port 0, GPIO 2 | io |
| B6 | P0.29 | Port 0, GPIO 29 | io |
| B7 | P0.31 | Port 0, GPIO 31 | io |
| B8 | GND | Ground | ground |
| B9 | VDD_OUT | Output of the on-board regulator in the factory configuration | power |
| B10 | VBUS | USB bus supply | power |
| B11 | SWCLK | Serial Wire Debug clock | signal |

## Key data

- type — PCA10059
- interface — BLE / 802.15.4 / USB
