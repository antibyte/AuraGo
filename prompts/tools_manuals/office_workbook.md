# office_workbook

Use `office_workbook` for agent-safe spreadsheet work inside AuraGo's virtual desktop workspace. It reads and writes `.xlsx`, `.xlsm`, and `.csv` through AuraGo's Go Office backend; XLSX persistence uses Excelize behind a structured workbook JSON model.

The tool requires `tools.office_workbook.enabled`, `virtual_desktop.enabled`, and `virtual_desktop.allow_agent_control`. Paths are jailed to `virtual_desktop.workspace_dir`; do not expose secrets in spreadsheet contents unless the user explicitly asked for that data.

If `tools.office_workbook.readonly` is enabled, only `read` and `evaluate_formula` are allowed. `write`, `set_cell`, `set_range`, `export`, and `insert_image` are blocked.

A2A peers may only read or evaluate formulas, regardless of write grants. Legacy writes cannot preserve `.xltx` or `.xltm` templates and are rejected; read them or export a separate simplified CSV copy instead.

The workbook preservation check also applies to existing Excel files without an
extension. Use Tabellen or a separate simplified export for complex workbooks.

## Operations

- `read`: use `path`; returns `entry`, `workbook`, and `office_version`.
- `write`: use `path` and `workbook` shaped as `{sheets:[{name, rows:[[ {value, formula} ]]}]}`. Use JSON numbers for quantities (`{"value":365.25}`) and strings for text or codes (`{"value":"0017"}`). Send the object directly or as a single JSON string. Readback keeps a text `value` and marks numbers with `numeric: true`.
- Short numeric reports have wider default columns for printing. For PDF delivery, verify the exported page count, labels and numbers separately. Values in the sheet remain authoritative.
- `set_cell`: use `path`, `sheet`, `cell`, and either `value` or `formula`.
- `set_range`: use `path`, `sheet`, `start_cell`, and `values` as a 2D array of strings or `{value, formula}` cells.
- `evaluate_formula`: use `path`, `sheet`, and `formula`; supports AuraGo's safe formula subset (`SUM`, `AVG`/`AVERAGE`, `MIN`, `MAX`, `COUNT`, arithmetic, and same-sheet ranges).
- `export`: use `path`, `output_path`, and `format` (`xlsx` or `csv`); pass `sheet` for CSV export when needed.
- `insert_image`: XLSX/XLSM only. Read the target first and pass its `office_version.etag` as `expected_version`, `image_ref:{root:"desktop"|"workspace",path:"relative/image.png"}`, `sheet`, and an A1 `anchor`. Optional `width`/`height` are 96-DPI pixels; `alt` is an accessible description. The image is embedded using DrawingML without replacing existing drawings, macros or opaque package parts. Conflicts retain the original. CSV cannot retain images. Generate a verified PNG with `qr_code` first when inserting a QR code.

`office_version.modified` and `office_version.mod_time` are equivalent RFC3339 timestamps; prefer `modified` in new callers.

## Examples

```json
{
  "operation": "set_range",
  "path": "Documents/budget.xlsx",
  "sheet": "Budget",
  "start_cell": "A1",
  "values": [
    ["Item", "Amount"],
    ["Coffee", "12.50"],
    ["Total", {"formula": "SUM(B2:B2)"}]
  ]
}
```

```json
{
  "operation": "evaluate_formula",
  "path": "Documents/budget.xlsx",
  "sheet": "Budget",
  "formula": "SUM(B2:B3)"
}
```

Python skills should call this native tool through the Tool Bridge by listing `office_workbook` in `internal_tools`; do not import Excelize directly.
