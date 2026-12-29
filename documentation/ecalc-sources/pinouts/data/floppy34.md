# PC Floppy · IDC-34

PC floppy controller header before the cable twist. The ribbon stripe is on the pin 1 side.

Drawing reference — Device header. The opposite face mirrors these positions. The twist reverses conductors 10–16. Pin 5 is unused on this board. Drive-side select and ready signals depend on jumpers.

## Evidence

IEI IMB-Q354 User Manual, table 3-8, FDD1 · TEAC FD-235HF, table 1-2

- <https://files.icp-deutschland.de/produkte/K130191/web/IMB-Q354-Manual-v1.20.pdf>
- <https://retro.timb.us/Documents/FDD/Teac%20FD-235HF%20Specification.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | /DENSEL | Drive density select | signal |
| 3 | GND | Ground | ground |
| 4 | NC | No connection | nc |
| 5 | NC | No connection | nc |
| 6 | NC | No connection | nc |
| 7 | GND | Ground | ground |
| 8 | /INDEX | Index pulse per revolution | signal |
| 9 | GND | Ground | ground |
| 10 | /MOTA | Drive motor enable | signal |
| 11 | GND | Ground | ground |
| 12 | /DSB | Drive select | signal |
| 13 | GND | Ground | ground |
| 14 | /DSA | Drive select | signal |
| 15 | GND | Ground | ground |
| 16 | /MOTB | Drive motor enable | signal |
| 17 | GND | Ground | ground |
| 18 | /DIR | Head movement direction | signal |
| 19 | GND | Ground | ground |
| 20 | /STEP | Head step pulse | signal |
| 21 | GND | Ground | ground |
| 22 | /WDATA | Data to write | data |
| 23 | GND | Ground | ground |
| 24 | /WGATE | Write gate | signal |
| 25 | GND | Ground | ground |
| 26 | /TRK0 | Head at track zero | signal |
| 27 | GND | Ground | ground |
| 28 | /WPROT | Disk write protected | signal |
| 29 | GND | Ground | ground |
| 30 | /RDATA | Recovered data from disk | data |
| 31 | GND | Ground | ground |
| 32 | /SIDE1 | Select head 1 | signal |
| 33 | GND | Ground | ground |
| 34 | /DCHG | Medium changed | signal |

## Key data

- type — 2 × 17 · 2.54 mm
- interface — PC FDC
