# Realtek RTL8019AS

The RTL8019AS links an 8- or 16-bit ISA bus to 10 Mbit/s Ethernet. Its NE2000-compatible registers also suit microcontroller network adapters.

Drawing reference — Top view. The opposite face mirrors these positions. One rectangular QFP-100 is documented. Pins 45/46 and 59/58 are the transmit and receive pairs for twisted pair. The AUI interface has separate pins.

## Evidence

Checked 2026-12-30. Realtek, RTL8019AS specification, sections 3 and 4 and 100-lead QFP package drawing.

- <https://ftp1.digi.com/support/documentation/8019asds.pdf#page=5>
- <https://ftp1.digi.com/support/documentation/8019asds.pdf#page=6>
- <https://ftp1.digi.com/support/documentation/8019asds.pdf#page=7>
- <https://ftp1.digi.com/support/documentation/8019asds.pdf#page=8>
- <https://ftp1.digi.com/support/documentation/8019asds.pdf#page=50>
- <https://www.100y.com.tw/pdf_file/80-REALTEK-RTL8019AS.pdf#page=5>
- <https://resources.ampheo.com/static/datasheets/realtek/rtl8019as-lf-r.pdf#page=50>
- <https://resources.ampheo.com/static/datasheets/realtek/rtl8019as-lf-r.pdf#page=51>
- <https://resources.ampheo.com/static/datasheets/realtek/rtl8019as-lf-r.pdf#page=5>
- <https://resources.ampheo.com/static/datasheets/realtek/rtl8019as-lf-r.pdf#page=6>

The perimeter follows the pin numbers in the manufacturer’s top view. Count the contacts on each side before locating the first contact.

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | INT3/IRQ5 | ISA interrupt output INT3 | signal |
| 2 | INT2/IRQ4 | ISA interrupt output INT2 | signal |
| 3 | INT1/IRQ3 | ISA interrupt output INT1 | signal |
| 4 | INT0/IRQ2-9 | ISA interrupt output INT0 | signal |
| 5 | SA0 | ISA address bit 0 | data |
| 6 | VDD | Positive supply | power |
| 7 | SA1 | ISA address bit 1 | data |
| 8 | SA2 | ISA address bit 2 | data |
| 9 | SA3 | ISA address bit 3 | data |
| 10 | SA4 | ISA address bit 4 | data |
| 11 | SA5 | ISA address bit 5 | data |
| 12 | SA6 | ISA address bit 6 | data |
| 13 | SA7 | ISA address bit 7 | data |
| 14 | GND | Ground | ground |
| 15 | SA8 | ISA address bit 8 | data |
| 16 | SA9 | ISA address bit 9 | data |
| 17 | VDD | Positive supply | power |
| 18 | SA10 | ISA address bit 10 | data |
| 19 | SA11 | ISA address bit 11 | data |
| 20 | SA12 | ISA address bit 12 | data |
| 21 | SA13 | ISA address bit 13 | data |
| 22 | SA14 | ISA address bit 14 | data |
| 23 | SA15 | ISA address bit 15 | data |
| 24 | SA16 | ISA address bit 16 | data |
| 25 | SA17 | ISA address bit 17 | data |
| 26 | SA18 | ISA address bit 18 | data |
| 27 | SA19 | ISA address bit 19 | data |
| 28 | GND | Ground | ground |
| 29 | /IOR | Read I/O register, active low | signal |
| 30 | /IOW | Write I/O register, active low | signal |
| 31 | /SMEMR | ISA memory read, active low | signal |
| 32 | /SMEMW | ISA memory write, active low | signal |
| 33 | RSTDRV | ISA reset, active high | signal |
| 34 | AEN | ISA address enable | signal |
| 35 | IOCHRDY | ISA channel ready | signal |
| 36 | SD0 | ISA data bit 0 | data |
| 37 | SD1 | ISA data bit 1 | data |
| 38 | SD2 | ISA data bit 2 | data |
| 39 | SD3 | ISA data bit 3 | data |
| 40 | SD4 | ISA data bit 4 | data |
| 41 | SD5 | ISA data bit 5 | data |
| 42 | SD6 | ISA data bit 6 | data |
| 43 | SD7 | ISA data bit 7 | data |
| 44 | GND | Ground | ground |
| 45 | TPOUT+ | Twisted-pair transmit, positive | signal |
| 46 | TPOUT- | Twisted-pair transmit, negative | signal |
| 47 | VDD | Positive supply | power |
| 48 | TX- | AUI transmit, negative | signal |
| 49 | TX+ | AUI transmit, positive | signal |
| 50 | X1 | Crystal oscillator input | signal |
| 51 | X2 | Crystal oscillator output | signal |
| 52 | GND | Ground | ground |
| 53 | CD- | AUI collision detect, negative | signal |
| 54 | CD+ | AUI collision detect, positive | signal |
| 55 | RX- | AUI receive, negative | signal |
| 56 | RX+ | AUI receive, positive | signal |
| 57 | VDD | Positive supply | power |
| 58 | TPIN- | Twisted-pair receive, negative | signal |
| 59 | TPIN+ | Twisted-pair receive, positive | signal |
| 60 | LEDBNC | Coax interface indicator | signal |
| 61 | LED0/COL/LINK | Collision or link indicator | signal |
| 62 | LED1/RX/CRS | Reception or carrier indicator | signal |
| 63 | LED2/TX | Transmit indicator | signal |
| 64 | AUI | Detect external AUI transceiver | signal |
| 65 | JP | Select jumper mode | signal |
| 66 | BA21/PNP | Boot ROM address 21 or Plug and Play mode | data |
| 67 | BA20/BS0 | Boot ROM address 20 or ROM configuration | data |
| 68 | BA19/BS1 | Boot ROM address 19 or ROM configuration | data |
| 69 | BA18/BS2 | Boot ROM address 18 or ROM configuration | data |
| 70 | VDD | Positive supply | power |
| 71 | BA17/BS3 | Boot ROM address 17 or ROM configuration | data |
| 72 | BA16/BS4 | Boot ROM address 16 or ROM configuration | data |
| 73 | BA15 | Boot ROM address 15 | data |
| 74 | BA14/PL0 | Boot ROM address 14 or media select 0 | data |
| 75 | /BCS | Boot ROM chip select, active low | signal |
| 76 | EECS | Serial EEPROM chip select | signal |
| 77 | BD7/PL1/EEDO | ROM data 7, media select or EEPROM data out | data |
| 78 | BD6/IRQS0/EEDI | ROM data 6, IRQ select or EEPROM data in | data |
| 79 | BD5/IRQS1/EESK | ROM data 5, IRQ select or EEPROM clock | data |
| 80 | BD4/IRQS2 | ROM data 4 or interrupt selection | data |
| 81 | BD3/IOS0 | ROM data 3 or I/O base address select | data |
| 82 | BD2/IOS1 | ROM data 2 or I/O base address select | data |
| 83 | GND | Ground | ground |
| 84 | BD1/IOS2 | ROM data 1 or I/O base address select | data |
| 85 | BD0/IOS3 | ROM data 0 or I/O base address select | data |
| 86 | GND | Ground | ground |
| 87 | SD15 | ISA data bit 15 | data |
| 88 | SD14 | ISA data bit 14 | data |
| 89 | VDD | Positive supply | power |
| 90 | SD13 | ISA data bit 13 | data |
| 91 | SD12 | ISA data bit 12 | data |
| 92 | SD11 | ISA data bit 11 | data |
| 93 | SD10 | ISA data bit 10 | data |
| 94 | SD9 | ISA data bit 9 | data |
| 95 | SD8 | ISA data bit 8 | data |
| 96 | /IOCS16-SLOT16 | 16-bit transfer or slot width detection | signal |
| 97 | INT7/IRQ15 | ISA interrupt output INT7 | signal |
| 98 | INT6/IRQ12 | ISA interrupt output INT6 | signal |
| 99 | INT5/IRQ11 | ISA interrupt output INT5 | signal |
| 100 | INT4/IRQ10 | ISA interrupt output INT4 | signal |

## Key data

- type — ISA Ethernet controller
- interface — ISA · NE2000 · 10BASE-T
