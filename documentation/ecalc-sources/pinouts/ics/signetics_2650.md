# Signetics 2650 / 2650A / 2650B

The 2650A addresses 32 KB in four pages. SENSE and FLAG offer a one-bit input and output, useful on small trainer boards such as the Instructor 50.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The 2650 and 2650A have separate address and data enables. The 2650B changes pins 15 and 25. RESET is active high.

## Evidence

Checked 2026-12-30. Signetics, 2650 processor manual and 2650A/B processor data sheet, order codes and pin designations.

- <https://frank.pocnet.net/sheets/084/2/2650.pdf#page=1>
- <https://frank.pocnet.net/sheets/084/2/2650.pdf#page=2>
- <https://frank.pocnet.net/other/sos/Philips_2650/Philips_Elcoma_Signetics-Microprocessor-2650_1978-04.pdf#page=13>

## Pin-compatible positions

- 2650AN / 2650AI / 2650 — DIP-40 / CDIP-40
- 2650BN / 2650BI — DIP-40 / CDIP-40. The 2650B adds a last-cycle indicator and a single bus enable for systems sharing memory or peripherals. Pin 15 enables the buses. Pin 25 is now an output (CYLAST). Do not drive this line as on the 2650A.

## 2650AN / 2650AI / 2650

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | SENSE | Input sampled in upper status register | signal |
| 2 | ADR12 | Address bit 12 | data |
| 3 | ADR11 | Address bit 11 | data |
| 4 | ADR10 | Address bit 10 | data |
| 5 | ADR9 | Address bit 9 | data |
| 6 | ADR8 | Address bit 8 | data |
| 7 | ADR7 | Address bit 7 | data |
| 8 | ADR6 | Address bit 6 | data |
| 9 | ADR5 | Address bit 5 | data |
| 10 | ADR4 | Address bit 4 | data |
| 11 | ADR3 | Address bit 3 | data |
| 12 | ADR2 | Address bit 2 | data |
| 13 | ADR1 | Address bit 1 | data |
| 14 | ADR0 | Address bit 0 | data |
| 15 | /ADREN | Enable ADR0–ADR12, active low | signal |
| 16 | RESET | Reset to address zero, active high | signal |
| 17 | /INTREQ | Interrupt request, active low | signal |
| 18 | ADR14-D/C | Page bit 14 or I/O data/control | data |
| 19 | ADR13-E/NE | Page bit 13 or extended I/O | data |
| 20 | M/IO | High for memory, low for I/O | signal |
| 21 | GND | Ground | ground |
| 22 | WRP | Positive write pulse | signal |
| 23 | /R-W | Read low, write high | signal |
| 24 | OPREQ | External operation request | signal |
| 25 | /DBUSEN | Enable data bus, active low | signal |
| 26 | DBUS7 | Data bus bit 7 | data |
| 27 | DBUS6 | Data bus bit 6 | data |
| 28 | DBUS5 | Data bus bit 5 | data |
| 29 | DBUS4 | Data bus bit 4 | data |
| 30 | DBUS3 | Data bus bit 3 | data |
| 31 | DBUS2 | Data bus bit 2 | data |
| 32 | DBUS1 | Data bus bit 1 | data |
| 33 | DBUS0 | Data bus bit 0 | data |
| 34 | INTACK | Acknowledge interrupt vector | signal |
| 35 | RUN/WAIT | High while running, low when halted | signal |
| 36 | /OPACK | Acknowledge external operation | signal |
| 37 | /PAUSE | Suspend execution, active low | signal |
| 38 | CLOCK | Single-phase clock input | signal |
| 39 | VCC | Positive supply | power |
| 40 | FLAG | Output latch in upper status register | signal |

## 2650BN / 2650BI

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | SENSE | Input sampled in upper status register | signal |
| 2 | ADR12 | Address bit 12 | data |
| 3 | ADR11 | Address bit 11 | data |
| 4 | ADR10 | Address bit 10 | data |
| 5 | ADR9 | Address bit 9 | data |
| 6 | ADR8 | Address bit 8 | data |
| 7 | ADR7 | Address bit 7 | data |
| 8 | ADR6 | Address bit 6 | data |
| 9 | ADR5 | Address bit 5 | data |
| 10 | ADR4 | Address bit 4 | data |
| 11 | ADR3 | Address bit 3 | data |
| 12 | ADR2 | Address bit 2 | data |
| 13 | ADR1 | Address bit 1 | data |
| 14 | ADR0 | Address bit 0 | data |
| 15 | /BEN | Enable address, data and control buses | signal |
| 16 | RESET | Reset to address zero, active high | signal |
| 17 | /INTREQ | Interrupt request, active low | signal |
| 18 | ADR14-D/C | Page bit 14 or I/O data/control | data |
| 19 | ADR13-E/NE | Page bit 13 or extended I/O | data |
| 20 | M/IO | High for memory, low for I/O | signal |
| 21 | GND | Ground | ground |
| 22 | WRP | Positive write pulse | signal |
| 23 | /R-W | Read low, write high | signal |
| 24 | OPREQ | External operation request | signal |
| 25 | CYLAST | Last cycle of instruction, output | signal |
| 26 | DBUS7 | Data bus bit 7 | data |
| 27 | DBUS6 | Data bus bit 6 | data |
| 28 | DBUS5 | Data bus bit 5 | data |
| 29 | DBUS4 | Data bus bit 4 | data |
| 30 | DBUS3 | Data bus bit 3 | data |
| 31 | DBUS2 | Data bus bit 2 | data |
| 32 | DBUS1 | Data bus bit 1 | data |
| 33 | DBUS0 | Data bus bit 0 | data |
| 34 | INTACK | Acknowledge interrupt vector | signal |
| 35 | RUN/WAIT | High while running, low when halted | signal |
| 36 | /OPACK | Acknowledge external operation | signal |
| 37 | /PAUSE | Suspend execution, active low | signal |
| 38 | CLOCK | Single-phase clock input | signal |
| 39 | VCC | Positive supply | power |
| 40 | FLAG | Output latch in upper status register | signal |

## Key data

- type — 8-bit microprocessor
- interface — 2650 · Instructor 50
