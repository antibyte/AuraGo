---
title: Check printed reports and the next edit together
author: Andreas
date: 2027-01-01
branch: main
id: l-e1e7e798
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/security-gates.yml"
  - internal/agent/AGENTS.md
  - internal/agent/game_maker_telemetry.go
  - internal/agent/game_maker_telemetry_test.go
  - internal/audit/ui_browser_ci_test.go
  - internal/gamemaker/AGENTS.md
  - internal/gamemaker/agent_preview.go
  - internal/gamemaker/free_agent_test.go
  - internal/office/AGENTS.md
  - internal/office/docx_preservation.go
---

## Decided

Test small spreadsheet reports in the normal PDF converter and edit one cell in the saved workbook. Check both the relationships in a Word archive and the HTML returned by the reader. A useful number or source has to remain usable through the handoff.

## Tried and ruled out

The spreadsheet evaluator calculated the right population totals, but printing converted them to scientific notation and rounded the mean to an integer. Custom column sizes would make a fresh workbook look like an imported document with formatting our cell editor cannot reproduce. A bounded sheet default kept both reports legible in a real print and remained editable. For Word, displaying source URLs as text alone lost the hyperlink relationship.

## Watch out

Keep protection against rewriting arbitrary imported documents even when the reader can display more structure. Exercise URLs with ampersands and reject unsafe relationship targets. Large sheets should keep their normal pagination.

In the code: internal/office/office.go, internal/office/office_handoffs_test.go, internal/office/docx_preservation.go and internal/tools/virtual_desktop_office.go.
