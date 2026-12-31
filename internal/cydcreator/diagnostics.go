package cydcreator

import (
	"path"
	"regexp"
	"strconv"
	"strings"
)

// Diagnostic is one compiler or linker message mapped to the project tree.
type Diagnostic struct {
	File      string `json:"file"` // project-relative, e.g. src/app/app_main.cpp; "" for linker errors
	Line      int    `json:"line"`
	Column    int    `json:"column"`
	Severity  string `json:"severity"` // error | warning | note
	Message   string `json:"message"`
	Generated bool   `json:"generated"` // IsGeneratedPath(File)
}

var (
	diagLinePattern = regexp.MustCompile(`^(.+?):(\d+):(?:(\d+):)? (fatal error|error|warning|note): (.*)$`)
	ansiEscape      = regexp.MustCompile("\x1b\\[[0-9;]*[A-Za-z]")
	linkerMarkers   = []string{"undefined reference to ", "multiple definition of "}
)

// ParseDiagnostics extracts gcc/g++/ld diagnostics from a build log.
//
//   - "file:line[:col]: (fatal error|error|warning|note): msg" lines are kept;
//     "In file included from" and context lines are ignored.
//   - Other lines with "undefined reference to" / "multiple definition of"
//     (ld writes no severity word) become errors with File "" (one per
//     symbol). A compiler line never does, also when it is dropped.
//   - Paths under workRoot (e.g. /work/ccb_x) become project-relative.
//     Warnings and notes outside the project (toolchain, framework, .pio/
//     library sources) are dropped; errors are kept wherever they occur.
//   - ANSI colors and CR are stripped; indented lines (source excerpts, caret
//     lines, "from" continuations) are skipped because gcc and ld start every
//     diagnostic in column 0; duplicates are removed; at most 200 entries are
//     returned (capDiagnostics: the first error and up to 16 cyd-build
//     library notes always stay; other notes go first, then warnings; under
//     the cap every entry stays).
//   - File is clipped with clipReason because a #line directive lets a source
//     file name any path; Generated is decided from the full path first.
func ParseDiagnostics(log string, workRoot string) []Diagnostic {
	root := strings.TrimSuffix(strings.ReplaceAll(workRoot, "\\", "/"), "/")
	var out []Diagnostic
	seen := map[Diagnostic]bool{}
	var collected [diagClasses]int // per class; no class can ever keep more than maxDiagnostics
	for _, raw := range strings.Split(log, "\n") {
		line := strings.TrimRight(ansiEscape.ReplaceAllString(raw, ""), "\r")
		if line == "" || line[0] == ' ' || line[0] == '\t' || strings.HasPrefix(line, "In file included from") {
			continue
		}
		var d Diagnostic
		var ok bool
		if m := diagLinePattern.FindStringSubmatch(line); m != nil {
			d, ok = parseCompilerMatch(m, root)
		} else {
			d, ok = parseLinkerLine(line)
		}
		if !ok {
			continue
		}
		class := diagnosticClass(d)
		if collected[class] >= maxDiagnostics || seen[d] {
			continue
		}
		seen[d] = true
		collected[class]++
		out = append(out, d)
	}
	return capDiagnostics(out)
}

func parseLinkerLine(line string) (Diagnostic, bool) {
	for _, marker := range linkerMarkers {
		idx := strings.Index(line, marker)
		if idx < 0 {
			continue
		}
		msg := line[idx:]
		if semi := strings.Index(msg, "; "); semi > 0 {
			msg = msg[:semi] // "...; <object>: first defined here"
		}
		return Diagnostic{Severity: SeverityError, Message: clipReason(msg)}, true
	}
	return Diagnostic{}, false
}

// parseCompilerMatch maps a diagLinePattern match; false drops the line.
func parseCompilerMatch(m []string, root string) (Diagnostic, bool) {
	lineNo, _ := strconv.Atoi(m[2])
	col := 0
	if m[3] != "" {
		col, _ = strconv.Atoi(m[3])
	}
	sev := m[4]
	if sev == "fatal error" {
		sev = SeverityError
	}
	file, inProject := projectRelative(m[1], root)
	if !inProject && sev != SeverityError {
		return Diagnostic{}, false
	}
	return Diagnostic{File: clipReason(file), Line: lineNo, Column: col, Severity: sev,
		Message: clipReason(strings.TrimSpace(m[5])), Generated: IsGeneratedPath(file)}, true
}

// projectRelative maps a compiler path to the project tree. inProject is false
// for absolute paths outside workRoot and for .pio/ (library) sources.
func projectRelative(file, root string) (string, bool) {
	file = strings.ReplaceAll(strings.TrimSpace(file), "\\", "/")
	if root != "" && strings.HasPrefix(file, root+"/") {
		file = strings.TrimPrefix(file, root+"/")
	}
	if isAbsPath(file) {
		return path.Clean(file), false
	}
	file = strings.TrimPrefix(path.Clean(file), "./")
	return file, !strings.HasPrefix(file, ".pio/") && !strings.HasPrefix(file, "../")
}

func isAbsPath(p string) bool {
	return strings.HasPrefix(p, "/") || (len(p) > 2 && p[1] == ':' && p[2] == '/')
}

// maxLibraryNotes bounds the library notes a shortened list keeps ahead of
// the errors (cyd-build writes one per missing curated header); further ones
// rank as other notes.
const maxLibraryNotes = 16

// libraryNotePattern is cyd-build's library note, whole and exact (see
// library_note in deploy/docker/cyd-builder/cyd-build;
// TestLibraryHintMatchesCydBuild): user code cannot produce it, a
// "#pragma message" note starts with "#pragma message".
var libraryNotePattern = regexp.MustCompile(`^[^\s'"]+ is in the curated library ([A-Za-z0-9_.-]+), which this project does not enable: enable ([A-Za-z0-9_.-]+) in the project settings \(update_layout op set_settings, "libraries"\); builds cannot install libraries$`)

// libraryHint reports cyd-build's note that names a curated library to enable
// for a missing header.
func libraryHint(d Diagnostic) bool {
	if d.Severity != SeverityNote || strings.HasPrefix(strings.TrimLeft(d.Message, `'"`), "#pragma message") {
		return false
	}
	m := libraryNotePattern.FindStringSubmatch(d.Message)
	return m != nil && m[1] == m[2]
}

// Diagnostic classes for bounded lists, in priority order after the first
// error. capDiagnostics (stored builds) and OrderAgentDiagnostics (agent
// answers) share them through classifyDiagnostics so the two cannot drift.
const (
	diagLibraryNote = iota
	diagError
	diagWarning
	diagOtherNote
	diagClasses
)

func diagnosticClass(d Diagnostic) int {
	switch {
	case libraryHint(d):
		return diagLibraryNote
	case d.Severity == SeverityError:
		return diagError
	case d.Severity == SeverityWarning:
		return diagWarning
	}
	return diagOtherNote
}

// classifyDiagnostics returns the index of the first error (-1 without one)
// and every entry's class; library notes after the first maxLibraryNotes
// rank as other notes.
func classifyDiagnostics(list []Diagnostic) (first int, classes []int) {
	first, libraries := -1, 0
	classes = make([]int, len(list))
	for i, d := range list {
		if first < 0 && d.Severity == SeverityError {
			first = i
		}
		classes[i] = diagnosticClass(d)
		if classes[i] == diagLibraryNote {
			if libraries >= maxLibraryNotes {
				classes[i] = diagOtherNote
			}
			libraries++
		}
	}
	return first, classes
}

// capDiagnostics keeps at most maxDiagnostics entries in log order. The budget
// goes to the first error, the library notes (at most maxLibraryNotes), the
// other errors, warnings and other notes, in this order; inside a class the
// earliest entries win (later ones are dropped from the end). It counts first
// and filters once, so it is linear however large the input is. A list within
// the cap is returned unchanged (every library note stays).
func capDiagnostics(list []Diagnostic) []Diagnostic {
	if len(list) <= maxDiagnostics {
		return list
	}
	first, classes := classifyDiagnostics(list)
	var total, keep, kept [diagClasses]int
	for i := range list {
		if i != first {
			total[classes[i]]++
		}
	}
	left := maxDiagnostics
	if first >= 0 {
		left--
	}
	for class := range keep {
		keep[class] = min(total[class], left)
		left -= keep[class]
	}
	out := make([]Diagnostic, 0, maxDiagnostics)
	for i, d := range list {
		if i == first {
			out = append(out, d)
			continue
		}
		if class := classes[i]; kept[class] < keep[class] {
			kept[class]++
			out = append(out, d)
		}
	}
	return out
}

// windowsReserved reports a Windows device name (CON, PRN, AUX, NUL, COM0-9,
// LPT0-9). Windows resolves it from the part of a path segment before the
// first dot and ignores case, so "con.h" or "Aux" would open a device, not a
// file, and a project checked out or built on Windows could hang or lose data.
func windowsReserved(seg string) bool {
	base := seg
	if dot := strings.IndexByte(seg, '.'); dot >= 0 {
		base = seg[:dot]
	}
	base = strings.ToLower(base)
	switch base {
	case "con", "prn", "aux", "nul":
		return true
	}
	return len(base) == 4 && (strings.HasPrefix(base, "com") || strings.HasPrefix(base, "lpt")) &&
		base[3] >= '0' && base[3] <= '9'
}

func cleanRel(rel string) string {
	rel = strings.ReplaceAll(rel, "\\", "/")
	if rel == "" {
		return ""
	}
	return strings.TrimPrefix(path.Clean(rel), "./")
}

// IsGeneratedPath reports paths produced by the generator or copied from the
// template: src/generated/**, lib/cyd_template/**, include/**, platformio.ini,
// partitions.csv. Errors there are generator bugs (CYD_GENERATOR_ERROR).
func IsGeneratedPath(rel string) bool {
	rel = cleanRel(rel)
	switch {
	case rel == "platformio.ini", rel == "partitions.csv",
		rel == "src/generated", rel == "lib/cyd_template", rel == "include":
		return true
	case strings.HasPrefix(rel, "src/generated/"), strings.HasPrefix(rel, "lib/cyd_template/"), strings.HasPrefix(rel, "include/"):
		return true
	}
	return false
}

// editableSegment is one path segment of 1..64 bytes: it starts with a letter,
// digit or underscore and does not end with a dot, because Windows drops
// trailing dots ("net." is "net") and the two spellings would alias one folder.
var editableSegment = regexp.MustCompile(`^[A-Za-z0-9_](?:[A-Za-z0-9_.-]{0,62}[A-Za-z0-9_-])?$`)

// IsEditablePath reports app source paths the user and the agent may write:
// src/app/** (matched case-sensitively) with a .cpp, .h, .hpp or .c
// extension, at most four directory levels below src/app, ASCII segments of
// [A-Za-z0-9_.-] that start with a letter, digit or underscore, do not end
// with a dot and are no Windows device name (CON, PRN, AUX, NUL, COM0-9,
// LPT0-9, with or without an extension), no "..", no backslashes, no ":", at
// most 160 bytes.
func IsEditablePath(rel string) bool {
	if rel == "" || len(rel) > 160 || strings.ContainsAny(rel, "\\\x00") || !strings.HasPrefix(rel, "src/app/") {
		return false
	}
	segs := strings.Split(rel, "/")
	if len(segs) < 3 || len(segs) > 7 {
		return false
	}
	for _, s := range segs {
		if !editableSegment.MatchString(s) || windowsReserved(s) {
			return false
		}
	}
	switch path.Ext(segs[len(segs)-1]) {
	case ".cpp", ".h", ".hpp", ".c":
		return true
	}
	return false
}
