package server

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"aurago/internal/security"
	"aurago/internal/tools"
	"aurago/internal/wasbas/service"
)

const (
	wasbasEntry         = "src/main.bas"
	wasbasMaxCalls      = 8
	wasbasMaxDraftFiles = 16
)

const wasbasFileToolPrompt = `
You can use the following private draft tools. They operate only on this new in-memory project. The entry is src/main.bas. Additional files must be src/name.bas, with a simple ASCII identifier for name. Import a module by name before executable statements. Use only the draft format below. Never mix a JSON reply with bare BASIC or prose.
For a new single-file program, stream BASIC directly. For modules or corrections, reply with just one JSON object. Example:
{"wasbas_tools":[{"op":"filesystem.write_file","file_path":"src/mathlib.bas","content":"Public Function Twice(x As Integer) As Integer\n    Return x * 2\nEnd Function\n"},{"op":"filesystem.write_file","file_path":"src/main.bas","content":"Import mathlib\nPrint Twice(2)\n"}],"finish":true}
For a compiler error fix the existing draft in place, e.g. {"wasbas_tools":[{"op":"file_editor.str_replace","file_path":"src/main.bas","old":"Print mispelled","new":"Print correct"}],"finish":true}
Available operations (up to 16 per atomic batch):
- filesystem.list_dir, filesystem.read_file (file_path, optional start_line/end_line, include_hashes), filesystem.write_file (file_path, content), filesystem.copy or filesystem.move (file_path, destination), filesystem.delete (file_path, modules only).
- file_editor.str_replace (unique old, new), str_replace_all, insert_before/insert_after (unique marker line, content), append/prepend (content), delete_lines (start_line, end_line). Prefix each with file_editor. Use file_path. Line numbers start at 1. After a hashed read, file_editor.hashline_replace, hashline_insert_before, hashline_insert_after and hashline_delete additionally take anchor_line and anchor_hash.
- wasbas.check as the last operation compiles the full draft and returns diagnostics. Omit finish to inspect results. With "finish":true the whole draft is checked and submitted. A raw BASIC answer replaces only src/main.bas and submits. Make the smallest necessary correction. Do not invent file paths outside src/.`

type wasbasDraftFiles []service.File

type wasbasDraftOp struct {
	tools.FileTextEdit
	Path        string `json:"file_path"`
	Destination string `json:"destination"`
	Hashes      bool   `json:"include_hashes"`
}

type wasbasToolBatch struct {
	Ops    []wasbasDraftOp `json:"wasbas_tools"`
	Finish bool            `json:"finish"`
}

func wasbasDraftPath(path string) bool {
	name := strings.TrimSuffix(strings.TrimPrefix(path, "src/"), ".bas")
	if len(name) == 0 || len(name) > 60 || path != "src/"+name+".bas" {
		return false
	}
	for i, c := range name {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c == '_' || i > 0 && c >= '0' && c <= '9') {
			return false
		}
	}
	switch strings.ToLower(name) {
	case "main":
		return path == wasbasEntry
	case "con", "prn", "aux", "nul":
		return false
	}
	return !(len(name) == 4 && (strings.EqualFold(name[:3], "com") || strings.EqualFold(name[:3], "lpt")) && name[3] >= '1' && name[3] <= '9')
}

func (files wasbasDraftFiles) index(path string) int {
	return slices.IndexFunc(files, func(f service.File) bool { return strings.EqualFold(f.Path, path) })
}

func (files *wasbasDraftFiles) put(path, text string) error {
	if !wasbasDraftPath(path) || !wasbasSafeSourceText(text) {
		return fmt.Errorf("invalid BASIC file or path")
	}
	size := len(text)
	for _, f := range *files {
		if f.Path != path {
			size += len(f.Text)
		}
	}
	if size > wasbasDraftBytes {
		return fmt.Errorf("draft exceeds 128 KiB")
	}
	if i := files.index(path); i >= 0 {
		if (*files)[i].Path != path {
			return fmt.Errorf("file name case mismatch")
		}
		(*files)[i].Text = text
		return nil
	}
	if len(*files) >= wasbasMaxDraftFiles {
		return fmt.Errorf("too many BASIC files")
	}
	if path == wasbasEntry {
		*files = slices.Insert(*files, 0, service.File{Path: path, Text: text})
	} else {
		*files = append(*files, service.File{Path: path, Text: text})
	}
	return nil
}

func (files wasbasDraftFiles) listing() string {
	var names []string
	for _, f := range files {
		names = append(names, fmt.Sprintf("%s (%d bytes)", f.Path, len(f.Text)))
	}
	return "Draft files: " + strings.Join(names, ", ")
}

func (files *wasbasDraftFiles) apply(op wasbasDraftOp) (string, error) {
	path := op.Path
	if op.Operation == "filesystem.list_dir" && (path == "" || path == "src" || path == "src/") {
		return files.listing(), nil
	}
	if !wasbasDraftPath(path) {
		return "", fmt.Errorf("expected src/name.bas")
	}
	if op.Operation == "filesystem.write_file" {
		return "", files.put(path, strings.ReplaceAll(op.Content, "\r\n", "\n"))
	}
	i := files.index(path)
	if i < 0 || (*files)[i].Path != path {
		return "", fmt.Errorf("file not found")
	}
	text := (*files)[i].Text
	switch op.Operation {
	case "filesystem.read_file":
		return tools.ReadTextLines(text, op.StartLine, op.EndLine, op.Hashes)
	case "filesystem.delete":
		if path == wasbasEntry {
			return "", fmt.Errorf("cannot delete entry")
		}
		*files = slices.Delete(*files, i, i+1)
		return "", nil
	case "filesystem.move", "filesystem.copy":
		if files.index(op.Destination) >= 0 || !wasbasDraftPath(op.Destination) {
			return "", fmt.Errorf("invalid or existing destination")
		}
		if op.Operation == "filesystem.move" {
			if path == wasbasEntry {
				return "", fmt.Errorf("cannot move entry")
			}
			*files = slices.Delete(*files, i, i+1)
		}
		return "", files.put(op.Destination, text)
	}
	if !strings.HasPrefix(op.Operation, "file_editor.") {
		return "", fmt.Errorf("unsupported draft tool")
	}
	op.Operation = strings.TrimPrefix(op.Operation, "file_editor.")
	next, result := op.FileTextEdit.Apply(text, wasbasDraftBytes)
	if result.Status != "success" {
		return "", fmt.Errorf("%s", result.Message)
	}
	return "", files.put(path, next)
}

// A batch never dispatches general tools. Only publish the copied snapshot
// once every operation, file and result is within the request's limits.
func (files *wasbasDraftFiles) run(batch wasbasToolBatch) (string, error) {
	if len(batch.Ops) > 16 || len(batch.Ops) == 0 && !batch.Finish {
		return "", fmt.Errorf("expected 1 to 16 operations")
	}
	copyFiles := slices.Clone(*files)
	var out strings.Builder
	for i, op := range batch.Ops {
		if op.Operation == "wasbas.check" {
			if i != len(batch.Ops)-1 {
				return "", fmt.Errorf("check must be last")
			}
			continue
		}
		value, err := copyFiles.apply(op)
		if err != nil {
			return "", fmt.Errorf("operation %d: %w", i+1, err)
		}
		if len(value)+out.Len() > wasbasDraftBytes {
			return "", fmt.Errorf("read a smaller line range")
		}
		if value != "" {
			fmt.Fprintf(&out, "\n%s %s:\n%s\n", op.Operation, op.Path, value)
		}
	}
	*files = copyFiles
	return "\n" + files.listing() + "\n" + security.IsolateSourceData(out.String()), nil
}

// Keep JSON tools separate from BASIC, native tool calls and mixed prose.
func wasbasToolResponse(raw string) (wasbasToolBatch, bool, error) {
	var batch wasbasToolBatch
	text := wasbasJSONReply(raw)
	if !strings.HasPrefix(text, "{") {
		return batch, false, nil
	}
	if len(text) > 2*wasbasDraftBytes || !utf8.ValidString(text) || !json.Valid([]byte(text)) {
		return batch, true, fmt.Errorf("invalid draft JSON")
	}
	decoder := json.NewDecoder(strings.NewReader(text))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&batch) != nil || batch.Ops == nil {
		return batch, true, fmt.Errorf("expected a wasbas_tools batch")
	}
	return batch, true, nil
}
