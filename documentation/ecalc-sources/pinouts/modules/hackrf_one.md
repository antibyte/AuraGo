# Great Scott Gadgets · HackRF One

External ports of the half-duplex SDR with the antenna at the left. Clock out is closer to USB than clock in.

Component side, oriented as described. The two clock ports use a 10 MHz reference. CLKIN expects a 3.3 V square wave. Only P4 is the antenna port.

## Evidence

Great Scott Gadgets, HackRF One specifications, external clock interface and PCB P2/P4/P16

- <https://hackrf.readthedocs.io/en/latest/hackrf_one.html>
- <https://hackrf.readthedocs.io/en/latest/external_clock_interface.html>
- <https://raw.githubusercontent.com/greatscottgadgets/hackrf/main/hardware/hackrf-one/hackrf-one.kicad_pcb>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| P4 | ANT | Half-duplex RF input or output, SMA socket | signal |
| USB | MICRO-B | Micro-USB 2.0 data and power | data |
| P2 | CLKOUT | 10 MHz clock output for synchronisation | signal |
| P16 | CLKIN | External 10 MHz clock input | signal |

## Key data

- type — HackRF One
- interface — SMA / USB 2.0
