# Apple II / II Plus · Peripheral Slot

Card connector of the Apple II. In the slot view the computer front is on the left, with pin 1 opposite pin 50.

Drawing reference — Slot, mating face. The opposite face mirrors these positions. SYNC and COLORREF are slot 7 signals. Slot 0 has no IOSEL. Later IIe and IIgs boards reassign some contacts.

## Evidence

W. Gayler, The Apple II Circuit Description, fig. 6-17 · Apple II Slot Pinouts

- <https://www.applefritter.com/files/2023/10/26/W.%20Gayler%20-%20The%20Apple%20II%20Circuit%20Description.pdf>
- <https://apple2online.com/wp-content/uploads/Apple-II-Slot-Pinouts.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /IOSEL | Slot ROM address select | signal |
| 2 | A0 | Address bit 0 | data |
| 3 | A1 | Address bit 1 | data |
| 4 | A2 | Address bit 2 | data |
| 5 | A3 | Address bit 3 | data |
| 6 | A4 | Address bit 4 | data |
| 7 | A5 | Address bit 5 | data |
| 8 | A6 | Address bit 6 | data |
| 9 | A7 | Address bit 7 | data |
| 10 | A8 | Address bit 8 | data |
| 11 | A9 | Address bit 9 | data |
| 12 | A10 | Address bit 10 | data |
| 13 | A11 | Address bit 11 | data |
| 14 | A12 | Address bit 12 | data |
| 15 | A13 | Address bit 13 | data |
| 16 | A14 | Address bit 14 | data |
| 17 | A15 | Address bit 15 | data |
| 18 | R/W | Read high, write low | signal |
| 19 | SYNC | Video sync, slot 7 only | signal |
| 20 | /IOSTRB | Expansion ROM access | signal |
| 21 | RDY | Ready for data transfer | signal |
| 22 | /DMA | Request control of the bus | signal |
| 23 | /INTOUT | Interrupt priority chain | signal |
| 24 | /DMAOUT | DMA priority chain | signal |
| 25 | +5V | +5 V supply | power |
| 26 | GND | Ground | ground |
| 27 | /DMAIN | DMA priority chain | signal |
| 28 | /INTIN | Interrupt priority chain | signal |
| 29 | /NMI | Non-maskable interrupt | signal |
| 30 | /IRQ | Interrupt request, active low | signal |
| 31 | /RES | Reset, active low | signal |
| 32 | /INH | Inhibit motherboard ROM | signal |
| 33 | -12V | −12 V supply | power |
| 34 | -5V | −5 V bias supply | power |
| 35 | COLORREF | Colour reference, slot 7 only | signal |
| 36 | 7M | Master clock divided by two | signal |
| 37 | Q3 | Asymmetric timing signal | signal |
| 38 | φ1 | Clock phase | signal |
| 39 | USER1 | Disable internal address decoding | signal |
| 40 | φ0 | Clock input | signal |
| 41 | /DEVSEL | Slot I/O device select | signal |
| 42 | D7 | Data bit 7 | data |
| 43 | D6 | Data bit 6 | data |
| 44 | D5 | Data bit 5 | data |
| 45 | D4 | Data bit 4 | data |
| 46 | D3 | Data bit 3 | data |
| 47 | D2 | Data bit 2 | data |
| 48 | D1 | Data bit 1 | data |
| 49 | D0 | Data bit 0 | data |
| 50 | +12V | +12 V supply | power |

## Key data

- type — 2 × 25 · 2.54 mm
- interface — 6502 · I/O
