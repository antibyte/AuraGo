package server

import (
	"context"
	_ "embed"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

// What waits in a repository: a merge, a rebase, a cherry-pick or a revert that has stopped.

//go:embed code_studio_git_operation.sh
var codeStudioGitOperationScript string

var codeStudioGitOperationSteps = strings.TrimSuffix(codeStudioGitStateScript, "exit 0") + codeStudioProgram(codeStudioGitOperationScript)

// codeStudioGitChangesScript prints "changed" if tracked files differ from the index, "staged" if
// the index differs from HEAD, and "off" if a program that converts files was switched off for the
// answer. It goes on its own: with the script above it is too long for some SSH hosts.
var codeStudioGitChangesScript = codeStudioGitLook + `cd "$3" || exit 1
if [ -z "$("$@" rev-parse --verify --quiet HEAD 2>/dev/null)" ]; then exit 0; fi
ask_programs "$3"
look "$@" diff --no-ext-diff --quiet --ignore-submodules 2>/dev/null || echo changed
"$@" diff --no-ext-diff --cached --quiet --ignore-submodules 2>/dev/null || echo staged
if [ -n "$off" ]; then echo off; fi
exit 0`

var errCodeStudioGitOperationDamaged = codeStudioGitError(http.StatusConflict, "git_operation_damaged", "The notes of Git about the running operation are damaged. End it in the terminal.")

const (
	codeStudioGitMerge  = "merge"
	codeStudioGitRebase = "rebase"
	codeStudioGitPick   = "cherry-pick"
	codeStudioGitRevert = "revert"

	// codeStudioGitConflictPaths is how many files with a conflict an answer names.
	codeStudioGitConflictPaths = 1000
)

type codeStudioGitConflictList struct {
	Count int      `json:"count"`
	Paths []string `json:"paths"` // from the root of the repository
}

type codeStudioGitOperationState struct {
	codeStudioGitRepoState
	Kind        string // one of the four, "am" or "bisect" for what only the terminal can end, "" for nothing
	Step, Steps int    // of a rebase
	Rebasing    string // the full name of the branch that a rebase moves, "" for a detached HEAD
	Original    string // the commit that it was on, also before a sequence of cherry-picks or reverts
	Onto        string // the commit that a rebase began with
	Sequence    bool   // more commits can wait behind this one; only the terminal begins such a thing
	Other       string // the commit that is merged, replayed, picked or reverted
	Message     string // for the commit that ends it
	Conflicts   codeStudioGitConflictList
	Identity    bool // Git knows who commits
	Hooks       []string

	// Only readCodeStudioGitOperationAndChanges knows these two.
	Changed bool // tracked files differ from the index, and not only because a program is switched off
	Staged  bool // the index differs from HEAD
}

func readCodeStudioGitOperation(ctx context.Context, b codeStudioBackend) (codeStudioGitOperationState, error) {
	state := codeStudioGitOperationState{Conflicts: codeStudioGitConflictList{Paths: []string{}}}
	result, err := codeStudioGitScript(withCodeStudioExecLimit(ctx, codeStudioKeepNames), b, codeStudioGitOperationSteps, nil, codeStudioGitTimeout)
	if err != nil {
		return state, err
	}
	if result.ExitCode != 0 {
		return state, codeStudioGitFailure(result)
	}
	facts, conflicts, _ := strings.Cut(result.Output, "\x00unmerged=\x00")
	if state.codeStudioGitRepoState, err = parseCodeStudioGitState(facts); err != nil {
		return state, err
	}
	if !state.parse(facts) {
		return state, errCodeStudioGitOperationDamaged
	}
	state.Conflicts.parse(conflicts)
	return state, nil
}

// readCodeStudioGitOperationAndChanges is for whoever starts, ends or judges an operation.
func readCodeStudioGitOperationAndChanges(ctx context.Context, b codeStudioBackend) (codeStudioGitOperationState, error) {
	state, err := readCodeStudioGitOperation(ctx, b)
	if err != nil {
		return state, err
	}
	result, err := codeStudioGitLooking(ctx, b, codeStudioGitChangesScript)
	if err != nil {
		return state, err
	}
	if result.ExitCode != 0 {
		return state, codeStudioGitFailure(result)
	}
	found := strings.Fields(result.Output)
	state.Changed = slices.Contains(found, "changed") && !slices.Contains(found, "off")
	state.Staged = slices.Contains(found, "staged")
	return state, nil
}

// parse returns false if a commit has no name of a commit. These names come from files that
// everybody can write who can write into the project, and become arguments of Git.
func (s *codeStudioGitOperationState) parse(facts string) bool {
	found := map[string]string{}
	for _, record := range strings.Split(facts, "\x00") {
		key, value, _ := strings.Cut(record, "=")
		switch key {
		case "running":
			found[value] = "running"
		case "hook":
			s.Hooks = append(s.Hooks, value)
		default:
			found[key] = strings.TrimSpace(value)
		}
	}
	s.Step, _ = strconv.Atoi(found["step"])
	s.Steps, _ = strconv.Atoi(found["steps"])
	s.Original, s.Onto, s.Message = found["original"], found["onto"], found["message"]
	s.Sequence = found["sequencer"] != ""
	s.Identity = found["identity"] != ""
	if name := found["rebasing"]; strings.HasPrefix(name, "refs/heads/") {
		s.Rebasing = name
	}
	switch {
	case found["mail"] != "":
		s.Kind = "am"
	case found["rebase-merge"] != "" || found["rebase-apply"] != "":
		s.Kind, s.Other = codeStudioGitRebase, found["REBASE_HEAD"]
	case found["MERGE_HEAD"] != "":
		s.Kind = codeStudioGitMerge
		s.Other, _, _ = strings.Cut(found["MERGE_HEAD"], "\n")
	case found["CHERRY_PICK_HEAD"] != "":
		s.Kind, s.Other = codeStudioGitPick, found["CHERRY_PICK_HEAD"]
	case found["REVERT_HEAD"] != "":
		s.Kind, s.Other = codeStudioGitRevert, found["REVERT_HEAD"]
	case strings.HasPrefix(found["todo"], "revert"):
		s.Kind = codeStudioGitRevert
	case found["sequencer"] != "":
		s.Kind = codeStudioGitPick
	case found["BISECT_LOG"] != "":
		s.Kind = "bisect"
	default:
		s.Message = "" // a revert without effect leaves one behind
	}
	return !slices.ContainsFunc([]string{s.Original, s.Onto, s.Other}, func(name string) bool {
		return name != "" && !codeStudioGitObjectPattern.MatchString(name)
	})
}

// parse reads the output of git ls-files -u -z.
func (l *codeStudioGitConflictList) parse(output string) {
	last := ""
	for _, record := range strings.Split(output, "\x00") {
		if _, path, ok := strings.Cut(record, "\t"); ok && path != last {
			last = path
			l.Count++
			if len(l.Paths) < codeStudioGitConflictPaths {
				l.Paths = append(l.Paths, path)
			}
		}
	}
}

// branch is the short name of the branch that the operation belongs to.
func (s *codeStudioGitOperationState) branch() string {
	name := s.Branch
	if s.Kind == codeStudioGitRebase && s.Rebasing != "" {
		name = s.Rebasing
	}
	return strings.TrimPrefix(name, "refs/heads/")
}

// hook reports whether the repository has one that can refuse an operation of this kind.
func (s *codeStudioGitOperationState) hook(kind, action string) bool {
	names := []string{"prepare-commit-msg"}
	switch {
	case action != "start":
		names = append(names, "pre-commit", "commit-msg")
	case kind == codeStudioGitMerge:
		names = append(names, "pre-merge-commit", "commit-msg")
	case kind == codeStudioGitRebase:
		names = append(names, "pre-rebase", "commit-msg")
	}
	return slices.ContainsFunc(names, func(name string) bool { return slices.Contains(s.Hooks, name) })
}

// ours reports whether the routes can end what waits.
func (s *codeStudioGitOperationState) ours() bool {
	return slices.Contains([]string{codeStudioGitMerge, codeStudioGitRebase, codeStudioGitPick, codeStudioGitRevert}, s.Kind)
}

// in puts the state into an answer.
func (s *codeStudioGitOperationState) in(answer map[string]any) map[string]any {
	answer["operation"], answer["head"], answer["branch"] = s.Kind, s.Head, s.branch()
	answer["step"], answer["steps"], answer["conflicts"] = s.Step, s.Steps, s.Conflicts
	return answer
}

// handleGitOperation is GET and POST /api/code-studio/git/operation. GET tells what waits
// and, with ref=, what a merge of this branch or a rebase onto it would do.
func (h codeStudioHandlers) handleGitOperation(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		h.runGitOperation(w, r)
		return
	}
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	state, err := readCodeStudioGitOperation(r.Context(), b)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	answer := state.in(map[string]any{"status": "ok", "message": state.Message})
	if ref := r.URL.Query().Get("ref"); ref != "" {
		target, err := describeCodeStudioGitTarget(r.Context(), b, state.Head, ref)
		if err != nil {
			h.writeGitError(w, r, err)
			return
		}
		answer["target"] = target
	}
	writeJSON(w, answer)
}

// codeStudioGitTarget compares HEAD with a commit that somebody wants to merge or to rebase
// onto.
type codeStudioGitTarget struct {
	Hash   string `json:"hash"`
	Ahead  int    `json:"ahead"`  // commits that only HEAD has: a rebase makes them anew
	Behind int    `json:"behind"` // commits that a merge brings
	// RemoteContains: a remote has some of the commits that a rebase would replace.
	RemoteContains bool `json:"remote_contains"`
}

func describeCodeStudioGitTarget(ctx context.Context, b codeStudioBackend, head, name string) (codeStudioGitTarget, error) {
	if head == "" {
		return codeStudioGitTarget{}, errCodeStudioGitNoCommit
	}
	found, err := findCodeStudioGitCommit(ctx, b, name)
	if err != nil {
		return codeStudioGitTarget{}, err
	}
	target, err := compareCodeStudioGitTarget(ctx, b, head, found.Hash)
	if err != nil || target.Ahead == 0 {
		return target, err
	}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "rev-list", "--count", head, "^"+found.Hash, "--not", "--remotes", "--")
	own, _ := strconv.Atoi(strings.TrimSpace(output))
	target.RemoteContains = own < target.Ahead
	return target, err
}

func compareCodeStudioGitTarget(ctx context.Context, b codeStudioBackend, head, hash string) (codeStudioGitTarget, error) {
	target := codeStudioGitTarget{Hash: hash}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "rev-list", "--left-right", "--count", head+"..."+hash, "--")
	if err != nil {
		return target, err
	}
	counts := strings.Fields(output)
	if len(counts) != 2 {
		return target, codeStudioGitFailure(codeStudioExecResult{Output: "unexpected count"})
	}
	target.Ahead, _ = strconv.Atoi(counts[0])
	target.Behind, _ = strconv.Atoi(counts[1])
	return target, nil
}
