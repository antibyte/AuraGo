# Intel 8086 / 8088 (DIP-40)

The 8086 multiplexes all 16 data lines with the address bus. The 8088 of the original IBM PC multiplexes only AD0 to AD7.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Select the chip and bus mode first. Pin 33 high selects minimum mode, low selects maximum mode. Pin 28 has opposite polarity on the two CPUs in minimum mode.

## Evidence

Intel 8086 Family User’s Manual, 8086 pin configuration and table 4-1. Intel 8088 data sheet 231456-006, fig. 2

- <https://bitsavers.trailing-edge.com/components/intel/8086/9800722-03_The_8086_Family_Users_Manual_Oct79.pdf?pubDate=20261013>
- <https://www.ardent-tool.com/CPU/docs/Intel/808x/8088/datasheets/231456-006.pdf>

## 8086 · MIN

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
| 17 | NMI | Non-maskable interrupt | signal |
| 18 | INTR | Interrupt request | signal |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /TEST | Wait instruction test input | signal |
| 24 | /INTA | Interrupt acknowledge, active low | signal |
| 25 | ALE | Address latch strobe | signal |
| 26 | /DEN | Enable external data transceiver | signal |
| 27 | DT/R | Data transceiver direction | signal |
| 28 | M/IO | Memory high, I/O low | signal |
| 29 | /WR | Write strobe, active low | signal |
| 30 | HLDA | Bus hold acknowledge | signal |
| 31 | HOLD | Bus hold request | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | MN/MX | Minimum or maximum bus mode | signal |
| 34 | /BHE/S7 | Upper byte enable | signal |
| 35 | A19/S6 | Address bit 19 or status S6 | data |
| 36 | A18/S5 | Address bit 18 or status S5 | data |
| 37 | A17/S4 | Address bit 17 or status S4 | data |
| 38 | A16/S3 | Address bit 16 or status S3 | data |
| 39 | AD15 | Multiplexed address and data bit 15 | data |
| 40 | VCC | Positive supply | power |

## 8086 · MAX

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
| 17 | NMI | Non-maskable interrupt | signal |
| 18 | INTR | Interrupt request | signal |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /TEST | Wait instruction test input | signal |
| 24 | QS1 | Instruction queue status bit 1 | signal |
| 25 | QS0 | Instruction queue status bit 0 | signal |
| 26 | /S0 | Bus status bit 0 | signal |
| 27 | /S1 | Bus status bit 1 | signal |
| 28 | /S2 | Bus status bit 2 | signal |
| 29 | /LOCK | Lock the bus against other masters | signal |
| 30 | /RQ/GT1 | Bus request and grant 1 | signal |
| 31 | /RQ/GT0 | Bus request and grant 0 | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | MN/MX | Minimum or maximum bus mode | signal |
| 34 | /BHE/S7 | Upper byte enable | signal |
| 35 | A19/S6 | Address bit 19 or status S6 | data |
| 36 | A18/S5 | Address bit 18 or status S5 | data |
| 37 | A17/S4 | Address bit 17 or status S4 | data |
| 38 | A16/S3 | Address bit 16 or status S3 | data |
| 39 | AD15 | Multiplexed address and data bit 15 | data |
| 40 | VCC | Positive supply | power |

## 8088 · MIN

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | A14 | Address bit 14 | data |
| 3 | A13 | Address bit 13 | data |
| 4 | A12 | Address bit 12 | data |
| 5 | A11 | Address bit 11 | data |
| 6 | A10 | Address bit 10 | data |
| 7 | A9 | Address bit 9 | data |
| 8 | A8 | Address bit 8 | data |
| 9 | AD7 | Multiplexed address and data bit 7 | data |
| 10 | AD6 | Multiplexed address and data bit 6 | data |
| 11 | AD5 | Multiplexed address and data bit 5 | data |
| 12 | AD4 | Multiplexed address and data bit 4 | data |
| 13 | AD3 | Multiplexed address and data bit 3 | data |
| 14 | AD2 | Multiplexed address and data bit 2 | data |
| 15 | AD1 | Multiplexed address and data bit 1 | data |
| 16 | AD0 | Multiplexed address and data bit 0 | data |
| 17 | NMI | Non-maskable interrupt | signal |
| 18 | INTR | Interrupt request | signal |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /TEST | Wait instruction test input | signal |
| 24 | /INTA | Interrupt acknowledge, active low | signal |
| 25 | ALE | Address latch strobe | signal |
| 26 | /DEN | Enable external data transceiver | signal |
| 27 | DT/R | Data transceiver direction | signal |
| 28 | IO/M | I/O high, memory low | signal |
| 29 | /WR | Write strobe, active low | signal |
| 30 | HLDA | Bus hold acknowledge | signal |
| 31 | HOLD | Bus hold request | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | MN/MX | Minimum or maximum bus mode | signal |
| 34 | /SS0 | Status of the bus cycle | signal |
| 35 | A19/S6 | Address bit 19 or status S6 | data |
| 36 | A18/S5 | Address bit 18 or status S5 | data |
| 37 | A17/S4 | Address bit 17 or status S4 | data |
| 38 | A16/S3 | Address bit 16 or status S3 | data |
| 39 | A15 | Address bit 15 | data |
| 40 | VCC | Positive supply | power |

## 8088 · MAX

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | A14 | Address bit 14 | data |
| 3 | A13 | Address bit 13 | data |
| 4 | A12 | Address bit 12 | data |
| 5 | A11 | Address bit 11 | data |
| 6 | A10 | Address bit 10 | data |
| 7 | A9 | Address bit 9 | data |
| 8 | A8 | Address bit 8 | data |
| 9 | AD7 | Multiplexed address and data bit 7 | data |
| 10 | AD6 | Multiplexed address and data bit 6 | data |
| 11 | AD5 | Multiplexed address and data bit 5 | data |
| 12 | AD4 | Multiplexed address and data bit 4 | data |
| 13 | AD3 | Multiplexed address and data bit 3 | data |
| 14 | AD2 | Multiplexed address and data bit 2 | data |
| 15 | AD1 | Multiplexed address and data bit 1 | data |
| 16 | AD0 | Multiplexed address and data bit 0 | data |
| 17 | NMI | Non-maskable interrupt | signal |
| 18 | INTR | Interrupt request | signal |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /TEST | Wait instruction test input | signal |
| 24 | QS1 | Instruction queue status bit 1 | signal |
| 25 | QS0 | Instruction queue status bit 0 | signal |
| 26 | /S0 | Bus status bit 0 | signal |
| 27 | /S1 | Bus status bit 1 | signal |
| 28 | /S2 | Bus status bit 2 | signal |
| 29 | /LOCK | Lock the bus against other masters | signal |
| 30 | /RQ/GT1 | Bus request and grant 1 | signal |
| 31 | /RQ/GT0 | Bus request and grant 0 | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | MN/MX | Minimum or maximum bus mode | signal |
| 34 | /SS0 | Status of the bus cycle | signal |
| 35 | A19/S6 | Address bit 19 or status S6 | data |
| 36 | A18/S5 | Address bit 18 or status S5 | data |
| 37 | A17/S4 | Address bit 17 or status S4 | data |
| 38 | A16/S3 | Address bit 16 or status S3 | data |
| 39 | A15 | Address bit 15 | data |
| 40 | VCC | Positive supply | power |

## Key data

- type — 16-bit processor
- interface — x86
