# Sipeed Tang Nano 9K

FPGA board with USB-C at the top and HDMI at the bottom. J5 runs down the left and J6 down the right. The signal number identifies the FPGA package pin.

Component side, oriented as described. J6.2 through J6.9 use 1.8 V I/O. Other signal pads use 3.3 V. The 5 V contact is a supply. Display and card signals are shared.

## Evidence

Sipeed Tang Nano 9K schematic 3672, sheet 2 J5/J6 · Sipeed Wiki · KMUTNB connector map

- <https://dl.sipeed.com/TANG/Nano%209K/2_Schematic/Tang_Nano_9k_3672_Schematic.pdf>
- <https://wiki.sipeed.com/hardware/en/tang/Tang-Nano-9K/Nano-9K>
- <https://iot-kmutnb.github.io/blogs/fpga/tang_nano_boards/>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 5.1 | 38/SD_CS | FPGA I/O shared with microSD, 3.3 V | io |
| 5.2 | 37/SD_MOSI | FPGA I/O shared with microSD, 3.3 V | io |
| 5.3 | 36/SD_SCK | FPGA I/O shared with microSD, 3.3 V | io |
| 5.4 | 39/SD_MISO | FPGA I/O shared with microSD, 3.3 V | io |
| 5.5 | 25 | FPGA I/O, 3.3 V | io |
| 5.6 | 26 | FPGA I/O, 3.3 V | io |
| 5.7 | 27 | FPGA I/O, 3.3 V | io |
| 5.8 | 28 | FPGA I/O, 3.3 V | io |
| 5.9 | 29 | FPGA I/O, 3.3 V | io |
| 5.10 | 30 | FPGA I/O, 3.3 V | io |
| 5.11 | 33/DE | FPGA I/O shared with the display, 3.3 V | io |
| 5.12 | 34/VS | FPGA I/O shared with the display, 3.3 V | io |
| 5.13 | 40/HS | FPGA I/O shared with the display, 3.3 V | io |
| 5.14 | 35/CLK | FPGA I/O shared with the display, 3.3 V | io |
| 5.15 | 41/B7 | FPGA I/O shared with the display, 3.3 V | io |
| 5.16 | 42/B6 | FPGA I/O shared with the display, 3.3 V | io |
| 5.17 | 51/B5 | FPGA I/O shared with the display, 3.3 V | io |
| 5.18 | 53/B4 | FPGA I/O shared with the display, 3.3 V | io |
| 5.19 | 54/B3 | FPGA I/O shared with the display, 3.3 V | io |
| 5.20 | 55/G7 | FPGA I/O shared with the display, 3.3 V | io |
| 5.21 | 56/G6 | FPGA I/O shared with the display, 3.3 V | io |
| 5.22 | 57/G5 | FPGA I/O shared with the display, 3.3 V | io |
| 5.23 | 68/CK- | FPGA I/O shared with HDMI, 3.3 V | io |
| 5.24 | 69/CK+ | FPGA I/O shared with HDMI, 3.3 V | io |
| 6.1 | 63/INIT | FPGA I/O shared with the display, 3.3 V | io |
| 6.2 | 86/BL/1V8 | FPGA I/O shared with the display, 1.8 V | io |
| 6.3 | 85/1V8 | FPGA I/O, 1.8 V | io |
| 6.4 | 84/1V8 | FPGA I/O, 1.8 V | io |
| 6.5 | 83/1V8 | FPGA I/O, 1.8 V | io |
| 6.6 | 82/1V8 | FPGA I/O, 1.8 V | io |
| 6.7 | 81/1V8 | FPGA I/O, 1.8 V | io |
| 6.8 | 80/1V8 | FPGA I/O, 1.8 V | io |
| 6.9 | 79/1V8 | FPGA I/O, 1.8 V | io |
| 6.10 | 77/MOSI | FPGA I/O shared with the display, 3.3 V | io |
| 6.11 | 76/SCK | FPGA I/O shared with the display, 3.3 V | io |
| 6.12 | 75/D2+ | FPGA I/O shared with HDMI, 3.3 V | io |
| 6.13 | 74/D2- | FPGA I/O shared with HDMI, 3.3 V | io |
| 6.14 | 73/D1+ | FPGA I/O shared with HDMI, 3.3 V | io |
| 6.15 | 72/D1- | FPGA I/O shared with HDMI, 3.3 V | io |
| 6.16 | 71/D0+ | FPGA I/O shared with HDMI, 3.3 V | io |
| 6.17 | 70/D0- | FPGA I/O shared with HDMI, 3.3 V | io |
| 6.18 | 5V | +5 V supply | power |
| 6.19 | 48/LCD_CS | FPGA I/O shared with the display, 3.3 V | io |
| 6.20 | 49/LCD_RS | FPGA I/O shared with the display, 3.3 V | io |
| 6.21 | 31/INIT | FPGA I/O shared with the display, 3.3 V | io |
| 6.22 | 32/INIT | FPGA I/O shared with the display, 3.3 V | io |
| 6.23 | GND | Ground | ground |
| 6.24 | 3V3 | 3.3 V supply | power |

## Key data

- type — GW1NR-9 · 3672
- interface — J5 / J6 · 2 × 24
