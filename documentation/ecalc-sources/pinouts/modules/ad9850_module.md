# AD9850 · DDS module HC-SR08

Blue AD9850 carrier with the comparator trim at the top and the oscillator can at the bottom. L and R count down each side.

Component side, oriented as described. ZOUT is the analogue pair. QOUT is the comparator pair. The serial data input shares D7 on this board.

## Evidence

HC-SR08 DDS module manual · AD9850 annotated carrier drawing · Analog Devices AD9850

- <https://www.electronicoscaldas.com/datasheet/HC-SR08.pdf>
- <https://static1.squarespace.com/static/54db885de4b0da00562b30c7/t/5529f736e4b026cc27b77047/1428813622244/DDS_AD9850.pdf>
- <https://datasheet.octopart.com/AD9850BRSZ-Analog-Devices-datasheet-67141070.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| L1 | GND | Ground | ground |
| L2 | D7 | Data bit 7 | data |
| L3 | D6 | Data bit 6 | data |
| L4 | D5 | Data bit 5 | data |
| L5 | D4 | Data bit 4 | data |
| L6 | D3 | Data bit 3 | data |
| L7 | D2 | Data bit 2 | data |
| L8 | D1 | Data bit 1 | data |
| L9 | D0 | Data bit 0 | data |
| L10 | VCC | Positive supply | power |
| R1 | ZOUT2 | Filtered DDS analogue output | signal |
| R2 | ZOUT1 | Filtered DDS analogue output | signal |
| R3 | QOUT2 | Comparator square-wave output | signal |
| R4 | QOUT1 | Comparator square-wave output | signal |
| R5 | GND | Ground | ground |
| R6 | RESET | Reset input | signal |
| R7 | DATA | Serial tuning data on D7 | data |
| R8 | FQ_UD | Apply buffered frequency word | signal |
| R9 | W_CLK | DDS word load clock | signal |
| R10 | VCC | Positive supply | power |

## Key data

- type — 2 × 10 · 125 MHz
- interface — DDS · Serial / parallel
