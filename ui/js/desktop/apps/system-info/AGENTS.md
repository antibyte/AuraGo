# System Info

## Purpose

Show the live system values of the AuraGo host.

## Ownership

- Files in `ui/js/desktop/apps/`: `system-info.js`. Styles in `ui/css/`: `desktop-app-system-info.css`.

## Local Contracts

### Texts and formats

- The System Info app reuses `hours_minutes` and `minutes`, and uses
  `desktop.system_info_uptime_days_hours_minutes` when days are present.
  Sysmon stays without minutes in the days/hours form.
- System Info network totals use `desktop.system_info_network_io` with
  `{{sent}}` and `{{recv}}`. Do not hardcode English `up / down`.
- System Info history-chart dataset labels reuse `desktop.system_info_cpu`,
  `desktop.system_info_memory`, and `desktop.system_info_disk`. Gauge
  dataset labels use `desktop.system_info_used` and
  `desktop.system_info_free`. Do not hardcode English CPU/Memory/Disk or
  Used/Free there. Leave Chart legend and tooltip off.
- System Info memory, disk, and network sizes use `desktop.bytes`,
  `desktop.kib`, `desktop.mib`, `desktop.gib`, and `desktop.tib`. Do not
  hardcode `B`/`KiB`/`MiB`/`GiB`/`TiB` there. Leave File Manager and
  OpenSCAD byte formatters unchanged.

### App theme bridge

- System Info gauge and chart accents may stay.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopSystemInfoGaugeI18n`

## Child DOX Index

None.
