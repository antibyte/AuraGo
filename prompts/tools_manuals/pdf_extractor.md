## Tool: PDF Extractor

Extract plain text content from a PDF file. This is a built-in tool — no Python required.

For multipage PDFs the full text marks each text-bearing page with its physical
position, e.g. `[Page 3 of 5]`. Blank or scanned pages may have no text. For a
page-specific request, use only the requested section. Report missing evidence
if it is absent. Never infer page boundaries from line breaks.

When **summary mode** is enabled, the extracted text is automatically sent to a
separate summarisation model before being returned to you. In this mode you
**must** include the `search_query` parameter so the summariser knows which
information to extract from the document.

### Usage (normal mode — full text returned)

```json
{"action": "execute_skill", "skill": "pdf_extractor", "skill_args": {"filepath": "report.pdf"}}
```

### Usage (summary mode — only a focused summary is returned)

```json
{"action": "execute_skill", "skill": "pdf_extractor", "skill_args": {"filepath": "report.pdf", "search_query": "What are the financial projections for Q3?"}}
```

### Parameters
- `filepath` (string, required) accepts a workspace PDF or the exact returned `file_path` or `web_path` of a registered `document_creator` PDF. Stop if that handoff fails. Do not copy it with other tools.
- `search_query` (string, optional but **required in summary mode**): Tell the summarisation model exactly what information you are looking for in the document. Be specific — e.g. "revenue figures and growth trends" rather than just "summary".

### Notes
- Limits: 32 MiB input, 1,000 pages, 16 MiB per decoded stream, 128 MiB decoded
  in total, 8 MiB extracted text and 30 seconds. Limit/cancellation errors stop
  extraction without returning partial text or invoking the summary model.
- `pdf_extractor` is for PDFs only. For PNG/JPG/WebP screenshots or photos, use `analyze_image` instead.
- Image-based PDFs (scanned documents without OCR) cannot be extracted — the tool will report that no text was found.
- The file must be accessible within the project tree (path traversal outside the project is blocked).
