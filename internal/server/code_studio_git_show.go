package server

import (
	"fmt"
	"net/http"
	"strings"
)

// One commit with its files and its patch.

// codeStudioGitShowFormat ends with a record separator; the --name-status list follows it.
const codeStudioGitShowFormat = "--format=%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1e"

type codeStudioGitFileChange struct {
	Path    string `json:"path"`
	Status  string `json:"status"`
	OldPath string `json:"old_path,omitempty"` // of a rename or copy
}

type codeStudioGitCommit struct {
	Status    string                    `json:"status"`
	Hash      string                    `json:"hash"`
	Short     string                    `json:"short"`
	Parents   []string                  `json:"parents"`
	Author    string                    `json:"author"`
	Email     string                    `json:"email"`
	Date      string                    `json:"date"`
	Subject   string                    `json:"subject"`
	Body      string                    `json:"body"`
	Files     []codeStudioGitFileChange `json:"files"`
	Diff      string                    `json:"diff"`
	Truncated bool                      `json:"truncated"`
}

// parseGitShowMeta reads `git show --name-status` with codeStudioGitShowFormat.
func parseGitShowMeta(output string) (codeStudioGitCommit, error) {
	head, rest, found := strings.Cut(output, "\x1e")
	fields := strings.SplitN(head, "\x1f", 8)
	if !found || len(fields) != 8 {
		return codeStudioGitCommit{}, fmt.Errorf("unexpected git show output")
	}
	commit := codeStudioGitCommit{
		Hash:    strings.TrimSpace(fields[0]),
		Short:   strings.TrimSpace(fields[1]),
		Parents: strings.Fields(fields[2]),
		Author:  fields[3],
		Email:   fields[4],
		Date:    strings.TrimSpace(fields[5]),
		Subject: fields[6],
		Body:    strings.TrimSpace(fields[7]),
		Files:   []codeStudioGitFileChange{},
	}
	for _, line := range strings.Split(rest, "\n") {
		parts := strings.Split(strings.TrimRight(line, "\r"), "\t")
		if len(parts) < 2 || parts[0] == "" {
			continue
		}
		// Renames and copies list the old and the new path; the new one is the last field.
		file := codeStudioGitFileChange{Path: codeStudioGitUnquotePath(parts[len(parts)-1]), Status: parts[0][:1]}
		if len(parts) == 3 {
			file.OldPath = codeStudioGitUnquotePath(parts[1])
		}
		commit.Files = append(commit.Files, file)
	}
	return commit, nil
}

// codeStudioGitShowArgs compares a merge with its first parent, like the graph draws it,
// and never runs a diff or text conversion program that the repository names. The hash
// holds hex digits only, so it can never be read as an option; "--" ends the revisions.
func codeStudioGitShowArgs(hash string, args ...string) []string {
	show := []string{"-c", "core.quotePath=false", "show", "--no-color", "--no-show-signature", "--no-ext-diff", "--no-textconv",
		"--encoding=UTF-8", "-m", "--first-parent", "-M"}
	return append(append(show, args...), hash, "--")
}

// handleGitShow is GET /api/code-studio/git/show?hash=.
func (h codeStudioHandlers) handleGitShow(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	name := strings.TrimSpace(r.URL.Query().Get("hash"))
	if !codeStudioGitHashPattern.MatchString(name) {
		h.writeGitError(w, r, errCodeStudioGitInvalidRef)
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	hash, _, err := codeStudioGitCommitOf(r.Context(), b, name)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	meta, err := codeStudioGitRead(r.Context(), b, codeStudioGitTimeout, codeStudioGitShowArgs(hash, "--name-status", codeStudioGitShowFormat)...)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	commit, err := parseGitShowMeta(meta)
	if err != nil {
		h.writeGitError(w, r, codeStudioGitFailure(codeStudioExecResult{Output: err.Error()}))
		return
	}
	command := append([]string{"git", "-C", b.Info().Root, "--literal-pathspecs"}, codeStudioGitShowArgs(hash, "--format=", "--patch")...)
	patch, cut, err := codeStudioGitBounded(r.Context(), b, codeStudioGitShowDiffLimit, codeStudioGitTimeout, command...)
	if err == nil && patch.ExitCode != 0 {
		err = codeStudioGitFailure(patch)
	}
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	commit.Status = "ok"
	commit.Diff, commit.Truncated = strings.TrimLeft(patch.Output, "\n"), cut
	if cut {
		// End at a complete line.
		commit.Diff = strings.ToValidUTF8(commit.Diff[:strings.LastIndexByte(commit.Diff, '\n')+1], "")
	}
	writeJSON(w, commit)
}
