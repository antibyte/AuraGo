# NEC V20 / V30 (µPD70108 / µPD70116, DIP-40)

CMOS upgrade CPUs with an 8-bit external bus on the V20 and a 16-bit bus on the V30. Each also has a large-system bus mode.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Use the actual chip and bus mode. NEC specifies ground for IC at pin 1. Pin 34 is LBS0 on V20 and the upper byte enable on V30.

## Evidence

NEC 16-bit V-Series Microprocessor Data Book, µPD70108 and µPD70116, 40-pin plastic DIP

- <https://bitsavers.trailing-edge.com/components/nec/_dataBooks/1990_NEC_16-bit_V-Series_Microprocessor_Data_Book.pdf>

## V20 · S

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | IC | Internally connected, tie to ground | ground |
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
| 18 | INT | Interrupt request | signal |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /POLL | Wait instruction test input | signal |
| 24 | /INTAK | Interrupt acknowledge, active low | signal |
| 25 | ASTB | Address latch strobe | signal |
| 26 | /BUFEN | Enable external data transceiver | signal |
| 27 | BUFR/W | Buffer direction, read low and write high | signal |
| 28 | IO/M | I/O or memory access | signal |
| 29 | /WR | Write strobe, active low | signal |
| 30 | HLDAK | Bus hold acknowledge | signal |
| 31 | HLDRQ | Bus hold request | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | S/LG | Small or large system mode | signal |
| 34 | LBS0 | Status of the bus cycle | signal |
| 35 | A19/PS3 | Address bit 19 or status PS3 | data |
| 36 | A18/PS2 | Address bit 18 or status PS2 | data |
| 37 | A17/PS1 | Address bit 17 or status PS1 | data |
| 38 | A16/PS0 | Address bit 16 or status PS0 | data |
| 39 | A15 | Address bit 15 | data |
| 40 | VDD | Positive supply | power |

## V20 · LG

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | IC | Internally connected, tie to ground | ground |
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
| 18 | INT | Interrupt request | signal |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /POLL | Wait instruction test input | signal |
| 24 | QS1 | Instruction queue status bit 1 | signal |
| 25 | QS0 | Instruction queue status bit 0 | signal |
| 26 | /BS0 | Bus cycle status | signal |
| 27 | /BS1 | Bus cycle status | signal |
| 28 | /BS2 | Bus cycle status | signal |
| 29 | /BUSLOCK | Lock the system bus | signal |
| 30 | /RQ/AK1 | Bus request and acknowledge 1 | signal |
| 31 | /RQ/AK0 | Bus request and acknowledge 0 | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | S/LG | Small or large system mode | signal |
| 34 | LBS0 | Status of the bus cycle | signal |
| 35 | A19/PS3 | Address bit 19 or status PS3 | data |
| 36 | A18/PS2 | Address bit 18 or status PS2 | data |
| 37 | A17/PS1 | Address bit 17 or status PS1 | data |
| 38 | A16/PS0 | Address bit 16 or status PS0 | data |
| 39 | A15 | Address bit 15 | data |
| 40 | VDD | Positive supply | power |

## V30 · S

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | IC | Internally connected, tie to ground | ground |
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
| 18 | INT | Interrupt request | signal |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /POLL | Wait instruction test input | signal |
| 24 | /INTAK | Interrupt acknowledge, active low | signal |
| 25 | ASTB | Address latch strobe | signal |
| 26 | /BUFEN | Enable external data transceiver | signal |
| 27 | BUFR/W | Buffer direction, read low and write high | signal |
| 28 | IO/M | I/O or memory access | signal |
| 29 | /WR | Write strobe, active low | signal |
| 30 | HLDAK | Bus hold acknowledge | signal |
| 31 | HLDRQ | Bus hold request | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | S/LG | Small or large system mode | signal |
| 34 | /UBE | Upper byte enable | signal |
| 35 | A19/PS3 | Address bit 19 or status PS3 | data |
| 36 | A18/PS2 | Address bit 18 or status PS2 | data |
| 37 | A17/PS1 | Address bit 17 or status PS1 | data |
| 38 | A16/PS0 | Address bit 16 or status PS0 | data |
| 39 | AD15 | Multiplexed address and data bit 15 | data |
| 40 | VDD | Positive supply | power |

## V30 · LG

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | IC | Internally connected, tie to ground | ground |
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
| 18 | INT | Interrupt request | signal |
| 19 | CLK | System clock | signal |
| 20 | GND | Ground | ground |
| 21 | RESET | Reset input | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /POLL | Wait instruction test input | signal |
| 24 | QS1 | Instruction queue status bit 1 | signal |
| 25 | QS0 | Instruction queue status bit 0 | signal |
| 26 | /BS0 | Bus cycle status | signal |
| 27 | /BS1 | Bus cycle status | signal |
| 28 | /BS2 | Bus cycle status | signal |
| 29 | /BUSLOCK | Lock the system bus | signal |
| 30 | /RQ/AK1 | Bus request and acknowledge 1 | signal |
| 31 | /RQ/AK0 | Bus request and acknowledge 0 | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | S/LG | Small or large system mode | signal |
| 34 | /UBE | Upper byte enable | signal |
| 35 | A19/PS3 | Address bit 19 or status PS3 | data |
| 36 | A18/PS2 | Address bit 18 or status PS2 | data |
| 37 | A17/PS1 | Address bit 17 or status PS1 | data |
| 38 | A16/PS0 | Address bit 16 or status PS0 | data |
| 39 | AD15 | Multiplexed address and data bit 15 | data |
| 40 | VDD | Positive supply | power |

## Key data

- type — 16-bit processor
- interface — V Series
