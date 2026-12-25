package tools

import (
	"fmt"
	"strings"
)

// FileTextEdit is the content-only subset of file_editor. It has no path,
// authority, process execution or persistence of its own.
type FileTextEdit struct {
	Operation  string `json:"op"`
	Old        string `json:"old"`
	New        string `json:"new"`
	Marker     string `json:"marker"`
	Content    string `json:"content"`
	StartLine  int    `json:"start_line"`
	EndLine    int    `json:"end_line"`
	AnchorLine int    `json:"anchor_line"`
	AnchorHash string `json:"anchor_hash"`
}

// ReadTextLines renders an inclusive range in the existing hashline format.
// Empty bounds select the beginning or end of the buffer.
func ReadTextLines(text string, first, last int, hashes bool) (string, error) {
	lines := strings.Split(text, "\n")
	if first == 0 {
		first = 1
	}
	if last == 0 || last > len(lines) {
		last = len(lines)
	}
	if first < 1 || last < first {
		return "", fmt.Errorf("invalid line range")
	}
	if hashes {
		return formatHashlineOutput(buildHashlineEntries([]byte(text))[first-1 : last]), nil
	}
	return strings.Join(lines[first-1:last], "\n"), nil
}

// Apply performs one edit against the supplied snapshot. Bound expansion
// before ReplaceAll can allocate the result. Zero keeps the native limit policy.
func (e FileTextEdit) Apply(text string, maxBytes int) (string, FileEditorResult) {
	fail := func(message string) (string, FileEditorResult) {
		return "", FileEditorResult{Status: "error", Message: message}
	}
	changed := func(next, message string, count int) (string, FileEditorResult) {
		if maxBytes > 0 && len(next) > maxBytes {
			return fail("edit exceeds size limit")
		}
		return next, FileEditorResult{Status: "success", Message: message, LinesChanged: count, TotalLines: strings.Count(next, "\n") + 1}
	}
	op := e.Operation
	anchor := 0
	if strings.HasPrefix(op, "hashline_") {
		entries := buildHashlineEntries([]byte(text))
		if err := validateHashlineAnchor(entries, e.AnchorLine, e.AnchorHash); err != nil {
			return fail(err.Error())
		}
		anchor = e.AnchorLine
		switch op {
		case "hashline_replace":
			op = "str_replace"
		case "hashline_insert_after", "hashline_insert_before":
			op = strings.TrimPrefix(op, "hashline_")
		case "hashline_delete":
			if anchor < e.StartLine || anchor > e.EndLine {
				return fail("anchor_line must be inside the deletion range")
			}
			op = "delete_lines"
		default:
			return fail("unknown hashline operation")
		}
	}
	switch op {
	case "str_replace", "str_replace_all":
		if e.Old == "" {
			return fail("'old' text is required for str_replace")
		}
		count := strings.Count(text, e.Old)
		if anchor != 0 {
			start, end, _ := hashlineLineBounds(text, anchor, strings.Count(text, "\n")+1)
			idx := strings.Index(text[start:], e.Old)
			if idx < 0 || start+idx > end {
				return fail("old text not found on anchor line")
			}
			pos := start + idx
			rest := text[pos+len(e.Old):]
			if n := strings.Index(rest, e.Old); n >= 0 && pos+len(e.Old)+n <= end {
				return fail("ambiguous match on anchor line")
			}
			return changed(text[:pos]+e.New+rest, "Replaced one anchored occurrence", 1)
		}
		if count == 0 {
			return fail("The 'old' text was not found in the file")
		}
		if op == "str_replace" && count > 1 {
			// Limit hints even for a repeated single character in a large file.
			var lines []string
			offset := 0
			for range min(count, 4) {
				pos := offset + strings.Index(text[offset:], e.Old)
				lines = append(lines, fmt.Sprint(strings.Count(text[:pos], "\n")+1))
				offset = pos + len(e.Old)
			}
			return fail(fmt.Sprintf("The 'old' text was found %d times (lines %s). Include more context or use str_replace_all.", count, strings.Join(lines, ", ")))
		}
		if maxBytes > 0 && len(e.New) > len(e.Old) && count > (maxBytes-len(text))/(len(e.New)-len(e.Old)) {
			return fail("edit exceeds size limit")
		}
		return changed(strings.ReplaceAll(text, e.Old, e.New), fmt.Sprintf("Replaced %d occurrence(s)", count), count)
	case "insert_after", "insert_before":
		if e.Marker == "" || e.Content == "" {
			return fail("'marker' and 'content' are required for insertion")
		}
		lines := strings.Split(text, "\n")
		idx := -1
		for i, line := range lines {
			if (anchor == 0 || anchor == i+1) && strings.Contains(line, e.Marker) {
				if idx >= 0 {
					return fail("Marker text found on multiple lines — provide a more specific marker")
				}
				idx = i
			}
		}
		if idx < 0 {
			return fail("Marker text not found in the file")
		}
		if op == "insert_after" {
			idx++
		}
		lines = append(lines, "")
		copy(lines[idx+1:], lines[idx:])
		lines[idx] = e.Content
		n := 1 + strings.Count(e.Content, "\n")
		return changed(strings.Join(lines, "\n"), fmt.Sprintf("Inserted %d line(s) %s marker", n, strings.TrimPrefix(op, "insert_")), n)
	case "append", "prepend":
		if e.Content == "" {
			return fail("'content' is required for append/prepend")
		}
		a, b, verb := text, e.Content, "Appended"
		if op == "prepend" {
			a, b, verb = b, a, "Prepended"
		}
		if a != "" && !strings.HasSuffix(a, "\n") {
			a += "\n"
		}
		return changed(a+b, verb+" content to file", 0)
	case "delete_lines":
		if e.StartLine < 1 {
			return fail("'start_line' must be >= 1")
		}
		if e.EndLine < e.StartLine {
			return fail("'end_line' must be >= start_line")
		}
		lines := strings.Split(text, "\n")
		if e.StartLine > len(lines) {
			return fail(fmt.Sprintf("start_line %d exceeds file length (%d lines)", e.StartLine, len(lines)))
		}
		end := min(e.EndLine, len(lines))
		n := end - e.StartLine + 1
		remaining := append(lines[:e.StartLine-1], lines[end:]...)
		next, result := changed(strings.Join(remaining, "\n"), fmt.Sprintf("Deleted %d line(s) (%d–%d)", n, e.StartLine, end), n)
		result.TotalLines = len(remaining)
		return next, result
	}
	return fail("unsupported file editor operation")
}
