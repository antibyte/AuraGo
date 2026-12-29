# Intel 8085A / 8085AH (DIP-40)

Multiplexed 8-bit bus with ALE for an external address latch. SID and SOD are software-controlled serial lines.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Pins 3 and 36 have different reset roles. Pin 3 resets peripherals and pin 36 resets the CPU when pulled low.

## Evidence

Intel 8085AH data sheet 231718-001, figure 2

- <https://datasheet.octopart.com/D8085AH-Intel-datasheet-38168660.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | X1 | Oscillator input | signal |
| 2 | X2 | Oscillator output | signal |
| 3 | RESET_OUT | Reset output | signal |
| 4 | SOD | Serial data output | data |
| 5 | SID | Serial data input | data |
| 6 | TRAP | Non-maskable interrupt | signal |
| 7 | RST7.5 | Vectored interrupt input | signal |
| 8 | RST6.5 | Vectored interrupt input | signal |
| 9 | RST5.5 | Vectored interrupt input | signal |
| 10 | INTR | Interrupt request | signal |
| 11 | /INTA | Interrupt acknowledge, active low | signal |
| 12 | AD0 | Multiplexed address and data bit 0 | data |
| 13 | AD1 | Multiplexed address and data bit 1 | data |
| 14 | AD2 | Multiplexed address and data bit 2 | data |
| 15 | AD3 | Multiplexed address and data bit 3 | data |
| 16 | AD4 | Multiplexed address and data bit 4 | data |
| 17 | AD5 | Multiplexed address and data bit 5 | data |
| 18 | AD6 | Multiplexed address and data bit 6 | data |
| 19 | AD7 | Multiplexed address and data bit 7 | data |
| 20 | VSS | Ground | ground |
| 21 | A8 | Address bit 8 | data |
| 22 | A9 | Address bit 9 | data |
| 23 | A10 | Address bit 10 | data |
| 24 | A11 | Address bit 11 | data |
| 25 | A12 | Address bit 12 | data |
| 26 | A13 | Address bit 13 | data |
| 27 | A14 | Address bit 14 | data |
| 28 | A15 | Address bit 15 | data |
| 29 | S0 | Bus status bit 0 | signal |
| 30 | ALE | Address latch strobe | signal |
| 31 | /WR | Write strobe, active low | signal |
| 32 | /RD | Read strobe, active low | signal |
| 33 | S1 | Bus status bit 1 | signal |
| 34 | IO/M | I/O high, memory low | signal |
| 35 | READY | Ready for data transfer | signal |
| 36 | /RESET | Reset, active low | signal |
| 37 | CLKOUT | Clock output | signal |
| 38 | HLDA | Bus hold acknowledge | signal |
| 39 | HOLD | Bus hold request | signal |
| 40 | VCC | Positive supply | power |

## Key data

- type — 8-bit processor
- interface — MCS-85
