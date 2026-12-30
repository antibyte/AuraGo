# EPROM 2716 / 2732 / 2764 / 27128

The Intel 2716 stores 2 KB and uses a single 5 V supply for reading. Eleven address lines select a byte, and a quartz window allows UV erasure.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The TI TMS2716 has a different multi-supply layout. Identify the manufacturer and suffix first. Never infer the programming voltage from the pin count.

## Evidence

Checked 2026-12-30. Intel 2716, 2732A, 2764 and 27128A data sheets plus TI 1984 and 1989 MOS Memory Data Books, device-specific diagrams.

- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1978_Intel_Component_Data_Catalog.pdf#page=236>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=432>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=430>
- <https://bitsavers.trailing-edge.com/components/ti/_dataBooks/1984_TI_MOS_Memory_Data_Book.pdf#page=237>
- <https://bitsavers.trailing-edge.com/components/ti/_dataBooks/1984_TI_MOS_Memory_Data_Book.pdf#page=238>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=436>
- <https://iw.y-ic.com/datasheet/b1/MC2732A-25.pdf#page=1>
- <https://deramp.com/downloads/mfe_archive/050-Component%20Specifications/Intel/Memory%20Components/Intel%202732A%20Newer.pdf#page=1>
- <https://bitsavers.trailing-edge.com/components/ti/_dataBooks/1984_TI_MOS_Memory_Data_Book.pdf#page=243>
- <https://bitsavers.trailing-edge.com/components/ti/_dataBooks/1989_TI_MOS_Memory_Data_Book.pdf#page=317>

## Pin-compatible positions

- D2716 / C2716 — CERDIP-24 / CDIP-24
- TMS2716JL — CDIP-24. The early TI TMS2716 stores 2 KB using three supply rails. Its A10 input is pin 20. Read supplies are +12 V at 19, −5 V at 21 and +5 V at 24. This chip cannot replace a single-supply Intel 2716 directly.
- D2732 / D2732A — CERDIP-24. The 2732 stores 4 KB in 24 pins. Pin 21 carries A11 and pin 20 combines output enable with the programming supply. Check the suffix and the programming algorithm before applying VPP. The read layout alone does not identify a programmer setting.
- TMS2732AJL / TMS27C32J / TMS27C32N — CDIP-24 / DIP-24. The 2732 stores 4 KB in 24 pins. Pin 21 carries A11 and pin 20 combines output enable with the programming supply. Check the suffix and the programming algorithm before applying VPP. The read layout alone does not identify a programmer setting.

## D2716 / C2716

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A7 | Address bit 7 | data |
| 2 | A6 | Address bit 6 | data |
| 3 | A5 | Address bit 5 | data |
| 4 | A4 | Address bit 4 | data |
| 5 | A3 | Address bit 3 | data |
| 6 | A2 | Address bit 2 | data |
| 7 | A1 | Address bit 1 | data |
| 8 | A0 | Address bit 0 | data |
| 9 | O0 | EPROM data output 0 | data |
| 10 | O1 | EPROM data output 1 | data |
| 11 | O2 | EPROM data output 2 | data |
| 12 | GND | Ground | ground |
| 13 | O3 | EPROM data output 3 | data |
| 14 | O4 | EPROM data output 4 | data |
| 15 | O5 | EPROM data output 5 | data |
| 16 | O6 | EPROM data output 6 | data |
| 17 | O7 | EPROM data output 7 | data |
| 18 | /CE-PGM | Chip select or program pulse | signal |
| 19 | A10 | Address bit 10 | data |
| 20 | /OE | Output enable, active low | signal |
| 21 | VPP | Programming supply | power |
| 22 | A9 | Address bit 9 | data |
| 23 | A8 | Address bit 8 | data |
| 24 | VCC | Positive supply | power |

## TMS2716JL

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A7 | Address bit 7 | data |
| 2 | A6 | Address bit 6 | data |
| 3 | A5 | Address bit 5 | data |
| 4 | A4 | Address bit 4 | data |
| 5 | A3 | Address bit 3 | data |
| 6 | A2 | Address bit 2 | data |
| 7 | A1 | Address bit 1 | data |
| 8 | A0 | Address bit 0 | data |
| 9 | Q1 | EPROM data output 1 | data |
| 10 | Q2 | EPROM data output 2 | data |
| 11 | Q3 | EPROM data output 3 | data |
| 12 | VSS | Ground | ground |
| 13 | Q4 | EPROM data output 4 | data |
| 14 | Q5 | EPROM data output 5 | data |
| 15 | Q6 | EPROM data output 6 | data |
| 16 | Q7 | EPROM data output 7 | data |
| 17 | Q8 | EPROM data output 8 | data |
| 18 | /S-PGM | Chip select or program pulse | signal |
| 19 | VDD | TI TMS2716 read supply +12 V | power |
| 20 | A10 | Address bit 10 | data |
| 21 | VBB | TI TMS2716 bias −5 V | power |
| 22 | A9 | Address bit 9 | data |
| 23 | A8 | Address bit 8 | data |
| 24 | VCC-PE | +5 V read supply or programming enable | power |

## D2732 / D2732A

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A7 | Address bit 7 | data |
| 2 | A6 | Address bit 6 | data |
| 3 | A5 | Address bit 5 | data |
| 4 | A4 | Address bit 4 | data |
| 5 | A3 | Address bit 3 | data |
| 6 | A2 | Address bit 2 | data |
| 7 | A1 | Address bit 1 | data |
| 8 | A0 | Address bit 0 | data |
| 9 | O0 | EPROM data output 0 | data |
| 10 | O1 | EPROM data output 1 | data |
| 11 | O2 | EPROM data output 2 | data |
| 12 | GND | Ground | ground |
| 13 | O3 | EPROM data output 3 | data |
| 14 | O4 | EPROM data output 4 | data |
| 15 | O5 | EPROM data output 5 | data |
| 16 | O6 | EPROM data output 6 | data |
| 17 | O7 | EPROM data output 7 | data |
| 18 | /CE | Chip enable, active low | signal |
| 19 | A10 | Address bit 10 | data |
| 20 | /OE-VPP | Output enable or programming supply | signal |
| 21 | A11 | Address bit 11 | data |
| 22 | A9 | Address bit 9 | data |
| 23 | A8 | Address bit 8 | data |
| 24 | VCC | Positive supply | power |

## TMS2732AJL / TMS27C32J / TMS27C32N

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A7 | Address bit 7 | data |
| 2 | A6 | Address bit 6 | data |
| 3 | A5 | Address bit 5 | data |
| 4 | A4 | Address bit 4 | data |
| 5 | A3 | Address bit 3 | data |
| 6 | A2 | Address bit 2 | data |
| 7 | A1 | Address bit 1 | data |
| 8 | A0 | Address bit 0 | data |
| 9 | Q1 | EPROM data output 1 | data |
| 10 | Q2 | EPROM data output 2 | data |
| 11 | Q3 | EPROM data output 3 | data |
| 12 | GND | Ground | ground |
| 13 | Q4 | EPROM data output 4 | data |
| 14 | Q5 | EPROM data output 5 | data |
| 15 | Q6 | EPROM data output 6 | data |
| 16 | Q7 | EPROM data output 7 | data |
| 17 | Q8 | EPROM data output 8 | data |
| 18 | /E | Chip enable, active low | signal |
| 19 | A10 | Address bit 10 | data |
| 20 | /G-VPP | Output enable or programming supply | signal |
| 21 | A11 | Address bit 11 | data |
| 22 | A9 | Address bit 9 | data |
| 23 | A8 | Address bit 8 | data |
| 24 | VCC | Positive supply | power |

## Key data

- type — 2–16 KB parallel EPROMs
- interface — EPROM · 8-bit
