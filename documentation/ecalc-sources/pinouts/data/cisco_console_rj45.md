# cisco_console_rj45 — Cisco Console (RJ45, DTE)

Cisco console port signals at the device, before the rollover cable.

Jack, latch recess down This table follows Cisco document 12223. RTS and CTS are unused for console flow control. A rollover cable reverses the order.

## References

- [Cisco 12223, RJ-45 Console and AUX Port Pinouts, Console Port (DTE)](https://www.cisco.com/c/en/us/support/docs/routers/7000-series-routers/12223-14.html)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | CTS | Clear to send | Sendefreigabe | signal |
| 2 | DTR | Data terminal ready | Endgerät bereit | signal |
| 3 | TXD | Data transmitted by the console port | Sendedaten des Konsolenports | data |
| 4 | GND | Ground | Masse | ground |
| 5 | GND | Ground | Masse | ground |
| 6 | RXD | Data received by the console port | Empfangsdaten des Konsolenports | data |
| 7 | DSR | Data set ready | Übertragungseinrichtung bereit | signal |
| 8 | RTS | Request to send | Sendeanforderung | signal |

## Key data

- type — Serial console
- interface — RS-232
