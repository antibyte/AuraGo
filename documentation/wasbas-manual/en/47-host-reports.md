---
id: host-reports
title: Documents and reports
summary: Create Writer documents, spreadsheets and PDF files from structured data.
---

AuraGo checks each integration and its write permission. Use a fresh output name under `data/`. Wait for the job and retain the path returned by [[HostResult]]. The output is private and is excluded from app exports.

## Writer and Sheets

For [[DocxCreate]], send `{"title":"Week 1","text":"Three orders"}`. Use a Writer delta for formatted runs, for example `{"delta":{"ops":[{"insert":"Total","attributes":{"bold":true}}]}}`. For [[XlsxCreate]] use `{"sheets":[{"name":"Sales","rows":[[{"value":"Total","format":{"bold":true}},{"value":"3"}]]}]}`. Formulas are disabled. Keep values separate from commands and links.

## PDF

Pass a title, content and optionally Document Creator sections to [[PdfCreate]]. Remote resources remain blocked. For example, `{"title":"Stock","content":"Apples: 12"}` needs no external fonts or images. If you see `unavailable`, display the same report as text. No document service is included with the standalone server.
