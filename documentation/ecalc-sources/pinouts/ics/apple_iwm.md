# Apple IWM · Integrated Woz Machine

The IWM integrates the Disk II controller logic used in Apple II computers and early Macintosh machines. The low four address lines operate internal switches.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Phase outputs alternate between opposite ends of the package. Trace both drive enables and distinguish the Q3 timing input from FCLK. The later SWIM is a separate controller.

## Evidence

Checked 2026-12-30. Apple Computer, Integrated Woz Machine device specification, packaging, pin assignments and soft switches. The iFixit Macintosh 128K teardown identifies the Simtek 344-0041-A. The UniDisk 3.5 schematic identifies IC105 as 344-0041-B.

- <https://mirrors.apple2.org.za/Apple%20II%20Documentation%20Project/Chips/IWM/Documentation/apple2_IWM_INFO_19840228.pdf#page=4>
- <https://mirrors.apple2.org.za/Apple%20II%20Documentation%20Project/Chips/IWM/Documentation/apple2_IWM_INFO_19840228.pdf#page=8>
- <https://mirrors.apple2.org.za/Apple%20II%20Documentation%20Project/Chips/IWM/Documentation/apple2_IWM_INFO_19840228.pdf#page=9>
- <https://ifixit-guide-pdfs.s3.amazonaws.com/pdf/ifixit/guide_21422_en.pdf#page=14>
- <https://www.applefritter.com/files/2025/04/01/Apple%20UniDisk%203.5_SCH.pdf#page=1>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | PHASE0 | Disk drive phase output 0 | signal |
| 2 | PHASE2 | Disk drive phase output 2 | signal |
| 3 | A0 | Switch select bit 0 | io |
| 4 | A1 | Switch select bit 1 | io |
| 5 | A2 | Switch select bit 2 | io |
| 6 | A3 | Switch select bit 3 | io |
| 7 | /DEV | Device select | signal |
| 8 | WRDATA | Write data to drive | data |
| 9 | /WRREQ | Request write operation | signal |
| 10 | D0 | Data bit 0 | data |
| 11 | D1 | Data bit 1 | data |
| 12 | D2 | Data bit 2 | data |
| 13 | D3 | Data bit 3 | data |
| 14 | GND | Ground | ground |
| 15 | D4 | Data bit 4 | data |
| 16 | D5 | Data bit 5 | data |
| 17 | D6 | Data bit 6 | data |
| 18 | D7 | Data bit 7 | data |
| 19 | /ENBL2 | Drive 2 enable | signal |
| 20 | /ENBL1 | Drive 1 enable | signal |
| 21 | SENSE | Drive status input | signal |
| 22 | RDDATA | Read data from drive | data |
| 23 | /RESET | Reset, active low | signal |
| 24 | FCLK | Fast controller clock | signal |
| 25 | Q3 | Host timing signal Q3 | signal |
| 26 | VCC | Positive supply | power |
| 27 | PHASE3 | Disk drive phase output 3 | signal |
| 28 | PHASE1 | Disk drive phase output 1 | signal |

## Key data

- type — Integrated floppy disk controller
- interface — Apple II · Macintosh
