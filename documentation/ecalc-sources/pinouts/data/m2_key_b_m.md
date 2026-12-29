# M.2 NGFF · Key B / Key M

Two separate platform sockets. The upper pair of rows is Key B, the lower pair Key M. Prefixes B and M identify sockets. Odd numbers are on top, even numbers below. The gaps are mechanical keys.

Drawing reference — Host slots. The opposite face mirrors these positions. Host signal names follow revision 4.0. Key B omits positions 12–19 and Key M omits 59–66. Actual bus support and optional pins depend on both platform and card.

## Evidence

PCI-SIG PCI Express M.2 Specification rev. 4.0 v1.0, Tables 5-6 and 5-8 pp. 219, 222 · rev. 1.0 Fig. 51, top-mount layout

- <https://samoinstitute.mn/uploads/assets/file/4104ce0f-b3d3-4a94-b738-5ea6a1f5d704.pdf>
- <https://myriad.splitkb.com/assets/pdf/m2_spec.pdf>
- <https://www.atpinc.com/events/blog/m.2-connector-guide-for-SSDs>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| B1 | CONFIG_3 | Module configuration strap | signal |
| B2 | 3V3 | 3.3 V supply | power |
| B3 | GND | Ground | ground |
| B4 | 3V3 | 3.3 V supply | power |
| B5 | GND | Ground | ground |
| B6 | FULL_CARD_POWER_OFF# | Switch off the entire card, active low | signal |
| B7 | USB_D+ | USB positive data line | data |
| B8 | W_DISABLE1# | Disable radio, active low | signal |
| B9 | USB_D- | USB negative data line | data |
| B10 | GPIO9/DAS/DSS/LED1# | Activity, staggered spin-up or status LED | io |
| B11 | GND | Ground | ground |
| B20 | GPIO5 | Digital I/O 5 | io |
| B21 | CONFIG_0 | Module configuration strap | signal |
| B22 | GPIO6 | Digital I/O 6 | io |
| B23 | GPIO11 | Digital I/O 11 | io |
| B24 | GPIO7 | Digital I/O 7 | io |
| B25 | DPR | Dynamic power reduction request | signal |
| B26 | GPIO10 | Digital I/O 10 | io |
| B27 | GND | Ground | ground |
| B28 | PLA_S2#/GPIO8 | Power-loss acknowledgement | signal |
| B29 | PERn1/USB_RX-/SSIC- | PCIe lane 1, host RX− | data |
| B30 | UIM_RESET | Subscriber card reset | signal |
| B31 | PERp1/USB_RX+/SSIC+ | PCIe lane 1, host RX+ | data |
| B32 | UIM_CLK | Subscriber card clock | signal |
| B33 | GND | Ground | ground |
| B34 | UIM_DATA | Subscriber card data | data |
| B35 | PETn1/USB_TX-/SSIC- | PCIe lane 1, host TX− | data |
| B36 | UIM_PWR | Subscriber card supply | power |
| B37 | PETp1/USB_TX+/SSIC+ | PCIe lane 1, host TX+ | data |
| B38 | DEVSLP | SATA device sleep | signal |
| B39 | GND | Ground | ground |
| B40 | GPIO0/SMB_CLK | Digital I/O 0 | io |
| B41 | PERn0/SATA-B+ | PCIe lane 0, host RX− | data |
| B42 | GPIO1/SMB_DATA | Digital I/O 1 | io |
| B43 | PERp0/SATA-B- | PCIe lane 0, host RX+ | data |
| B44 | GPIO2/ALERT# | Digital I/O 2 | io |
| B45 | GND | Ground | ground |
| B46 | GPIO3 | Digital I/O 3 | io |
| B47 | PETn0/SATA-A- | PCIe lane 0, host TX− | data |
| B48 | GPIO4 | Digital I/O 4 | io |
| B49 | PETp0/SATA-A+ | PCIe lane 0, host TX+ | data |
| B50 | PERST# | PCI Express reset, active low | signal |
| B51 | GND | Ground | ground |
| B52 | CLKREQ# | Reference clock request, active low | signal |
| B53 | REFCLKn | Negative PCI Express reference clock | signal |
| B54 | PEWAKE# | PCI Express wake request | signal |
| B55 | REFCLKp | Positive PCI Express reference clock | signal |
| B56 | NC | No connection | nc |
| B57 | GND | Ground | ground |
| B58 | NC | No connection | nc |
| B59 | ANTCTL0 | Antenna control 0 | signal |
| B60 | COEX3 | Radio coexistence signalling | io |
| B61 | ANTCTL1 | Antenna control 1 | signal |
| B62 | COEX_TXD | Radio coexistence signalling | io |
| B63 | ANTCTL2 | Antenna control 2 | signal |
| B64 | COEX_RXD | Radio coexistence signalling | io |
| B65 | ANTCTL3 | Antenna control 3 | signal |
| B66 | SIM_DETECT | SIM presence detection | signal |
| B67 | RESET# | Reset, active low | signal |
| B68 | SUSCLK | Low-frequency suspend clock | signal |
| B69 | CONFIG_1 | Module configuration strap | signal |
| B70 | 3V3/VBAT | Platform supply or battery rail as specified for the module | power |
| B71 | GND | Ground | ground |
| B72 | 3V3/VBAT | Platform supply or battery rail as specified for the module | power |
| B73 | VIO_CFG/GND | I/O voltage identification or ground | signal |
| B74 | 3V3/VBAT | Platform supply or battery rail as specified for the module | power |
| B75 | CONFIG_2 | Module configuration strap | signal |
| M1 | GND | Ground | ground |
| M2 | 3V3 | 3.3 V supply | power |
| M3 | GND | Ground | ground |
| M4 | 3V3 | 3.3 V supply | power |
| M5 | PERn3 | PCIe lane 3, host RX− | data |
| M6 | PWRDIS/NC | Power disable | signal |
| M7 | PERp3 | PCIe lane 3, host RX+ | data |
| M8 | PLN#/NC | Power-loss notification | signal |
| M9 | GND | Ground | ground |
| M10 | DAS/DSS/LED1# | Activity, staggered spin-up or status LED | io |
| M11 | PETn3 | PCIe lane 3, host TX− | data |
| M12 | 3V3 | 3.3 V supply | power |
| M13 | PETp3 | PCIe lane 3, host TX+ | data |
| M14 | 3V3 | 3.3 V supply | power |
| M15 | GND | Ground | ground |
| M16 | 3V3 | 3.3 V supply | power |
| M17 | PERn2 | PCIe lane 2, host RX− | data |
| M18 | 3V3 | 3.3 V supply | power |
| M19 | PERp2 | PCIe lane 2, host RX+ | data |
| M20 | NC | No connection | nc |
| M21 | GND | Ground | ground |
| M22 | 1V8/NC | Optional 1.8 V I/O supply | power |
| M23 | PETn2 | PCIe lane 2, host TX− | data |
| M24 | NC | No connection | nc |
| M25 | PETp2 | PCIe lane 2, host TX+ | data |
| M26 | NC | No connection | nc |
| M27 | GND | Ground | ground |
| M28 | NC | No connection | nc |
| M29 | PERn1 | PCIe lane 1, host RX− | data |
| M30 | PLA_S3#/NC | Power-loss acknowledgement | signal |
| M31 | PERp1 | PCIe lane 1, host RX+ | data |
| M32 | NC/USB_GND | No connection | nc |
| M33 | GND | Ground | ground |
| M34 | USB_D+/NC | USB positive data line | data |
| M35 | PETn1 | PCIe lane 1, host TX− | data |
| M36 | USB_D-/NC | USB negative data line | data |
| M37 | PETp1 | PCIe lane 1, host TX+ | data |
| M38 | DEVSLP/USB_GND | SATA device sleep | signal |
| M39 | GND | Ground | ground |
| M40 | SMB_CLK | System Management Bus clock | signal |
| M41 | PERn0/SATA-B+ | PCIe lane 0, host RX− | data |
| M42 | SMB_DATA | System Management Bus data | data |
| M43 | PERp0/SATA-B- | PCIe lane 0, host RX+ | data |
| M44 | ALERT# | System Management Bus alert | signal |
| M45 | GND | Ground | ground |
| M46 | NC | No connection | nc |
| M47 | PETn0/SATA-A- | PCIe lane 0, host TX− | data |
| M48 | NC | No connection | nc |
| M49 | PETp0/SATA-A+ | PCIe lane 0, host TX+ | data |
| M50 | PERST# | PCI Express reset, active low | signal |
| M51 | GND | Ground | ground |
| M52 | CLKREQ# | Reference clock request, active low | signal |
| M53 | REFCLKn | Negative PCI Express reference clock | signal |
| M54 | PEWAKE# | PCI Express wake request | signal |
| M55 | REFCLKp | Positive PCI Express reference clock | signal |
| M56 | NC | No connection | nc |
| M57 | GND | Ground | ground |
| M58 | NC | No connection | nc |
| M67 | NC | No connection | nc |
| M68 | SUSCLK | Low-frequency suspend clock | signal |
| M69 | PEDET | Interface detection, ground for SATA and open for PCIe | signal |
| M70 | 3V3 | 3.3 V supply | power |
| M71 | GND | Ground | ground |
| M72 | 3V3 | 3.3 V supply | power |
| M73 | VIO_CFG/GND | I/O voltage identification or ground | signal |
| M74 | 3V3 | 3.3 V supply | power |
| M75 | GND | Ground | ground |

## Key data

- type — Socket 2 / Socket 3 · 0.5 mm
- interface — PCIe / SATA / USB
