# Espressif ESP32-H2-DevKitM-1

Expansion headers of the RISC-V development kit for Thread and Zigbee. With both USB-C ports facing down, J1 is on the left and J3 on the right.

Component side, oriented as described. The first digit denotes the header. IO13 and IO14 are used by the low-frequency crystal in the default configuration. IO8 also drives the RGB LED.

## Evidence

Espressif, ESP32-H2-DevKitM-1 User Guide, Header Block J1 and J3

- <https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32h2/esp32-h2-devkitm-1/user_guide.html>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1.1 | 3V3 | 3.3 V supply | power |
| 1.2 | RST | ESP32 chip enable and reset | signal |
| 1.3 | GPIO0 | Digital I/O 0 | io |
| 1.4 | GPIO1 | Digital I/O 1 | io |
| 1.5 | GPIO2 | Digital I/O 2 | io |
| 1.6 | GPIO3 | Digital I/O 3 | io |
| 1.7 | IO13/XTAL+ | 32.768 kHz crystal, GPIO unavailable with the crystal fitted | signal |
| 1.8 | IO14/XTAL- | 32.768 kHz crystal, GPIO unavailable with the crystal fitted | signal |
| 1.9 | GPIO4 | Digital I/O 4 | io |
| 1.10 | GPIO5 | Digital I/O 5 | io |
| 1.11 | NC | No connection | nc |
| 1.12 | VBAT | Battery supply | power |
| 1.13 | GND | Ground | ground |
| 1.14 | +5V | +5 V supply | power |
| 1.15 | GND | Ground | ground |
| 3.1 | GND | Ground | ground |
| 3.2 | IO24/TX | UART transmit data | data |
| 3.3 | IO23/RX | UART receive data | data |
| 3.4 | GPIO10 | Digital I/O 10 | io |
| 3.5 | GPIO11 | Digital I/O 11 | io |
| 3.6 | GPIO25 | Digital I/O 25 | io |
| 3.7 | GPIO12 | Digital I/O 12 | io |
| 3.8 | IO8/RGB | On-board LED and GPIO | io |
| 3.9 | GPIO22 | Digital I/O 22 | io |
| 3.10 | GND | Ground | ground |
| 3.11 | IO9/BOOT | Boot strap and button input | io |
| 3.12 | GND | Ground | ground |
| 3.13 | IO27/D+ | USB positive data line | data |
| 3.14 | IO26/D- | USB negative data line | data |
| 3.15 | GND | Ground | ground |

## Key data

- type — ESP32-H2-MINI-1
- interface — 802.15.4 / BLE / USB
