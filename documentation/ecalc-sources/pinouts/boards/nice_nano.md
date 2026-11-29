# nice_nano — nice!nano v2 (nRF52840, Pro Micro footprint) / nice!nano v2 (nRF52840, Pro-Micro-Format)

Kind: authoritative maker document (Nice Technologies' documentation: pinout figure and schematic of the nice!nano v2, Getting Started page) plus Nordic's nRF52840 product specification for the voltage limit; one clone checked against its vendor's figure
Pins: 29; types: power 3; ground 4; signal 1; data 0; io 21; nc 0
Status: complete for the 26 edge pads and the three inner pads of the nice!nano v2; the SWD pads on the underside are named in the notes, not drawn. The nice!nano v1 is not covered.

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| 1 | GND | Ground; battery minus (silk B-) | Masse; Akku-Minus (Aufdruck B-) | ground |
| 2 | P0.06 | D1; UART TX (silk 006) | D1; UART TX (Aufdruck 006) | io |
| 3 | P0.08 | D0; UART RX (silk 008) | D0; UART RX (Aufdruck 008) | io |
| 4 | GND | Ground | Masse | ground |
| 5 | GND | Ground | Masse | ground |
| 6 | P0.17 | D2 (silk 017) | D2 (Aufdruck 017) | io |
| 7 | P0.20 | D3 (silk 020) | D3 (Aufdruck 020) | io |
| 8 | P0.22 | D4 (silk 022) | D4 (Aufdruck 022) | io |
| 9 | P0.24 | D5 (silk 024) | D5 (Aufdruck 024) | io |
| 10 | P1.00 | D6 (silk 100) | D6 (Aufdruck 100) | io |
| 11 | P0.11 | D7 (silk 011) | D7 (Aufdruck 011) | io |
| 12 | P1.04 | D8; low-frequency pin (silk 104) | D8; Niederfrequenz-Pin (Aufdruck 104) | io |
| 13 | P1.06 | D9; low-frequency pin (silk 106) | D9; Niederfrequenz-Pin (Aufdruck 106) | io |
| 14 | B+ | Battery plus (net VBAT), 3.7 V lithium cell | Akku-Plus (Netz VBAT), 3,7-V-Lithiumzelle | power |
| 15 | RAW | Battery plus, same net as B+; not a 5 V pin | Akku-Plus, dasselbe Netz wie B+; kein 5-V-Pin | power |
| 16 | GND | Ground | Masse | ground |
| 17 | RST | Reset of the nRF52840 (P0.18) | Reset des nRF52840 (P0.18) | signal |
| 18 | VCC | 3.3 V regulator output; off when P0.13 is low | 3,3-V-Reglerausgang; aus, wenn P0.13 low ist | power |
| 19 | P0.31 | D21; analog AIN7; low-frequency pin (silk 031) | D21; Analog AIN7; Niederfrequenz-Pin (Aufdruck 031) | io |
| 20 | P0.29 | D20; analog AIN5; low-frequency pin (silk 029) | D20; Analog AIN5; Niederfrequenz-Pin (Aufdruck 029) | io |
| 21 | P0.02 | D19; analog AIN0; low-frequency pin (silk 002) | D19; Analog AIN0; Niederfrequenz-Pin (Aufdruck 002) | io |
| 22 | P1.15 | D18; low-frequency pin (silk 115) | D18; Niederfrequenz-Pin (Aufdruck 115) | io |
| 23 | P1.13 | D15; low-frequency pin (silk 113) | D15; Niederfrequenz-Pin (Aufdruck 113) | io |
| 24 | P1.11 | D14; low-frequency pin (silk 111) | D14; Niederfrequenz-Pin (Aufdruck 111) | io |
| 25 | P0.10 | D16; NFC2 pin of the chip; low-frequency pin (silk 010) | D16; NFC2-Pin des Chips; Niederfrequenz-Pin (Aufdruck 010) | io |
| 26 | P0.09 | D10; NFC1 pin of the chip; low-frequency pin (silk 009) | D10; NFC1-Pin des Chips; Niederfrequenz-Pin (Aufdruck 009) | io |
| 27 | P1.01 | Extra GPIO; low-frequency pin (silk 101) | Zusätzlicher GPIO; Niederfrequenz-Pin (Aufdruck 101) | io |
| 28 | P1.02 | Extra GPIO; low-frequency pin (silk 102) | Zusätzlicher GPIO; Niederfrequenz-Pin (Aufdruck 102) | io |
| 29 | P1.07 | Extra GPIO; low-frequency pin (silk 107) | Zusätzlicher GPIO; Niederfrequenz-Pin (Aufdruck 107) | io |

## View
Board from the component side (nRF52840, antenna, mid-mounted USB-C socket), portrait, USB-C socket at the top (`connector: top`). The silk labels are on the other side. Basis:
- The maker's figure "nice!nano v2 pinout" (looked at, 1300 px version): left half, component side with USB-C up. Left column from the top GND, D1 P0.06, D0 P0.08, GND, GND, D2 P0.17, D3 P0.20, D4 P0.22, D5 P0.24, D6 P1.00, D7 P0.11, D8 P1.04, D9 P1.06; right column from the top BATTERY+, BATTERY+, GND, RESET, 3.3V, P0.31 D21, P0.29 D20, P0.02 D19, P1.15 D18, P1.13 D15, P1.11 D14, P0.10 D16, P0.09 D10. Three more pads lie between the columns near the lower end.
- The right half of the same figure shows the underside (USB-C up, mirror image) with the silk: B+, RAW, GND, RST, VCC, 031, 029, 002, 115, 113, 111, 010, 009 on its left and B-, 006, 008, GND, GND, 017, 020, 022, 024, 100, 011, 104, 106 on its right; the three inner pads with the silk 107, 102, 101 and the callouts P1.07, P1.02, P1.01, the pad 101 being nearest the 006 … 106 column; the pads SWC and SWD; the BOOST jumper.

Lists (USB at the top):
- left (top to bottom): 1 … 13
- right (top to bottom): 14 … 26
- inner block (left to right): 27 (P1.01), 28 (P1.02), 29 (P1.07). In the underside view P1.01 is next to the 006 … 106 column, which is the left column seen from the component side, so P1.01 is the left one of the three.

## Sources
1. Nice Technologies LLC, nice!nano documentation, "Pinout and Schematic", https://nicekeyboards.com/docs/nice-nano/pinout-schematic — figure "nice!nano v2 pinout" (pinout-v2.png) with the boxes "Charge Boost: Bridge this jumper, BOOST, to increase the max charge rate from 100mA to 500mA. Only do this if your battery is larger than 500mAh" and "External VCC Cutoff: When P0.13 is set low, it will shut off power to the 3.3V VCC pin"; page text for the v1: "P0.04 (AIN2) is used to read the voltage of the battery via ADC", "P0.13 on VCC shuts off the power to VCC when you set it to high". Figure looked at. Accessed 2026-11-29
2. Nice Technologies LLC, schematic nice!nano v2 (schematic_nice_nano_v2.png on the same page) — J2 "Pro-Micro-Pin-Out": 1 GND, 2 TXD, 3 RXD, 4 GND, 5 GND, 6 017, 7 020, 8 022, 9 024, 10 100, 11 011, 12 104, 13 106, 14 VBAT, 15 VBAT, 16 GND, 17 RESET, 18 EXT_VCC, 19 031, 20 029, 21 002, 22 115, 23 113, 24 111, 25 010, 26 009, 27 101, 28 102, 29 107; TXD = P0.06, RXD = P0.08; POWER_PIN = P0.13 to the CE input of U3 XC6220B331MR (pull-up R9 10 MΩ), output EXT_VCC; charger U2 BQ24075 from VBUS, BAT = VBAT, JP1 "Charge Boost"; BLED = P0.15 with blue LED D3; J3 SWD, J4 SWC. Looked at (1949 px version). Accessed 2026-11-29
3. Nice Technologies LLC, nice!nano documentation, "Getting Started", https://nicekeyboards.com/docs/nice-nano/ — "It has the same pinout as the Pro Micro", "3.7V lithium battery charger on board", "3 extra GPIO pins offering a total of 21 GPIO pins", "3.3V out of the VCC pin to power external features", charge rates (about 100 mA, about 500 mA with the boost jumper), "hardwire the battery to the two pad +/- on the top of the nice!nano". Page text read. Accessed 2026-11-29
4. Nordic Semiconductor, nRF52840 Product Specification, "Absolute maximum ratings", https://docs.nordicsemi.com/bundle/ps_nrf52840/page/abs_max_ratings.html — VDD −0.3 to +3.9 V; VI/O −0.3 V to VDD + 0.3 V for VDD ≤ 3.6 V, 3.9 V above. Page read through a fetch summary that quoted the rows; the PDF itself could not be downloaded. Accessed 2026-11-29
5. SuperMini nRF52840 (clone), vendor wiki, https://wiki.icbbuy.com/doku.php?id=developmentboard:nrf52840 — pin figure with the same 26 edge pads in the same order and the three pads P1.01, P1.02, P1.07; "compatible with Nice! Nano"; BOOST from 100 mA to 300 mA; "When P0.13 is set to low, the power supply to the 3.3V, VCC pin will be turned off". Figure looked at. Accessed 2026-11-29

## Cross-check
Figure (1) against schematic (2): J2 pins 1 to 13 are the left column from the top (GND, P0.06, P0.08, GND, GND, P0.17, P0.20, P0.22, P0.24, P1.00, P0.11, P1.04, P1.06) and J2 pins 14 to 26 the right column from the top (VBAT, VBAT, GND, RESET, EXT_VCC, P0.31, P0.29, P0.02, P1.15, P1.13, P1.11, P0.10, P0.09); pins 27 to 29 are the three inner pads. Match on all 29. The count of GPIOs (21) equals the maker's "total of 21 GPIO pins".

Differences found:
- B+ and RAW: the silk has two names, the figure calls both BATTERY+, and the schematic puts both on VBAT. The item names them B+ and RAW and says they are one net.
- VCC cutoff polarity: the v2 figure says VCC is off when P0.13 is low, and the v2 schematic agrees (P0.13 drives the regulator's enable input, pulled up). The page text below the v1 figure says "high"; it belongs to the v1 and is not used.
- Clone: the SuperMini figure equals the nice!nano v2 in pad order; its BOOST current (300 mA) and its SWD pads differ.

## Choices
- Numbers are the J2 pin numbers of the maker's schematic.
- Names are the port names P0.06 …; the Arduino label (D1 …) and the silk (006 …) are in `function`.
- "Low-frequency pin" follows the colour legend of the maker's figure (purple = "Low Frequency"); the blue pins carry no remark.
- The inner pads are drawn as a block in the middle of the board, in the order seen from the component side.
- RAW is `power` with a pin note, because a Pro Micro carrier expects 5 V there.
- RST is `signal`; its polarity is not stated in the item because no read source spells it out.

## Spot-check
| pin | catalog | source |
|---|---|---|
| 1 | GND (B-) | schematic J2.1; figure top left |
| 2 | P0.06 = D1, TX | schematic J2.2 TXD; figure |
| 13 | P1.06 = D9 | schematic J2.13; figure bottom left |
| 14 | B+ | schematic J2.14 VBAT; figure top right |
| 15 | RAW = battery net | schematic J2.15 VBAT; figure BATTERY+; silk RAW |
| 18 | VCC 3.3 V | schematic J2.18 EXT_VCC; figure 3.3V |
| 26 | P0.09 = D10 | schematic J2.26; figure bottom right |
| 27 | P1.01 | schematic J2.27; figure underside callout |

UNVERIFIED: nothing among the 29 pads. Weak points: Nordic's product specification was read as an HTML page through a fetch summary, not as the PDF; the logic level 3.3 V rests on the maker's "3.3V" for VCC and the chip limit VDD + 0.3 V; clones other than the SuperMini were not looked at.
