# Atari ST DMA

The DMA chip buffers data between the 16-bit ST bus and the eight-bit floppy and hard disk interfaces. FDCS and HDCS select the controller path.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. CD0–CD7 form the controller bus. CA1 and CA2 are its address lines. Check the chip revision as well as the surrounding bus circuitry when tracing transfer faults.

## Evidence

Checked 2026-12-30. Atari ST Internals, fig. 1.2-4. Atari 1040STE service documentation, U300.

- <https://www.atarimania.com/documents/Atari-ST-Internals.pdf#page=26>
- <https://static1.squarespace.com/static/594040cc893fc090cfc35581/t/5d5faf02ff0be000016e06a8/1566551829577/1040STE_Service_Manual.pdf#page=8>
- <https://markfixesstuff.com/wp-content/uploads/2026/10/SAMS-Computerfacts-CSCS12-Atari-520ST.pdf#page=48>
- <https://www.chzsoft.de/site/hardware/new-atari-ste-bad-dma-investigation/>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | R/W | Read high, write low | signal |
| 2 | A1 | Address bit 1 | data |
| 3 | /FCS | Select DMA registers | signal |
| 4 | D0 | Data bit 0 | data |
| 5 | D1 | Data bit 1 | data |
| 6 | D2 | Data bit 2 | data |
| 7 | D3 | Data bit 3 | data |
| 8 | D4 | Data bit 4 | data |
| 9 | D5 | Data bit 5 | data |
| 10 | D6 | Data bit 6 | data |
| 11 | D7 | Data bit 7 | data |
| 12 | D8 | Data bit 8 | data |
| 13 | D9 | Data bit 9 | data |
| 14 | D10 | Data bit 10 | data |
| 15 | D11 | Data bit 11 | data |
| 16 | D12 | Data bit 12 | data |
| 17 | D13 | Data bit 13 | data |
| 18 | D14 | Data bit 14 | data |
| 19 | D15 | Data bit 15 | data |
| 20 | GND | Ground | ground |
| 21 | FDRQ | Floppy data request | signal |
| 22 | /FDCS | Floppy controller select | signal |
| 23 | HDRQ | Hard disk data request | signal |
| 24 | /HDCS | Hard disk select | signal |
| 25 | CR/W | Controller read or write | signal |
| 26 | CA1 | Controller address bit 1 | data |
| 27 | CA2 | Controller address bit 2 | data |
| 28 | GND | Ground | ground |
| 29 | CD7 | Controller data bit 7 | data |
| 30 | CD6 | Controller data bit 6 | data |
| 31 | CD5 | Controller data bit 5 | data |
| 32 | CD4 | Controller data bit 4 | data |
| 33 | CD3 | Controller data bit 3 | data |
| 34 | CD2 | Controller data bit 2 | data |
| 35 | CD1 | Controller data bit 1 | data |
| 36 | CD0 | Controller data bit 0 | data |
| 37 | /ACK | Acknowledge data transfer | signal |
| 38 | RDY | Ready for data transfer | signal |
| 39 | CLK | 8 MHz system clock | signal |
| 40 | VCC | Positive supply | power |

## Key data

- type — Direct memory access controller
- interface — Atari ST · ACSI · FDC
