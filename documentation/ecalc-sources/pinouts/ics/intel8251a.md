# Intel 8251A USART (DIP-28)

Programmable synchronous or asynchronous serial controller with a parallel CPU port.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. CLK is the internal reference. Supply independent baud clocks at /TXC and /RXC. Use a line driver for RS-232 levels.

## Evidence

Intel 8251A data sheet 205222-003, figure 2

- <https://media.digikey.com/pdf/Data%20Sheets/Rochester%20PDFs/8251A.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | D2 | Data bit 2 | data |
| 2 | D3 | Data bit 3 | data |
| 3 | RXD | Serial receive data | data |
| 4 | GND | Ground | ground |
| 5 | D4 | Data bit 4 | data |
| 6 | D5 | Data bit 5 | data |
| 7 | D6 | Data bit 6 | data |
| 8 | D7 | Data bit 7 | data |
| 9 | /TXC | Transmitter clock | signal |
| 10 | /WR | Write strobe, active low | signal |
| 11 | /CS | Chip select, active low | signal |
| 12 | C/D | Command or data select | signal |
| 13 | /RD | Read strobe, active low | signal |
| 14 | RXRDY | Receive data available | signal |
| 15 | TXRDY | Ready for next transmit byte | signal |
| 16 | SYNDET/BD | Synchronization or break detect | signal |
| 17 | /CTS | Clear to send | signal |
| 18 | TXEMPTY | Transmitter empty | signal |
| 19 | TXD | Serial transmit data | data |
| 20 | CLK | System clock | signal |
| 21 | RESET | Reset input | signal |
| 22 | /DSR | Data set ready | signal |
| 23 | /RTS | Request to send | signal |
| 24 | /DTR | Data terminal ready | signal |
| 25 | /RXC | Receiver clock | signal |
| 26 | VCC | Positive supply | power |
| 27 | D0 | Data bit 0 | data |
| 28 | D1 | Data bit 1 | data |

## Key data

- type — Serial interface
- interface — USART
