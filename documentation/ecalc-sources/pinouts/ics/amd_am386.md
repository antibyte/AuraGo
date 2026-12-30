# AMD Am386 / Am486

The 40 MHz Am386DXL brings a 32-bit data bus to late 386 systems. Eight locations on the ceramic package have no signal connection.

Drawing reference — Top view. The opposite face mirrors these positions. Top view with A1 at the upper left. The PQFP-132 has the same contact count and a different numbering scheme. Do not copy PGA coordinates onto a flat package.

## Evidence

Checked 2026-12-30. AMD, Am386DXL (15484), Am386SX/SXL/SXLV (21020) and Enhanced Am486 (19225C), pin designations and mechanical drawings.

- <https://www.ardent-tool.com/CPU/docs/AMD/386/386DX/15484a.pdf#page=6>
- <https://www.ardent-tool.com/CPU/docs/AMD/386/386DX/15484a.pdf#page=5>
- <https://www.ardent-tool.com/CPU/docs/AMD/386/386DX/15484a.pdf#page=11>

The grid uses the component side with row A at the top. An empty cell has no pin. The opposite view mirrors the grid horizontally.

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| A1 | VCC | Positive supply | power |
| A2 | VSS | Ground | ground |
| A3 | A3 | Address bit 3 | data |
| A4 | NC | No connection | nc |
| A5 | VCC | Positive supply | power |
| A6 | VSS | Ground | ground |
| A7 | VCC | Positive supply | power |
| A8 | /ERROR | Coprocessor exception, active low | signal |
| A9 | VSS | Ground | ground |
| A10 | VCC | Positive supply | power |
| A11 | D/C | Data high, control low | signal |
| A12 | M/IO | High for memory, low for I/O | signal |
| A13 | /BE3 | Byte lane 3 enable, active low | signal |
| A14 | VCC | Positive supply | power |
| B1 | VSS | Ground | ground |
| B2 | A5 | Address bit 5 | data |
| B3 | A4 | Address bit 4 | data |
| B4 | NC | No connection | nc |
| B5 | VSS | Ground | ground |
| B6 | NC | No connection | nc |
| B7 | INTR | Maskable interrupt request | signal |
| B8 | NMI | Non-maskable interrupt | signal |
| B9 | /BUSY | Coprocessor busy, active low | signal |
| B10 | W/R | Write high, read low | signal |
| B11 | VSS | Ground | ground |
| B12 | NC | No connection | nc |
| B13 | /BE2 | Byte lane 2 enable, active low | signal |
| B14 | VSS | Ground | ground |
| C1 | A8 | Address bit 8 | data |
| C2 | A7 | Address bit 7 | data |
| C3 | A6 | Address bit 6 | data |
| C4 | A2 | Address bit 2 | data |
| C5 | VCC | Positive supply | power |
| C6 | NC | No connection | nc |
| C7 | NC | No connection | nc |
| C8 | PEREQ | Coprocessor operand request | signal |
| C9 | RESET | Hardware reset, active high | signal |
| C10 | /LOCK | Lock bus for atomic operation | signal |
| C11 | VSS | Ground | ground |
| C12 | VCC | Positive supply | power |
| C13 | /BE1 | Byte lane 1 enable, active low | signal |
| C14 | /BS16 | Force 16-bit bus width | signal |
| D1 | A11 | Address bit 11 | data |
| D2 | A10 | Address bit 10 | data |
| D3 | A9 | Address bit 9 | data |
| D12 | VCC | Positive supply | power |
| D13 | /NA | Request the next address | signal |
| D14 | HOLD | Request the local bus | signal |
| E1 | A14 | Address bit 14 | data |
| E2 | A13 | Address bit 13 | data |
| E3 | A12 | Address bit 12 | data |
| E12 | /BE0 | Byte lane 0 enable, active low | signal |
| E13 | NC | No connection | nc |
| E14 | /ADS | Address strobe, active low | signal |
| F1 | A15 | Address bit 15 | data |
| F2 | VSS | Ground | ground |
| F3 | VSS | Ground | ground |
| F12 | CLK2 | Twice the processor clock | signal |
| F13 | NC | No connection | nc |
| F14 | VSS | Ground | ground |
| G1 | A16 | Address bit 16 | data |
| G2 | VCC | Positive supply | power |
| G3 | VCC | Positive supply | power |
| G12 | VCC | Positive supply | power |
| G13 | /READY | Bus transfer complete, active low | signal |
| G14 | VCC | Positive supply | power |
| H1 | A17 | Address bit 17 | data |
| H2 | A18 | Address bit 18 | data |
| H3 | A19 | Address bit 19 | data |
| H12 | D0 | Data bit 0 | data |
| H13 | D1 | Data bit 1 | data |
| H14 | D2 | Data bit 2 | data |
| J1 | A20 | Address bit 20 | data |
| J2 | VSS | Ground | ground |
| J3 | VSS | Ground | ground |
| J12 | VSS | Ground | ground |
| J13 | VSS | Ground | ground |
| J14 | D3 | Data bit 3 | data |
| K1 | A21 | Address bit 21 | data |
| K2 | A22 | Address bit 22 | data |
| K3 | A25 | Address bit 25 | data |
| K12 | D7 | Data bit 7 | data |
| K13 | D5 | Data bit 5 | data |
| K14 | D4 | Data bit 4 | data |
| L1 | A23 | Address bit 23 | data |
| L2 | A24 | Address bit 24 | data |
| L3 | A28 | Address bit 28 | data |
| L12 | VCC | Positive supply | power |
| L13 | D8 | Data bit 8 | data |
| L14 | D6 | Data bit 6 | data |
| M1 | A26 | Address bit 26 | data |
| M2 | A29 | Address bit 29 | data |
| M3 | VCC | Positive supply | power |
| M4 | VSS | Ground | ground |
| M5 | D31 | Data bit 31 | data |
| M6 | D28 | Data bit 28 | data |
| M7 | VCC | Positive supply | power |
| M8 | VSS | Ground | ground |
| M9 | D20 | Data bit 20 | data |
| M10 | VSS | Ground | ground |
| M11 | D15 | Data bit 15 | data |
| M12 | D10 | Data bit 10 | data |
| M13 | VCC | Positive supply | power |
| M14 | HLDA | Local bus granted | signal |
| N1 | A27 | Address bit 27 | data |
| N2 | A31 | Address bit 31 | data |
| N3 | VSS | Ground | ground |
| N4 | VCC | Positive supply | power |
| N5 | D27 | Data bit 27 | data |
| N6 | D25 | Data bit 25 | data |
| N7 | VCC | Positive supply | power |
| N8 | D23 | Data bit 23 | data |
| N9 | D21 | Data bit 21 | data |
| N10 | D17 | Data bit 17 | data |
| N11 | D16 | Data bit 16 | data |
| N12 | D12 | Data bit 12 | data |
| N13 | D11 | Data bit 11 | data |
| N14 | D9 | Data bit 9 | data |
| P1 | A30 | Address bit 30 | data |
| P2 | VCC | Positive supply | power |
| P3 | D30 | Data bit 30 | data |
| P4 | D29 | Data bit 29 | data |
| P5 | D26 | Data bit 26 | data |
| P6 | VSS | Ground | ground |
| P7 | D24 | Data bit 24 | data |
| P8 | VCC | Positive supply | power |
| P9 | D22 | Data bit 22 | data |
| P10 | D19 | Data bit 19 | data |
| P11 | D18 | Data bit 18 | data |
| P12 | D14 | Data bit 14 | data |
| P13 | D13 | Data bit 13 | data |
| P14 | VSS | Ground | ground |

## Key data

- type — x86 microprocessors
- interface — Am386 · Am486
