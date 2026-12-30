# Intel 8291A / 8292 · TI TMS9914A

Intel splits IEEE-488 talker and listener duties and bus management between the 8291A and 8292. The TI TMS9914A integrates these roles. Each device uses an eight-bit host bus.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Select the exact device before tracing signals. The 8291A has a high-active reset on pin 4. The 8292 uses a low-active reset there. The TI part uses pin 19. Check the external GPIB transceivers.

## Evidence

Checked 2026-12-30. Intel 8291A GPIB Talker/Listener, 1979 Peripheral Design Handbook for 8291 and 8292, TI TMS9914A manual tables of terminal assignments and Section 5.

- <https://datasheet.octopart.com/P8291A-Intel-datasheet-38173573.pdf#page=2>
- <https://datasheet.octopart.com/P8291A-Intel-datasheet-38173573.pdf#page=4>
- <https://datasheet.octopart.com/P8291A-Intel-datasheet-38173573.pdf#page=5>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1238>
- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1979_Intel_Peripheral_Design_Handbook.pdf#page=215>
- <https://datasheet.octopart.com/P8291A-Intel-datasheet-38173573.pdf#page=3>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1235>
- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1979_Intel_Peripheral_Design_Handbook.pdf#page=239>
- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1979_Intel_Peripheral_Design_Handbook.pdf#page=240>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1241>
- <https://www.bitsavers.org/components/ti/TMS9900/TMS9914A_General_Purpose_Interface_Bus_Controller_Data_Manual_Dec82.pdf#page=20>
- <https://www.bitsavers.org/components/ti/TMS9900/TMS9914A_General_Purpose_Interface_Bus_Controller_Data_Manual_Dec82.pdf#page=21>
- <https://www.bitsavers.org/components/ti/TMS9900/TMS9914A_General_Purpose_Interface_Bus_Controller_Data_Manual_Dec82.pdf#page=52>
- <https://www.bitsavers.org/components/ti/TMS9900/TMS9914A_General_Purpose_Interface_Bus_Controller_Data_Manual_Dec82.pdf#page=19>

## Pin-compatible positions

- P8291A / D8291A / P8291 / D8291 — DIP-40 / CERDIP-40
- P8292 / D8292 — DIP-40 / CERDIP-40. The 8292 is the controller companion to the 8291. Pin 4 resets it when low. Both pins 7 and 20 are ground. The DIO bus is handled by the talker/listener.
- TMS9914ANL / TMS9914AJL — DIP-40 / CDIP-40. TI numbers the processor data bits from D0 (most significant) to D7 (least significant). Pin 17 is D0 and maps to DIO8 on pin 31. /RESET is on pin 19.

## P8291A / D8291A / P8291 / D8291

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | T/R1 | Bus transceiver direction 1 | signal |
| 2 | T/R2 | Bus transceiver direction 2 | signal |
| 3 | CLOCK | External timing reference | signal |
| 4 | RESET | Reset when high | signal |
| 5 | TRIG | Instrument trigger output | signal |
| 6 | DREQ | DMA transfer request | signal |
| 7 | /DACK | DMA acknowledge | signal |
| 8 | /CS | Chip select, active low | signal |
| 9 | /RD | Read strobe, active low | signal |
| 10 | /WR | Write strobe, active low | signal |
| 11 | INT | Interrupt request, configurable polarity on 8291A | signal |
| 12 | D0 | Data bit 0 | data |
| 13 | D1 | Data bit 1 | data |
| 14 | D2 | Data bit 2 | data |
| 15 | D3 | Data bit 3 | data |
| 16 | D4 | Data bit 4 | data |
| 17 | D5 | Data bit 5 | data |
| 18 | D6 | Data bit 6 | data |
| 19 | D7 | Data bit 7 | data |
| 20 | VSS | Ground | ground |
| 21 | RS0 | Register select bit 0 | signal |
| 22 | RS1 | Register select bit 1 | signal |
| 23 | RS2 | Register select bit 2 | signal |
| 24 | /IFC | GPIB interface clear | signal |
| 25 | /REN | Remote enable | signal |
| 26 | /ATN | GPIB attention | signal |
| 27 | /SRQ | Service request | signal |
| 28 | /DIO1 | IEEE-488 data line 1 | data |
| 29 | /DIO2 | IEEE-488 data line 2 | data |
| 30 | /DIO3 | IEEE-488 data line 3 | data |
| 31 | /DIO4 | IEEE-488 data line 4 | data |
| 32 | /DIO5 | IEEE-488 data line 5 | data |
| 33 | /DIO6 | IEEE-488 data line 6 | data |
| 34 | /DIO7 | IEEE-488 data line 7 | data |
| 35 | /DIO8 | IEEE-488 data line 8 | data |
| 36 | /DAV | Data valid | signal |
| 37 | /NRFD | Not ready for data | signal |
| 38 | /NDAC | Data not yet accepted | signal |
| 39 | /EOI | End of message or identify | signal |
| 40 | VCC | Positive supply | power |

## P8292 / D8292

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /IFCR | Latched interface clear input | signal |
| 2 | X1 | Oscillator terminal X1 | signal |
| 3 | X2 | Oscillator terminal X2 | signal |
| 4 | /RESET | Reset, active low | signal |
| 5 | NC | No connection | nc |
| 6 | /CS | Chip select, active low | signal |
| 7 | GND | Ground | ground |
| 8 | /RD | Read strobe, active low | signal |
| 9 | A0 | Data or status/command select | signal |
| 10 | /WR | Write strobe, active low | signal |
| 11 | SYNC | UPI instruction synchronization clock | signal |
| 12 | D0 | Data bit 0 | data |
| 13 | D1 | Data bit 1 | data |
| 14 | D2 | Data bit 2 | data |
| 15 | D3 | Data bit 3 | data |
| 16 | D4 | Data bit 4 | data |
| 17 | D5 | Data bit 5 | data |
| 18 | D6 | Data bit 6 | data |
| 19 | D7 | Data bit 7 | data |
| 20 | VSS | Ground | ground |
| 21 | /SRQ | Service request | signal |
| 22 | /ATNI | Attention monitor input | signal |
| 23 | /IFC | GPIB interface clear | signal |
| 24 | SYC | System controller switch input | signal |
| 25 | NC | No connection | nc |
| 26 | NC | No connection | nc |
| 27 | CLTH | Reset external IFC latch | signal |
| 28 | NC | No connection | nc |
| 29 | /ATNO | Attention output | signal |
| 30 | NC | No connection | nc |
| 31 | /CIC | Controller in charge | signal |
| 32 | TCI | Task complete interrupt | signal |
| 33 | SPI | Special interrupt output | signal |
| 34 | /EOI | End of message or identify | signal |
| 35 | OBFI | Output buffer full interrupt | signal |
| 36 | /IBFI | Input buffer flag interrupt | signal |
| 37 | /DAV | Data valid | signal |
| 38 | /REN | Remote enable | signal |
| 39 | COUNT | External event counter input | signal |
| 40 | VCC | Positive supply | power |

## TMS9914ANL / TMS9914AJL

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /ACCRQ | DMA access request | signal |
| 2 | /ACCGR | DMA access granted | signal |
| 3 | /CE | Chip enable | signal |
| 4 | /WE | Write enable | signal |
| 5 | DBIN | Processor read indication | signal |
| 6 | RS0 | Register select bit 0 | signal |
| 7 | RS1 | Register select bit 1 | signal |
| 8 | RS2 | Register select bit 2 | signal |
| 9 | /INT | Interrupt request | signal |
| 10 | D7 | Data bit 7 | data |
| 11 | D6 | Data bit 6 | data |
| 12 | D5 | Data bit 5 | data |
| 13 | D4 | Data bit 4 | data |
| 14 | D3 | Data bit 3 | data |
| 15 | D2 | Data bit 2 | data |
| 16 | D1 | Data bit 1 | data |
| 17 | D0 | Data bit 0 | data |
| 18 | Φ | Controller clock input | signal |
| 19 | /RESET | Reset, active low | signal |
| 20 | VSS | Ground | ground |
| 21 | TE | Talk direction enable | signal |
| 22 | REN | Remote enable | signal |
| 23 | IFC | GPIB interface clear | signal |
| 24 | NDAC | Data not yet accepted | signal |
| 25 | NRFD | Not ready for data | signal |
| 26 | DAV | Data valid | signal |
| 27 | EOI | End of message or identify | signal |
| 28 | ATN | GPIB attention | signal |
| 29 | SRQ | Service request | signal |
| 30 | /CONT | Controller in charge | signal |
| 31 | DIO8 | IEEE-488 data line 8 | data |
| 32 | DIO7 | IEEE-488 data line 7 | data |
| 33 | DIO6 | IEEE-488 data line 6 | data |
| 34 | DIO5 | IEEE-488 data line 5 | data |
| 35 | DIO4 | IEEE-488 data line 4 | data |
| 36 | DIO3 | IEEE-488 data line 3 | data |
| 37 | DIO2 | IEEE-488 data line 2 | data |
| 38 | DIO1 | IEEE-488 data line 1 | data |
| 39 | TR | Instrument trigger output | signal |
| 40 | VCC | Positive supply | power |

## Key data

- type — IEEE-488 interface and controller
- interface — GPIB · IEEE-488
