# PCI · 32 bit / 5 V

Conventional 32-bit PCI expansion connector. The diagram starts at the bracket and shows the 5 V signalling key.

Drawing reference — Slot, mating face. The opposite face mirrors these positions. Positions 50 and 51 on both sides are occupied by the key. A 3.3 V slot uses a different location. Check the voltage key before insertion.

## Evidence

PCI bus technical reference, 5 V 32-bit connector pin assignment · Intel 815E motherboard schematic

- <https://hamblen.ece.gatech.edu/489X/PCI_docs/pci.htm>
- <https://archive.espec.ws/files/815E_board_schematics.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| A1 | /TRST | Test port reset | signal |
| A2 | +12V | +12 V supply | power |
| A3 | TMS | JTAG mode select | signal |
| A4 | TDI | JTAG data input | data |
| A5 | +5V | +5 V supply | power |
| A6 | /INTA | PCI interrupt request | signal |
| A7 | /INTC | PCI interrupt request | signal |
| A8 | +5V | +5 V supply | power |
| A9 | RSVD | Reserved | nc |
| A10 | 5V_IO | 5 V signalling supply | power |
| A11 | RSVD | Reserved | nc |
| A12 | GND | Ground | ground |
| A13 | GND | Ground | ground |
| A14 | RSVD | Reserved | nc |
| A15 | /RST | Reset, active low | signal |
| A16 | 5V_IO | 5 V signalling supply | power |
| A17 | /GNT | PCI bus grant | signal |
| A18 | GND | Ground | ground |
| A19 | RSVD | Reserved | nc |
| A20 | AD30 | Multiplexed address and data bit 30 | data |
| A21 | 3V3 | 3.3 V supply | power |
| A22 | AD28 | Multiplexed address and data bit 28 | data |
| A23 | AD26 | Multiplexed address and data bit 26 | data |
| A24 | GND | Ground | ground |
| A25 | AD24 | Multiplexed address and data bit 24 | data |
| A26 | IDSEL | Configuration target select | signal |
| A27 | 3V3 | 3.3 V supply | power |
| A28 | AD22 | Multiplexed address and data bit 22 | data |
| A29 | AD20 | Multiplexed address and data bit 20 | data |
| A30 | GND | Ground | ground |
| A31 | AD18 | Multiplexed address and data bit 18 | data |
| A32 | AD16 | Multiplexed address and data bit 16 | data |
| A33 | 3V3 | 3.3 V supply | power |
| A34 | /FRAME | Start and duration of transaction | signal |
| A35 | GND | Ground | ground |
| A36 | /TRDY | Target ready | signal |
| A37 | GND | Ground | ground |
| A38 | /STOP | Target requests stop | signal |
| A39 | 3V3 | 3.3 V supply | power |
| A40 | SDONE | Cache snoop complete | signal |
| A41 | /SBO | Snoop backoff | signal |
| A42 | GND | Ground | ground |
| A43 | PAR | Address or data parity | data |
| A44 | AD15 | Multiplexed address and data bit 15 | data |
| A45 | 3V3 | 3.3 V supply | power |
| A46 | AD13 | Multiplexed address and data bit 13 | data |
| A47 | AD11 | Multiplexed address and data bit 11 | data |
| A48 | GND | Ground | ground |
| A49 | AD9 | Multiplexed address and data bit 9 | data |
| A52 | /C/BE0 | Bus command or byte enable | signal |
| A53 | 3V3 | 3.3 V supply | power |
| A54 | AD6 | Multiplexed address and data bit 6 | data |
| A55 | AD4 | Multiplexed address and data bit 4 | data |
| A56 | GND | Ground | ground |
| A57 | AD2 | Multiplexed address and data bit 2 | data |
| A58 | AD0 | Multiplexed address and data bit 0 | data |
| A59 | 5V_IO | 5 V signalling supply | power |
| A60 | /REQ64 | Width negotiation for 64-bit transfers | signal |
| A61 | +5V | +5 V supply | power |
| A62 | +5V | +5 V supply | power |
| B1 | -12V | −12 V supply | power |
| B2 | TCK | JTAG clock | signal |
| B3 | GND | Ground | ground |
| B4 | TDO | JTAG data output | data |
| B5 | +5V | +5 V supply | power |
| B6 | +5V | +5 V supply | power |
| B7 | /INTB | PCI interrupt request | signal |
| B8 | /INTD | PCI interrupt request | signal |
| B9 | /PRSNT1 | Card presence and power class | signal |
| B10 | RSVD | Reserved | nc |
| B11 | /PRSNT2 | Card presence and power class | signal |
| B12 | GND | Ground | ground |
| B13 | GND | Ground | ground |
| B14 | RSVD | Reserved | nc |
| B15 | GND | Ground | ground |
| B16 | CLK | System clock | signal |
| B17 | GND | Ground | ground |
| B18 | /REQ | PCI bus request | signal |
| B19 | 5V_IO | 5 V signalling supply | power |
| B20 | AD31 | Multiplexed address and data bit 31 | data |
| B21 | AD29 | Multiplexed address and data bit 29 | data |
| B22 | GND | Ground | ground |
| B23 | AD27 | Multiplexed address and data bit 27 | data |
| B24 | AD25 | Multiplexed address and data bit 25 | data |
| B25 | 3V3 | 3.3 V supply | power |
| B26 | /C/BE3 | Bus command or byte enable | signal |
| B27 | AD23 | Multiplexed address and data bit 23 | data |
| B28 | GND | Ground | ground |
| B29 | AD21 | Multiplexed address and data bit 21 | data |
| B30 | AD19 | Multiplexed address and data bit 19 | data |
| B31 | 3V3 | 3.3 V supply | power |
| B32 | AD17 | Multiplexed address and data bit 17 | data |
| B33 | /C/BE2 | Bus command or byte enable | signal |
| B34 | GND | Ground | ground |
| B35 | /IRDY | Initiator ready | signal |
| B36 | 3V3 | 3.3 V supply | power |
| B37 | /DEVSEL | Selected target response | signal |
| B38 | GND | Ground | ground |
| B39 | /LOCK | Lock the bus against other masters | signal |
| B40 | /PERR | Parity error | signal |
| B41 | 3V3 | 3.3 V supply | power |
| B42 | /SERR | System error | signal |
| B43 | 3V3 | 3.3 V supply | power |
| B44 | /C/BE1 | Bus command or byte enable | signal |
| B45 | AD14 | Multiplexed address and data bit 14 | data |
| B46 | GND | Ground | ground |
| B47 | AD12 | Multiplexed address and data bit 12 | data |
| B48 | AD10 | Multiplexed address and data bit 10 | data |
| B49 | GND | Ground | ground |
| B52 | AD8 | Multiplexed address and data bit 8 | data |
| B53 | AD7 | Multiplexed address and data bit 7 | data |
| B54 | 3V3 | 3.3 V supply | power |
| B55 | AD5 | Multiplexed address and data bit 5 | data |
| B56 | AD3 | Multiplexed address and data bit 3 | data |
| B57 | GND | Ground | ground |
| B58 | AD1 | Multiplexed address and data bit 1 | data |
| B59 | 5V_IO | 5 V signalling supply | power |
| B60 | /ACK64 | Width negotiation for 64-bit transfers | signal |
| B61 | +5V | +5 V supply | power |
| B62 | +5V | +5 V supply | power |

## Key data

- type — 2 × 62 · 1.27 mm
- interface — PCI 2.1 · 5 V
