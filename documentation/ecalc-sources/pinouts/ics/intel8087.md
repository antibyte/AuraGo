# Intel 8087 / 80287 (DIP-40)

The 8087 follows the bus of the 8086 or 8088. The 80287 uses a dedicated interface to the 80286.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Select the exact type before applying power. The 8087 has VCC at 40, the 80287 at 9. The sockets are electrically incompatible.

## Evidence

Intel 8087 205835-007 and Intel iAPX 286/20 80287 data sheet, figure 2 in each

- <https://www.ardent-tool.com/CPU/docs/Intel/808x/8087/datasheets/205835-007.pdf>
- <https://ardent-tool.com/CPU/docs/Intel/286/manuals/210760-001.pdf>

## 8087

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | AD14 | Multiplexed address and data bit 14 | data |
| 3 | AD13 | Multiplexed address and data bit 13 | data |
| 4 | AD12 | Multiplexed address and data bit 12 | data |
| 5 | AD11 | Multiplexed address and data bit 11 | data |
| 6 | AD10 | Multiplexed address and data bit 10 | data |
| 7 | AD9 | Multiplexed address and data bit 9 | data |
| 8 | AD8 | Multiplexed address and data bit 8 | data |
| 9 | AD7 | Multiplexed address and data bit 7 | data |
| 10 | AD6 | Multiplexed address and data bit 6 | data |
| 11 | AD5 | Multiplexed address and data bit 5 | data |
| 12 | AD4 | Multiplexed address and data bit 4 | data |
| 13 | AD3 | Multiplexed address and data bit 3 | data |
| 14 | AD2 | Multiplexed address and data bit 2 | data |
| 15 | AD1 | Multiplexed address and data bit 1 | data |
| 16 | AD0 | Multiplexed address and data bit 0 | data |
| 17 | NC | No connection | nc |
| 18 | NC | No connection | nc |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | BUSY | Busy indication | signal |
| 24 | QS1 | Instruction queue status bit 1 | signal |
| 25 | QS0 | Instruction queue status bit 0 | signal |
| 26 | /S0 | Bus status bit 0 | signal |
| 27 | /S1 | Bus status bit 1 | signal |
| 28 | /S2 | Bus status bit 2 | signal |
| 29 | NC | No connection | nc |
| 30 | NC | No connection | nc |
| 31 | /RQ/GT0 | Bus request and grant 0 | signal |
| 32 | INT | Interrupt request | signal |
| 33 | /RQ/GT1 | Bus request and grant 1 | signal |
| 34 | /BHE/S7 | Upper byte enable | signal |
| 35 | A19/S6 | Address bit 19 or status S6 | data |
| 36 | A18/S5 | Address bit 18 or status S5 | data |
| 37 | A17/S4 | Address bit 17 or status S4 | data |
| 38 | A16/S3 | Address bit 16 or status S3 | data |
| 39 | AD15 | Multiplexed address and data bit 15 | data |
| 40 | VCC | Positive supply | power |

## 80287

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /S1 | Bus status bit 1 | signal |
| 2 | /S0 | Bus status bit 0 | signal |
| 3 | COD/INTA | Code fetch or interrupt acknowledge | signal |
| 4 | NC | No connection | nc |
| 5 | D15 | Data bit 15 | data |
| 6 | D14 | Data bit 14 | data |
| 7 | D13 | Data bit 13 | data |
| 8 | D12 | Data bit 12 | data |
| 9 | VCC | Positive supply | power |
| 10 | VSS | Ground | ground |
| 11 | D11 | Data bit 11 | data |
| 12 | D10 | Data bit 10 | data |
| 13 | NC | No connection | nc |
| 14 | D9 | Data bit 9 | data |
| 15 | D8 | Data bit 8 | data |
| 16 | D7 | Data bit 7 | data |
| 17 | D6 | Data bit 6 | data |
| 18 | D5 | Data bit 5 | data |
| 19 | D4 | Data bit 4 | data |
| 20 | D3 | Data bit 3 | data |
| 21 | D2 | Data bit 2 | data |
| 22 | D1 | Data bit 1 | data |
| 23 | D0 | Data bit 0 | data |
| 24 | PEREQ | Processor extension request | signal |
| 25 | /BUSY | Busy indication | signal |
| 26 | /ERROR | Coprocessor error | signal |
| 27 | /NPRD | Read numeric processor | signal |
| 28 | /NPWR | Write to numeric processor | signal |
| 29 | CMD0 | Command bit 0 | signal |
| 30 | VSS | Ground | ground |
| 31 | CMD1 | Command bit 1 | signal |
| 32 | CLK | System clock | signal |
| 33 | NPS2 | Numeric processor select | signal |
| 34 | /NPS1 | Numeric processor select | signal |
| 35 | RESET | Reset input | signal |
| 36 | /PEACK | Processor extension acknowledge | signal |
| 37 | CLK286 | 80286 clock | signal |
| 38 | HLDA | Bus hold acknowledge | signal |
| 39 | CKM | Clock mode select | signal |
| 40 | /READY | Ready for data transfer, active low | signal |

## Key data

- type — Numeric coprocessor
- interface — x87
