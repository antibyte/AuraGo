package server

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Exact file content at a Git ref, and staging by content.

// codeStudioGitFileLimit is the largest file the diff editor and the change marks work on.
const codeStudioGitFileLimit = 2 << 20

type codeStudioGitFile struct {
	Status     string `json:"status"`
	Path       string `json:"path"`
	Ref        string `json:"ref"`
	Commit     string `json:"commit"` // "" for the index
	Blob       string `json:"blob"`
	IndexBlob  string `json:"index_blob"` // "" when not tracked or in conflict
	Mode       string `json:"mode"`
	Size       int64  `json:"size"`
	Content    string `json:"content"`
	Binary     bool   `json:"binary"`
	Truncated  bool   `json:"truncated"` // over codeStudioGitFileLimit
	Missing    bool   `json:"missing"`
	Unchanged  bool   `json:"unchanged"` // blob equals known
	Submodule  bool   `json:"submodule"`
	Conflicted bool   `json:"conflicted"`
}

// handleGitFile is GET /api/code-studio/git/file?ref=&path=&known=.
func (h codeStudioHandlers) handleGitFile(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	query := r.URL.Query()
	rel, ok := h.gitPath(w, r, query.Get("path"))
	if !ok {
		return
	}
	file := codeStudioGitFile{Status: "ok", Path: rel, Ref: query.Get("ref")}
	stage := -1
	var rev codeStudioGitRevision
	if index, found := strings.CutPrefix(file.Ref, ":"); found && len(index) == 1 && strings.Contains("0123", index) {
		stage = int(index[0] - '0')
	} else {
		var err error
		if rev, err = parseCodeStudioGitRevision(file.Ref); err != nil {
			h.writeGitError(w, r, err)
			return
		}
	}
	b, err := h.gitBackendFor(r)
	if err == nil {
		err = file.load(r.Context(), b, stage, rev, query.Get("known"))
	}
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	writeJSON(w, file)
}

// load fills the answer. stage is the index stage to read, or -1 to read rev.
func (file *codeStudioGitFile) load(ctx context.Context, b codeStudioBackend, stage int, rev codeStudioGitRevision, known string) error {
	entries, err := codeStudioGitIndexEntries(ctx, b, file.Path)
	if err != nil {
		return err
	}
	var entry *codeStudioGitEntry
	for i := range entries {
		if entries[i].Stage == 0 {
			file.IndexBlob = entries[i].Hash
		} else {
			file.Conflicted = true
		}
		if entries[i].Stage == stage {
			entry = &entries[i]
		}
	}
	if stage < 0 {
		if file.Commit, err = rev.Commit(ctx, b); err != nil {
			return err
		}
		if file.Commit != "" {
			if entry, err = codeStudioGitTreeEntry(ctx, b, file.Commit, file.Path); err != nil {
				return err
			}
		}
	}
	if entry == nil {
		file.Missing = true
		return nil
	}
	file.Blob, file.Mode, file.Size = entry.Hash, entry.Mode, entry.Size
	if entry.Mode == codeStudioGitModeSubmodule {
		file.Submodule = true
		return nil
	}
	if known == file.Blob {
		file.Unchanged = true
		return nil
	}
	if stage >= 0 {
		size, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "cat-file", "-s", entry.Hash)
		if err != nil {
			return err
		}
		if file.Size, err = strconv.ParseInt(strings.TrimSpace(size), 10, 64); err != nil {
			return errCodeStudioGitUnreadable
		}
	}
	if file.Size > codeStudioGitFileLimit {
		file.Truncated = true
		return nil
	}
	content, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "cat-file", "blob", file.Blob)
	if err != nil {
		return err
	}
	data := []byte(content)
	if int64(len(data)) != file.Size || codeStudioGitBlobID(data, len(file.Blob)) != file.Blob {
		return errCodeStudioGitUnreadable
	}
	if file.Binary = bytes.IndexByte(data, 0) >= 0 || !utf8.Valid(data); !file.Binary {
		file.Content = content
	}
	return nil
}

// codeStudioGitTreeEntry finds a file, link or submodule in a commit; nil when there is none.
func codeStudioGitTreeEntry(ctx context.Context, b codeStudioBackend, commit, rel string) (*codeStudioGitEntry, error) {
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "ls-tree", "-z", "-l", commit, "--", rel)
	if err != nil {
		return nil, err
	}
	for _, record := range strings.Split(output, "\x00") {
		meta, path, ok := strings.Cut(record, "\t")
		fields := strings.Fields(meta)
		if !ok || path != rel || len(fields) != 4 || fields[1] == "tree" || !codeStudioGitObjectPattern.MatchString(fields[2]) {
			continue
		}
		entry := codeStudioGitEntry{Mode: fields[0], Hash: fields[2]}
		if fields[1] == "blob" {
			if fields[3] == "BAD" { // a partial clone, and reading loads nothing
				return nil, errCodeStudioGitObjectMissing
			}
			if entry.Size, err = strconv.ParseInt(fields[3], 10, 64); err != nil {
				return nil, errCodeStudioGitUnreadable
			}
		}
		return &entry, nil
	}
	return nil, nil
}

// handleGitStageContent is POST /api/code-studio/git/stage-content: the new index content of one file.
func (h codeStudioHandlers) handleGitStageContent(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path         string  `json:"path"`
		ExpectedBlob string  `json:"expected_blob"`
		Content      *string `json:"content"`
	}
	if !h.gitPost(w, r, &body) {
		return
	}
	rel, ok := h.gitPath(w, r, body.Path)
	if !ok {
		return
	}
	expected := strings.ToLower(body.ExpectedBlob)
	if body.Content == nil || !codeStudioGitObjectPattern.MatchString(expected) {
		h.writeGitError(w, r, codeStudioGitError(http.StatusBadRequest, "invalid_request", "expected_blob and content are required."))
		return
	}
	if len(*body.Content) > codeStudioGitFileLimit {
		h.writeGitError(w, r, codeStudioGitError(http.StatusRequestEntityTooLarge, "file_too_large", "This file is too large to stage single changes."))
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	blob, err := codeStudioGitStageContent(r.Context(), b, rel, expected, []byte(*body.Content))
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	writeJSON(w, map[string]string{"status": "ok", "path": rel, "blob": blob})
}

// codeStudioGitStageContent replaces the index content of one tracked text file, but only
// while the index still holds expected. The mode always stays the one of the index.
func codeStudioGitStageContent(ctx context.Context, b codeStudioBackend, rel, expected string, content []byte) (string, error) {
	entries, err := codeStudioGitIndexEntries(ctx, b, rel)
	if err != nil {
		return "", err
	}
	if len(entries) == 0 {
		return "", errCodeStudioGitDiffChanged
	}
	entry := entries[0]
	switch {
	case entry.Stage != 0:
		return "", codeStudioGitError(http.StatusConflict, "git_file_conflicted", "Resolve the conflict in this file first.")
	case entry.Mode != codeStudioGitModeFile && entry.Mode != codeStudioGitModeExecutable:
		return "", errCodeStudioGitSpecialFile
	case entry.Hash != expected:
		return "", errCodeStudioGitDiffChanged
	}
	// The content already has the form of the index. These attributes make the two forms
	// differ by more than line endings (LFS, encryption, $Id$, UTF-16), so part of the
	// working file cannot simply be put into the index.
	filters, err := codeStudioGitAttributes(ctx, b, rel, "filter", "ident", "working-tree-encoding")
	if err != nil {
		return "", err
	}
	if len(filters) > 0 {
		return "", codeStudioGitError(http.StatusConflict, "git_filtered_file", "Git converts this file. Stage the whole file instead.")
	}
	blob := codeStudioGitBlobID(content, len(expected))
	if blob == expected {
		return blob, nil
	}
	prefix, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "rev-parse", "--show-prefix")
	if err != nil {
		return "", err
	}
	stored, err := codeStudioGitOutput(ctx, b, content, codeStudioGitTimeout, "hash-object", "-w", "--no-filters", "--stdin")
	if err != nil {
		return "", err
	}
	if stored.ExitCode != 0 {
		return "", codeStudioGitFailure(stored)
	}
	if strings.TrimSpace(stored.Output) != blob {
		return "", errCodeStudioGitUnreadable
	}
	patch := codeStudioGitSwapPatch(strings.TrimSuffix(prefix, "\n")+rel, entry.Mode, expected, blob)
	result, err := codeStudioGitOutput(ctx, b, patch, codeStudioGitTimeout, "apply", "--cached", "--whitespace=nowarn", "-")
	if err != nil {
		return "", err
	}
	if result.ExitCode != 0 {
		for _, changed := range []string{"does not apply", "does not exist in index", "wrong type"} {
			if strings.Contains(result.Output, changed) {
				return "", errCodeStudioGitDiffChanged
			}
		}
		return "", codeStudioGitFailure(result)
	}
	return blob, nil
}

// codeStudioGitSwapPatch replaces one blob of the index by another that is already in the
// object database. For a binary patch with full object names, git apply takes the index
// lock first, compares the current entry with the old name and reads the new object by
// its name; the payload is never used. That is a compare-and-swap: update-index would
// overwrite what another process staged between a check and the write.
func codeStudioGitSwapPatch(fullPath, mode, from, to string) []byte {
	name := codeStudioGitQuotePath(fullPath)
	return []byte("diff --git \"a/" + name + "\" \"b/" + name + "\"\n" +
		"index " + from + ".." + to + " " + mode + "\n" +
		"GIT binary patch\nliteral 0\nHcmV?d00001\n\n")
}

// codeStudioGitQuotePath escapes a path for the inside of a quoted name in a patch header.
func codeStudioGitQuotePath(path string) string {
	var out strings.Builder
	for i := 0; i < len(path); i++ {
		switch c := path[i]; {
		case c == '"' || c == '\\':
			out.WriteByte('\\')
			out.WriteByte(c)
		case c < 0x20 || c >= 0x7f:
			fmt.Fprintf(&out, "\\%03o", c)
		default:
			out.WriteByte(c)
		}
	}
	return out.String()
}
