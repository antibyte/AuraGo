package server

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

type codeStudioGitPatch struct {
	Status    string `json:"status"`
	Diff      string `json:"diff"`
	Truncated bool   `json:"truncated"`
	Binary    bool   `json:"binary,omitempty"`
}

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
		return codeStudioGitPatch{}, codeStudioGitFailure(result)
	}
	patch := codeStudioGitPatch{Status: "ok"}
	patch.Diff, patch.Truncated = truncateCodeStudioGitDiff(result.Output, codeStudioGitShowDiffLimit)
	patch.Binary = strings.Contains(patch.Diff, "\nBinary files ")
	return patch, nil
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
		writeCodeStudioOpError(w, errCodeStudioGitDiffChanged)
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
		if codeStudioGitRepoBelow(b) != "" {
			result, err := b.Exec(r.Context(), []string{"sh", "-c", `[ ! -L "$1" ]`, "aurago-git", codeStudioGitHere(b) + "/" + file}, "", nil, 10*time.Second)
			if err != nil {
				writeCodeStudioOpError(w, err)
				return
			}
			link = result.ExitCode != 0
		}
		if link {
			writeCodeStudioOpError(w, errCodeStudioGitSpecialFile)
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
