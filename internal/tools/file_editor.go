package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// maxEditFileSize limits file sizes for in-memory edit operations to prevent OOM.
const maxEditFileSize int64 = 10 * 1024 * 1024 // 10 MB

// checkEditSizeLimit returns an error if the file exceeds the edit size limit.
func checkEditSizeLimit(path string) error {
	info, err := rootedToolStat(path)
	if err != nil {
		return nil // let os.ReadFile report the real error
	}
	if info.Size() > maxEditFileSize {
		return fmt.Errorf("file exceeds the %d MB edit size limit", maxEditFileSize/(1024*1024))
	}
	return nil
}

// FileEditorResult is the JSON response returned for file_editor operations.
type FileEditorResult struct {
	Status       string `json:"status"`
	Message      string `json:"message,omitempty"`
	LinesChanged int    `json:"lines_changed,omitempty"`
	TotalLines   int    `json:"total_lines,omitempty"`
}

// ExecuteFileEditor handles precise file editing operations, sandboxed to workspaceDir.
func ExecuteFileEditor(operation, filePath, old, new_, marker, content string, startLine, endLine, lineCount int, workspaceDir string) string {
	return ExecuteFileEditorContext(context.Background(), operation, filePath, old, new_, marker, content, startLine, endLine, lineCount, workspaceDir)
}

// ExecuteFileEditorContext leaves the closed folder of ctx out when a pattern names many files.
func ExecuteFileEditorContext(ctx context.Context, operation, filePath, old, new_, marker, content string, startLine, endLine, lineCount int, workspaceDir string) string {
	encode := func(r FileEditorResult) string {
		b, _ := json.Marshal(r)
		return string(b)
	}

	if err := requireFilesystemWritePermission(); err != nil {
		return encode(FileEditorResult{Status: "error", Message: err.Error()})
	}

	if filePath == "" {
		return encode(FileEditorResult{Status: "error", Message: "'file_path' is required"})
	}

	// str_replace_glob uses filePath as a glob pattern — secureResolve rejects wildcards on Windows.
	// The function performs its own workspace-boundary check for each matched file.
	if operation == "str_replace_glob" {
		return fileStrReplaceGlob(ClosedFolderFrom(ctx), workspaceDir, filePath, old, new_, encode)
	}

	resolved, err := secureResolve(workspaceDir, filePath)
	if err != nil {
		return encode(FileEditorResult{Status: "error", Message: err.Error()})
	}

	switch operation {
	case "str_replace_regex":
		return fileStrReplaceRegex(resolved, old, new_, encode)
	case "apply_patch":
		return fileApplyPatch(resolved, content, workspaceDir, encode)
	case "str_replace", "str_replace_all", "insert_before", "insert_after", "append", "prepend", "delete_lines":
	default:
		return encode(FileEditorResult{Status: "error", Message: fmt.Sprintf("Unknown file_editor operation '%s'. Valid: str_replace, str_replace_all, str_replace_regex, str_replace_glob, insert_after, insert_before, append, prepend, delete_lines, apply_patch", operation)})
	}
	if err := checkEditSizeLimit(resolved); err != nil {
		return encode(FileEditorResult{Status: "error", Message: err.Error()})
	}
	data, err := rootedToolReadFile(resolved)
	create := operation == "append" && os.IsNotExist(err)
	if err != nil && !create {
		return encode(FileEditorResult{Status: "error", Message: fmt.Sprintf("Failed to read file: %v", err)})
	}
	edit := FileTextEdit{Operation: operation, Old: old, New: new_, Marker: marker, Content: content, StartLine: startLine, EndLine: endLine}
	next, result := edit.Apply(string(data), 0)
	if result.Status != "success" {
		return encode(result)
	}
	if err := writeFileAtomic(resolved, []byte(next)); err != nil {
		return encode(FileEditorResult{Status: "error", Message: fmt.Sprintf("Failed to write file: %v", err)})
	}
	if create {
		result.Message = "File created with content"
	}
	return encode(result)
}

// writeFileAtomic writes data to a file atomically using a temporary file and rename.
func writeFileAtomic(path string, data []byte) error {
	if err := requireChangeablePath(path); err != nil {
		return err
	}
	return rootedToolWriteFileAtomic(path, data)
}

// fileStrReplaceRegex performs a regex-based replacement in a single file.
// The 'old' field is the regex pattern; 'new' is the replacement string (supports $1, $2 capture groups).
func fileStrReplaceRegex(resolved, pattern, replacement string, encode func(FileEditorResult) string) string {
	if pattern == "" {
		return encode(FileEditorResult{Status: "error", Message: "'old' (regex pattern) is required for str_replace_regex"})
	}
	re, err := regexp.Compile(pattern)
	if err != nil {
		return encode(FileEditorResult{Status: "error", Message: fmt.Sprintf("Invalid regex pattern: %v", err)})
	}
	if err := checkEditSizeLimit(resolved); err != nil {
		return encode(FileEditorResult{Status: "error", Message: err.Error()})
	}
	data, err := rootedToolReadFile(resolved)
	if err != nil {
		return encode(FileEditorResult{Status: "error", Message: fmt.Sprintf("Failed to read file: %v", err)})
	}
	text := string(data)
	count := len(re.FindAllString(text, -1))
	if count == 0 {
		return encode(FileEditorResult{Status: "error", Message: "Pattern matched 0 occurrences in the file"})
	}
	result := re.ReplaceAllString(text, replacement)
	if err := writeFileAtomic(resolved, []byte(result)); err != nil {
		return encode(FileEditorResult{Status: "error", Message: fmt.Sprintf("Failed to write file: %v", err)})
	}
	return encode(FileEditorResult{
		Status:       "success",
		Message:      fmt.Sprintf("Replaced %d match(es) using regex", count),
		LinesChanged: count,
		TotalLines:   strings.Count(result, "\n") + 1,
	})
}

// fileStrReplaceGlob applies str_replace_all across all files matching a glob pattern.
// 'filePath' is interpreted as a glob (e.g. "src/**/*.ts"). 'old' and 'new' are literal strings.
func fileStrReplaceGlob(closed *ClosedFolderCheck, workspaceDir, globPattern, old, new_ string, encode func(FileEditorResult) string) string {
	if globPattern == "" {
		return encode(FileEditorResult{Status: "error", Message: "'file_path' (glob pattern) is required for str_replace_glob"})
	}
	if old == "" {
		return encode(FileEditorResult{Status: "error", Message: "'old' text is required for str_replace_glob"})
	}
	if err := validateRelativeGlobPattern(globPattern); err != nil {
		return encode(FileEditorResult{Status: "error", Message: err.Error()})
	}
	// Resolve glob relative to workspace dir
	absGlob := filepath.Join(workspaceDir, filepath.Clean(globPattern))
	matches, err := filepath.Glob(absGlob)
	if err != nil {
		return encode(FileEditorResult{Status: "error", Message: fmt.Sprintf("Invalid glob pattern: %v", err)})
	}
	if len(matches) == 0 {
		return encode(FileEditorResult{Status: "error", Message: fmt.Sprintf("Glob pattern matched 0 files: %s", globPattern)})
	}

	// Resolve the workspace root for security checks
	absWorkspace, wsErr := filepath.Abs(workspaceDir)
	if wsErr != nil {
		absWorkspace = workspaceDir
	}

	filesChanged := 0
	totalReplacements := 0
	var skipped []string
	for _, path := range matches {
		// Security: ensure file is within workspace
		absPath, err := filepath.Abs(path)
		if err != nil {
			skipped = append(skipped, filepath.Base(path)+" (path error)")
			continue
		}
		rel, relErr := filepath.Rel(absWorkspace, absPath)
		if relErr != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) {
			skipped = append(skipped, filepath.Base(path)+" (outside workspace)")
			continue
		}
		if closed.Holds(absPath) {
			skipped = append(skipped, filepath.Base(path)+" (not available to this tool during this request)")
			continue
		}

		info, err := rootedToolStat(path)
		if err != nil || info.IsDir() {
			continue
		}
		if info.Size() > maxEditFileSize {
			skipped = append(skipped, filepath.Base(path)+" (too large)")
			continue
		}
		data, err := rootedToolReadFile(path)
		if err != nil {
			skipped = append(skipped, filepath.Base(path)+" (read error)")
			continue
		}
		text := string(data)
		count := strings.Count(text, old)
		if count == 0 {
			continue
		}
		result := strings.ReplaceAll(text, old, new_)
		if err := writeFileAtomic(path, []byte(result)); err != nil {
			skipped = append(skipped, filepath.Base(path)+" (write error)")
			continue
		}
		filesChanged++
		totalReplacements += count
	}

	msg := fmt.Sprintf("Replaced %d occurrence(s) across %d file(s) (of %d matching)", totalReplacements, filesChanged, len(matches))
	if len(skipped) > 0 {
		msg += fmt.Sprintf("; skipped: %s", strings.Join(skipped, ", "))
	}
	return encode(FileEditorResult{
		Status:       "success",
		Message:      msg,
		LinesChanged: totalReplacements,
		TotalLines:   filesChanged,
	})
}

func validateRelativeGlobPattern(pattern string) error {
	if filepath.IsAbs(pattern) || filepath.VolumeName(pattern) != "" {
		return fmt.Errorf("glob pattern must be relative to the workspace")
	}
	clean := filepath.Clean(pattern)
	if clean == "." || clean == "" {
		return fmt.Errorf("glob pattern must reference files relative to the workspace")
	}
	for _, part := range strings.Split(clean, string(os.PathSeparator)) {
		if part == ".." {
			return fmt.Errorf("glob pattern must be relative to the workspace")
		}
	}
	return nil
}
