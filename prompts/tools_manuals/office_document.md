# office_document

Use `office_document` for agent-safe Writer document work inside AuraGo's virtual desktop workspace. It reads and writes `.docx`, `.html`, `.md`, and `.txt` through AuraGo's Go Office backend, so the agent can create and edit documents without an open browser.

The tool requires `tools.office_document.enabled`, `virtual_desktop.enabled`, and `virtual_desktop.allow_agent_control`. Paths are jailed to `virtual_desktop.workspace_dir`; never include secrets or vault values in documents unless the user explicitly asked for that content.

If `tools.office_document.readonly` is enabled, only `read` is allowed. `write`, `patch`, `export`, and `insert_image` are blocked.

A2A peers may only read, regardless of write grants. Local co-agents retain their ordinary permissions.

## Operations

- `read`: use `path`; returns `entry`, `document`, and `office_version`. For DOCX, inspect `document.html` for the table structure and HTTP(S) hyperlink destinations. Plain text alone cannot establish that a link is clickable.
- `write`: use `path` plus `content`/`title` or a full `document` object. A single JSON encoding of the object requires `text`, `html` or `delta.ops` content. To create a DOCX with a simple table and sources, pass `html` with `table`, `tr`, `th`, `td` and absolute HTTP(S) links. Use links without credentials. Verify the table values and URLs with `read`. Assemble the final layout before writing, as the legacy patch path rejects rich documents it cannot preserve.
- `patch`: use `path`, optional seed `content`, `title`, `prepend_text`, `append_text`, and `replacements:[{find,replace}]`.
- `export`: use `path`, `output_path`, and `format` (`docx`, `html`, `md`, or `txt`).
- `insert_image`: DOCX only. Read the target first and pass its `office_version.etag` as `expected_version`, `image_ref:{root:"desktop"|"workspace",path:"relative/image.png"}`, and `anchor:"end"`. Optional `width`/`height` are 96-DPI pixels; `alt` is an accessible description. The image is embedded at the document end without rebuilding existing paragraphs, drawings or opaque parts. Conflicts retain the original. Use `qr_code.generate` to create a verified PNG; QR generation has its own enable/write grants.

Complex DOCX files created by Autor or other word processors may contain layout,
comments, tracked changes, images or notes outside this tool's simplified model.
`write` and `patch` reject an existing DOCX when those details cannot be preserved.
Do not retry by deleting the original. Use Autor for native editing, or create a
clearly named new copy only when the user requests a simplified result. DOCX-to-DOCX
export preserves the complete source package; HTML, Markdown and text copies lose
review and page-layout information.

`office_version.modified` and `office_version.mod_time` are equivalent RFC3339 timestamps; prefer `modified` in new callers.

## Examples

```json
{
  "operation": "write",
  "path": "Documents/briefing.docx",
  "title": "Briefing",
  "content": "Summary\nNext steps"
}
```

```json
{
  "operation": "patch",
  "path": "Documents/briefing.docx",
  "replacements": [{"find": "Next steps", "replace": "Action items"}],
  "append_text": "\nOwner: AuraGo"
}
```

Python skills should call this native tool through the Tool Bridge by listing `office_document` in `internal_tools`; do not import DOCX internals directly.
