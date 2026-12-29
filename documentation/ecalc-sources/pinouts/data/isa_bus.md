# IBM PC · ISA 8 / 16 bit

PC expansion slot viewed from above with the bracket end at the left. A/B form the 62-contact section and C/D extend it to 16 bits.

Drawing reference — Slot, mating face. The opposite face mirrors these positions. The map follows an AT-compatible system. Earlier XT cards use only A/B and may assign signals such as B8 differently.

## Evidence

IBM PC 300 Technical Information Manual, Appendix A, fig. 4, table 39

- <https://www.ibmfiles.com/ibmfiles/pc300/65xx_technical_information.pdf>
- <https://www.huinck.net/connectors/co_ISA_Tech.html>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| A1 | /IOCHCK | I/O channel error | signal |
| A2 | SD7 | System data bit 7 | data |
| A3 | SD6 | System data bit 6 | data |
| A4 | SD5 | System data bit 5 | data |
| A5 | SD4 | System data bit 4 | data |
| A6 | SD3 | System data bit 3 | data |
| A7 | SD2 | System data bit 2 | data |
| A8 | SD1 | System data bit 1 | data |
| A9 | SD0 | System data bit 0 | data |
| A10 | IOCHRDY | Channel ready | signal |
| A11 | AEN | DMA address enable | signal |
| A12 | SA19 | System address bit 19 | data |
| A13 | SA18 | System address bit 18 | data |
| A14 | SA17 | System address bit 17 | data |
| A15 | SA16 | System address bit 16 | data |
| A16 | SA15 | System address bit 15 | data |
| A17 | SA14 | System address bit 14 | data |
| A18 | SA13 | System address bit 13 | data |
| A19 | SA12 | System address bit 12 | data |
| A20 | SA11 | System address bit 11 | data |
| A21 | SA10 | System address bit 10 | data |
| A22 | SA9 | System address bit 9 | data |
| A23 | SA8 | System address bit 8 | data |
| A24 | SA7 | System address bit 7 | data |
| A25 | SA6 | System address bit 6 | data |
| A26 | SA5 | System address bit 5 | data |
| A27 | SA4 | System address bit 4 | data |
| A28 | SA3 | System address bit 3 | data |
| A29 | SA2 | System address bit 2 | data |
| A30 | SA1 | System address bit 1 | data |
| A31 | SA0 | System address bit 0 | data |
| B1 | GND | Ground | ground |
| B2 | RESET_DRV | System reset to card | signal |
| B3 | +5V | +5 V supply | power |
| B4 | IRQ2/9 | Cascaded interrupt request | signal |
| B5 | -5V | −5 V bias supply | power |
| B6 | DRQ2 | DMA request 2 | signal |
| B7 | -12V | −12 V supply | power |
| B8 | /0WS | Request zero wait states | signal |
| B9 | +12V | +12 V supply | power |
| B10 | GND | Ground | ground |
| B11 | /SMEMW | Memory transfer below 1 MiB | signal |
| B12 | /SMEMR | Memory transfer below 1 MiB | signal |
| B13 | /IOW | I/O write | signal |
| B14 | /IOR | I/O read | signal |
| B15 | /DACK3 | DMA acknowledge 3 | signal |
| B16 | DRQ3 | DMA request 3 | signal |
| B17 | /DACK1 | DMA acknowledge 1 | signal |
| B18 | DRQ1 | DMA request 1 | signal |
| B19 | /REFRESH | Memory refresh strobe | signal |
| B20 | CLK | System clock | signal |
| B21 | IRQ7 | Interrupt request 7 | signal |
| B22 | IRQ6 | Interrupt request 6 | signal |
| B23 | IRQ5 | Interrupt request 5 | signal |
| B24 | IRQ4 | Interrupt request 4 | signal |
| B25 | IRQ3 | Interrupt request 3 | signal |
| B26 | /DACK2 | DMA acknowledge 2 | signal |
| B27 | TC | DMA terminal count | signal |
| B28 | BALE | Bus address latch enable | signal |
| B29 | +5V | +5 V supply | power |
| B30 | OSC | Reference oscillator | signal |
| B31 | GND | Ground | ground |
| C1 | /SBHE | Upper byte lane enabled | signal |
| C2 | LA23 | Unlatched address bit 23 | data |
| C3 | LA22 | Unlatched address bit 22 | data |
| C4 | LA21 | Unlatched address bit 21 | data |
| C5 | LA20 | Unlatched address bit 20 | data |
| C6 | LA19 | Unlatched address bit 19 | data |
| C7 | LA18 | Unlatched address bit 18 | data |
| C8 | LA17 | Unlatched address bit 17 | data |
| C9 | /MEMR | Memory read | signal |
| C10 | /MEMW | Memory write | signal |
| C11 | SD8 | System data bit 8 | data |
| C12 | SD9 | System data bit 9 | data |
| C13 | SD10 | System data bit 10 | data |
| C14 | SD11 | System data bit 11 | data |
| C15 | SD12 | System data bit 12 | data |
| C16 | SD13 | System data bit 13 | data |
| C17 | SD14 | System data bit 14 | data |
| C18 | SD15 | System data bit 15 | data |
| D1 | /MEMCS16 | 16-bit memory responder | signal |
| D2 | /IOCS16 | 16-bit I/O responder | signal |
| D3 | IRQ10 | Interrupt request 10 | signal |
| D4 | IRQ11 | Interrupt request 11 | signal |
| D5 | IRQ12 | Interrupt request 12 | signal |
| D6 | IRQ15 | Interrupt request 15 | signal |
| D7 | IRQ14 | Interrupt request 14 | signal |
| D8 | /DACK0 | DMA acknowledge 0 | signal |
| D9 | DRQ0 | DMA request 0 | signal |
| D10 | /DACK5 | DMA acknowledge 5 | signal |
| D11 | DRQ5 | DMA request 5 | signal |
| D12 | /DACK6 | DMA acknowledge 6 | signal |
| D13 | DRQ6 | DMA request 6 | signal |
| D14 | /DACK7 | DMA acknowledge 7 | signal |
| D15 | DRQ7 | DMA request 7 | signal |
| D16 | +5V | +5 V supply | power |
| D17 | /MASTER | Bus master request | signal |
| D18 | GND | Ground | ground |

## Key data

- type — 2 × (31 + 18) · 2.54 mm
- interface — ISA / AT
