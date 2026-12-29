# Lattice iCE40UP5K · SG48

UltraPlus FPGA in the 48-pin SG package. The pin names identify bank pads, global clock inputs and configuration functions.

Top view, index at the upper left, counterclockwise. The unnumbered centre pad is the ground connection. Keep the configuration and I/O supply banks distinct. RGB0 to RGB2 can drive LEDs.

## Evidence

Lattice iCE40 UltraPlus family datasheet and UltraPlus Breakout Board schematic, iCE40UP5K SG48 p. 27

- <https://www.latticesemi.com/api/document/download?id=51968>
- <https://www.latticesemi.com/api/document/download?id=51987>

Signal names and package numbers cross-checked against ICE40UP5K-SG48ITR in the [KiCad symbol library](https://gitlab.com/kicad/libraries/kicad-symbols/-/tree/9.0.0).

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VCCIO_2 | Bank I/O supply | power |
| 2 | IOB_6A | Programmable I/O | io |
| 3 | IOB_9B | Programmable I/O | io |
| 4 | IOB_8A | Programmable I/O | io |
| 5 | VCC | Positive supply | power |
| 6 | IOB_13B | Programmable I/O | io |
| 7 | CDONE | Configuration complete | signal |
| 8 | /CRESET | Configuration reset, active low | signal |
| 9 | IOB_16A | Programmable I/O | io |
| 10 | IOB_18A | Programmable I/O | io |
| 11 | IOB_20A | Programmable I/O | io |
| 12 | IOB_22A | Programmable I/O | io |
| 13 | IOB_24A | Programmable I/O | io |
| 14 | IOB_32A_SPI_SO | Configuration SPI or programmable I/O | io |
| 15 | IOB_34A_SPI_SCK | Configuration SPI or programmable I/O | io |
| 16 | IOB_35B_SPI_SS | Configuration SPI or programmable I/O | io |
| 17 | IOB_33B_SPI_SI | Configuration SPI or programmable I/O | io |
| 18 | IOB_31B | Programmable I/O | io |
| 19 | IOB_29B | Programmable I/O | io |
| 20 | IOB_25B_G3 | Global clock or programmable I/O | io |
| 21 | IOB_23B | Programmable I/O | io |
| 22 | SPI_VCCIO1 | Configuration bank supply | power |
| 23 | IOT_37A | Programmable I/O | io |
| 24 | VPP_2V5 | Programming voltage rail | power |
| 25 | IOT_36B | Programmable I/O | io |
| 26 | IOT_39A | Programmable I/O | io |
| 27 | IOT_38B | Programmable I/O | io |
| 28 | IOT_41A | Programmable I/O | io |
| 29 | VCCPLL | Phase-locked loop supply | power |
| 30 | VCC | Positive supply | power |
| 31 | IOT_42B | Programmable I/O | io |
| 32 | IOT_43A | Programmable I/O | io |
| 33 | VCCIO_0 | Bank I/O supply | power |
| 34 | IOT_44B | Programmable I/O | io |
| 35 | IOT_46B_G0 | Global clock or programmable I/O | io |
| 36 | IOT_48B | Programmable I/O | io |
| 37 | IOT_45A_G1 | Global clock or programmable I/O | io |
| 38 | IOT_50B | Programmable I/O | io |
| 39 | RGB0 | High-current LED driver output | signal |
| 40 | RGB1 | High-current LED driver output | signal |
| 41 | RGB2 | High-current LED driver output | signal |
| 42 | IOT_51A | Programmable I/O | io |
| 43 | IOT_49A | Programmable I/O | io |
| 44 | IOB_3B_G6 | Global clock or programmable I/O | io |
| 45 | IOB_5B | Programmable I/O | io |
| 46 | IOB_0A | Programmable I/O | io |
| 47 | IOB_2A | Programmable I/O | io |
| 48 | IOB_4A | Programmable I/O | io |

## Key data

- type — QFN-48 · SG48
- interface — SPI / FPGA I/O
