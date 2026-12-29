# IDE / PATA · 40 positions

Parallel ATA connector for desktop hard disks and optical drives, with a separate power cable.

Drawing reference — Device header. The opposite face mirrors these positions. Position 20 has no pin on the keyed connector. The stripe on the ribbon marks pin 1. Pin 28 selects the device on cable-select systems.

## Evidence

Seagate ATA Interface Reference Manual, rev. C, fig. 1

- <https://sarah.speccy.cz/sarah/ATA_Interface_manual.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /RESET | Reset, active low | signal |
| 2 | GND | Ground | ground |
| 3 | DD7 | Drive data bit 7 | data |
| 4 | DD8 | Drive data bit 8 | data |
| 5 | DD6 | Drive data bit 6 | data |
| 6 | DD9 | Drive data bit 9 | data |
| 7 | DD5 | Drive data bit 5 | data |
| 8 | DD10 | Drive data bit 10 | data |
| 9 | DD4 | Drive data bit 4 | data |
| 10 | DD11 | Drive data bit 11 | data |
| 11 | DD3 | Drive data bit 3 | data |
| 12 | DD12 | Drive data bit 12 | data |
| 13 | DD2 | Drive data bit 2 | data |
| 14 | DD13 | Drive data bit 13 | data |
| 15 | DD1 | Drive data bit 1 | data |
| 16 | DD14 | Drive data bit 14 | data |
| 17 | DD0 | Drive data bit 0 | data |
| 18 | DD15 | Drive data bit 15 | data |
| 19 | GND | Ground | ground |
| 21 | DMARQ | DMA request | signal |
| 22 | GND | Ground | ground |
| 23 | /DIOW | Write to device | signal |
| 24 | GND | Ground | ground |
| 25 | /DIOR | Read from device | signal |
| 26 | GND | Ground | ground |
| 27 | IORDY | Device ready | signal |
| 28 | CSEL | Cable select or spindle synchronisation | signal |
| 29 | /DMACK | DMA acknowledge | signal |
| 30 | GND | Ground | ground |
| 31 | INTRQ | Device interrupt request | signal |
| 32 | /IOCS16 | 16-bit I/O responder | signal |
| 33 | DA1 | Register address bit 1 | data |
| 34 | /PDIAG | Diagnostics passed | signal |
| 35 | DA0 | Register address bit 0 | data |
| 36 | DA2 | Register address bit 2 | data |
| 37 | /CS1FX | Command register block | signal |
| 38 | /CS3FX | Control register block | signal |
| 39 | /DASP | Device active or second drive present | signal |
| 40 | GND | Ground | ground |

## Key data

- type — 2 × 20 · 2.54 mm
- interface — Parallel ATA
