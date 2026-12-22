package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

type codeStudioGitPatch struct {
	Status    string `json:"status"`
	Diff      string `json:"diff"`
	Truncated bool   `json:"truncated"`
	Binary    bool   `json:"binary,omitempty"`
	Revision  string `json:"revision,omitempty"`
	Hunks     int    `json:"hunks,omitempty"`
	offsets   []int
}

var codeStudioGitHunkHeader = regexp.MustCompile(`(?m)^@@ -[0-9]+(,[0-9]+)? \+[0-9]+(,[0-9]+)? @@`)

// Only ordinary edits to a single regular file are eligible. In particular a
// new/deleted file, mode change, gitlink, rename or combined diff is indivisible.
func readCodeStudioGitPatch(ctx context.Context, b codeStudioBackend, file string, staged bool) (codeStudioGitPatch, error) {
	args := []string{"diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-relative",
		"--src-prefix=a/", "--dst-prefix=b/", "--unified=3"}
	if staged {
		args = append(args, "--staged")
	}
	if file != "" {
		args = append(args, "--", file)
	}
	result, err := b.Git(ctx, 30*time.Second, args...)
	if err != nil {
		return codeStudioGitPatch{}, err
	}
	if result.ExitCode != 0 {
		return codeStudioGitPatch{}, codeStudioBadRequest(codeStudioGitExecError(result.Output, "git diff failed"))
	}
	patch := codeStudioGitPatch{Status: "ok"}
	patch.Diff, patch.Truncated = truncateCodeStudioGitDiff(result.Output, codeStudioGitShowDiffLimit)
	patch.Binary = strings.Contains(patch.Diff, "\nBinary files ")
	if file == "" || patch.Truncated || patch.Binary || !utf8.ValidString(patch.Diff) ||
		!strings.HasPrefix(patch.Diff, "diff --git ") || strings.Contains(patch.Diff, "\ndiff --") {
		return patch, nil
	}
	lines := strings.SplitN(patch.Diff, "\n", 5)
	if len(lines) != 5 || !strings.HasPrefix(lines[1], "index ") ||
		!(strings.HasSuffix(lines[1], " 100644") || strings.HasSuffix(lines[1], " 100755")) ||
		!strings.HasPrefix(lines[2], "--- ") || !strings.HasPrefix(lines[3], "+++ ") ||
		codeStudioGitUnquotePath(strings.TrimSuffix(lines[2][4:], "\t")) != "a/"+file ||
		codeStudioGitUnquotePath(strings.TrimSuffix(lines[3][4:], "\t")) != "b/"+file ||
		!strings.HasPrefix(lines[4], "@@ ") {
		return patch, nil
	}
	for _, match := range codeStudioGitHunkHeader.FindAllStringIndex(patch.Diff, -1) {
		patch.offsets = append(patch.offsets, match[0])
	}
	patch.Hunks = len(patch.offsets)
	patch.offsets = append(patch.offsets, len(patch.Diff))
	patch.Revision = fmt.Sprintf("%x", sha256.Sum256([]byte(fmt.Sprintf("%t\x00%s", staged, patch.Diff))))
	return patch, nil
}

// Recompute the patch in the selected workspace. The browser never supplies
// patch bytes, paths in patch headers, command options or an index filename.
func (h codeStudioHandlers) handleGitHunk(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path     string `json:"path"`
		Staged   bool   `json:"staged"`
		Hunk     int    `json:"hunk"` // one-based
		Revision string `json:"revision"`
	}
	if !h.gitWriteRequest(w, r, &body) {
		return
	}
	rel, err := codeStudioGitRequestPath(r, body.Path)
	if coded, ok := err.(*codeStudioRemoteError); ok {
		writeCodeStudioRemoteError(w, coded)
		return
	}
	if err != nil || body.Hunk < 1 || len(body.Revision) != 64 || !codeStudioGitIsHex(body.Revision) {
		jsonError(w, "invalid hunk selection", http.StatusBadRequest)
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	patch, err := readCodeStudioGitPatch(r.Context(), b, rel, body.Staged)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if patch.Revision != body.Revision || body.Hunk > patch.Hunks {
		jsonError(w, "git_diff_changed", http.StatusConflict)
		return
	}
	selection := patch.Diff[:patch.offsets[0]] + patch.Diff[patch.offsets[body.Hunk-1]:patch.offsets[body.Hunk]]
	args := []string{"apply", "--cached", "--whitespace=nowarn"}
	if body.Staged {
		args = append(args, "--reverse")
	}
	result, err := codeStudioGitInput(r.Context(), b, []byte(selection), 30*time.Second, append(args, "-")...)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if result.ExitCode != 0 {
		jsonError(w, "git_diff_changed", http.StatusConflict)
		return
	}
	writeJSON(w, map[string]string{"status": "ok"})
}

// A normal git diff is empty for new files. Confirm the exact untracked
// record and read through the bounded workspace reader, including on SSH.
func (h codeStudioHandlers) previewGitUntracked(w http.ResponseWriter, r *http.Request, b codeStudioBackend, file string) {
	list, err := b.Git(r.Context(), 15*time.Second, "ls-files", "-z", "--others", "--exclude-standard", "--", file)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if list.ExitCode != 0 || list.Output != file+"\x00" {
		jsonError(w, "git_diff_changed", http.StatusConflict)
		return
	}
	path := codeStudioGitVirtualPath(b, file)
	info, err := b.Probe(r.Context(), path)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if info.Path != path {
		// The folder of the repository can itself be a link inside the workspace. Git listed
		// the file, so below that folder only the file could be another one.
		link := true
		if _, ok := b.(codeStudioGitRepoBackend); ok {
			result, err := b.Exec(r.Context(), []string{"sh", "-c", `[ ! -L "$1" ]`, "aurago-git", b.Info().Root + "/" + file}, "", nil, 10*time.Second)
			if err != nil {
				writeCodeStudioOpError(w, err)
				return
			}
			link = result.ExitCode != 0
		}
		if link {
			jsonError(w, "cannot preview a symbolic link", http.StatusBadRequest)
			return
		}
	}
	patch := codeStudioGitPatch{Status: "ok"}
	limit := h.maxFileSizeBytes()
	if limit > codeStudioGitShowDiffLimit {
		limit = codeStudioGitShowDiffLimit
	}
	if info.Size > limit {
		patch.Truncated = true
	} else {
		data, err := b.Read(r.Context(), path, limit)
		if err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		patch.Binary = bytes.IndexByte(data, 0) >= 0 || !utf8.Valid(data)
		if !patch.Binary {
			lines := bytes.Count(data, []byte{'\n'})
			if len(data) > 0 && data[len(data)-1] != '\n' {
				lines++
			}
			diff := fmt.Sprintf("--- /dev/null\n+++ b/%s\n@@ -0,0 +1,%d @@\n", strings.ReplaceAll(file, "\n", "\\n"), lines)
			if lines > 0 {
				diff += "+" + strings.ReplaceAll(strings.TrimSuffix(string(data), "\n"), "\n", "\n+") + "\n"
			}
			patch.Diff, patch.Truncated = truncateCodeStudioGitDiff(diff, codeStudioGitShowDiffLimit)
		}
	}
	writeJSON(w, patch)
}
