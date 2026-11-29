# ebyte_e32 — Ebyte E32 UART LoRa module, DIP form (7-pin) / UART-LoRa-Modul Ebyte E32, DIP-Bauform (7-polig)

Kind: authoritative maker documents (Chengdu Ebyte, maker of the modules): one user manual and one product page
Pins: 7; types: power 1, ground 1, signal 3, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | M0 | Mode select input (with M1), weak pull-up; must not float | Moduswahl-Eingang (mit M1), schwacher Pull-up; nicht offen lassen | signal |
| 2 | M1 | Mode select input (with M0), weak pull-up; must not float | Moduswahl-Eingang (mit M0), schwacher Pull-up; nicht offen lassen | signal |
| 3 | RXD | UART data input of the module, 3.3 V level; goes to the controller's TXD | UART-Dateneingang des Moduls, 3,3-V-Pegel; an TXD des Controllers | data |
| 4 | TXD | UART data output of the module; goes to the controller's RXD | UART-Datenausgang des Moduls; an RXD des Controllers | data |
| 5 | AUX | Status output: low while busy or initialising, high when ready | Statusausgang: low bei Beschäftigung oder Start, high bei Bereitschaft | signal |
| 6 | VCC | Supply 2.3 to 5.2 V DC (5.0 V for full output power) | Versorgung 2,3 bis 5,2 V DC (5,0 V für volle Sendeleistung) | power |
| 7 | GND | Ground | Masse | ground |

Ebyte's table also lists 8, 9 and 10 as "fixed orifice" (mounting holes at the antenna end); they carry no signal and are not part of the item.

## View
Written for the module seen from above (the side with the shield can), turned so that the 7-pin header is at the bottom edge and the SMA antenna socket at the top: 1 M0, 2 M1, 3 RXD, 4 TXD, 5 AUX, 6 VCC, 7 GND from left to right. `drawn: plug`. The other view (mirror) is the module from below, the side the pins stick out of.

Basis: Ebyte's dimension figure on the E32-433T20D product page, tab "Pin Definition" (image viewed): on the left the top view (the shield drawn as a grey rectangle, the side view next to it shows the shield on that face), header at the top edge with the circled numbers 7, 6, 5, 4, 3, 2, 1 from left to right, SMA socket at the bottom, holes 8, 9, 10 near the socket; on the right the bottom view with 1 to 7 from left to right. Turning the top view by 180 degrees puts the header at the bottom and pin 1 at the left, which is the row of the item; the bottom view is its mirror image, as it must be.

## Sources
1. Chengdu Ebyte Electronic Technology Co., Ltd, "E32-868T20D User Manual" (SX1276 868MHz 100mW DIP Wireless Module), v1.5, copy at https://www.mikrocontroller.net/attachment/410989/E32-868T20D_Usermanual_EN_v1.5.pdf — section 2.2 (operating voltage 3.3 / 5.0 / 5.2 V, "≥5.0 V ensures output power"; communication level 3.3 V, "For 5V TTL, it may be at risk of burning down"; transmitting current 106 mA; "Communication interface TTL @3.3V"; connector 2.54 mm), section 3 (pin table: 1 M0 and 2 M1 "Input (weak pull-up) ... (not suspended, if not used, could be grounded)"; 3 RXD "TTL UART inputs, connects to external (MCU, PC) TXD output pin"; 4 TXD; 5 AUX "To indicate module's working status ... During the procedure of self-check initialization, the pin outputs low level"; 6 VCC "Power supply: 2.3~5.2V DC"; 7 GND; 8 to 10 fixed orifice), section 4 ("For some MCU works at 5VDC, it may need to add 4-10K pull-up resistor for the TXD & AUX pin"), section 6 (mode table with the columns M0 and M1: 0 normal 0/0, 1 wake up 1/0, 2 power saving 0/1, 3 sleep 1/1; mode switch and AUX). The PDF is encrypted for editing; the text layer was read, the figures of this PDF could not be extracted. Accessed 2026-11-29.
2. Chengdu Ebyte Electronic Technology Co., Ltd, product page "E32-433T20D", tab "Pin Definition", https://www.cdebyte.com/products/E32-433T20D/2#Pin with the figure https://www.cdebyte.com/Uploadfiles/Picture/2022-5-18/20225181711145878.png — pin table 1 M0, 2 M1, 3 RXD, 4 TXD, 5 AUX, 6 VCC (2.3 to 5.5 V DC), 7 GND, 8 to 10 fixing holes; dimension figure with top, side and bottom view. Page text (through the fetch tool) and figure read. Accessed 2026-11-29.

## Cross-check
- Pin numbers, names and functions agree between the manual of the 868 MHz type and the product page of the 433 MHz type.
- Supply: 2.3 to 5.2 V (manual, pin table), 2.3 to 5.5 V (product page), 3.3 to 5.2 V (manual, operating parameters). The pin text carries the manual's pin-table range and the note names the others.
- 5 V signals: the manual contradicts itself (advertises "3.3v~5v IO", warns that 5 V TTL "may be at risk of burning down", and suggests pull-ups for 5 V MCUs). The note reports all three statements and advises level conversion.

## Choices
- One `rows` row, `outline: rect`, `contact: square`, `drawn: plug`, pin numbers 1 to 7 as Ebyte numbers them.
- M0, M1 and AUX `signal`; RXD and TXD `data`.
- The item names the E32-433T20D and E32-868T20D, the two types that were read. Other DIP types of the series (T30D and so on) are expected to share the header but were not read; SMD types (suffix S) differ.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | M0 | signal | manual section 3 "1 M0 Input (weak pull-up)"; product page table and figure |
| 3 | RXD | data | manual section 3 "3 RXD Input"; product page table |
| 4 | TXD | data | manual section 3 "4 TXD Output"; product page table |
| 5 | AUX | signal | manual section 3 "5 AUX Output" |
| 6 | VCC | power | manual section 3 "6 VCC Input Power supply: 2.3~5.2V DC" |
| 7 | GND | ground | manual section 3 "7 GND"; product page figure |

UNVERIFIED: nothing for the pins. The figures of the manual itself could not be viewed (encrypted PDF); the view rests on the figure of Ebyte's product page for the E32-433T20D.
