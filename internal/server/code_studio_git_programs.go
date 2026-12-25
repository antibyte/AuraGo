package server

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// The programs that the settings of a repository name for the comparison of files, and what
// the user has said about them. code_studio_git_look.sh finds them and switches off those
// that he has not allowed. A consent is for one repository of one workspace and for exactly
// these commands: with any other one the question comes again. It binds the command and not
// the content of a file that the command starts.

const (
	codeStudioGitProgramsShown  = 20
	codeStudioGitProgramsLength = 300 // characters of one command

	// What the user has said about the programs of a repository.
	codeStudioGitProgramsAsk     = "ask"
	codeStudioGitProgramsAllowed = "allowed"
	codeStudioGitProgramsRefused = "refused"

	// codeStudioGitBlocked is the exit code of code_studio_git_look.sh when a program cannot be
	// switched off.
	codeStudioGitBlocked = 95
)

var (
	errCodeStudioGitProgramsChanged = codeStudioGitError(http.StatusConflict, "git_programs_changed", "The programs of this repository changed in the meantime. Look at them again.")
	errCodeStudioGitProgramsHidden  = codeStudioGitError(http.StatusConflict, "git_programs_hidden", "These programs cannot be shown completely, so they cannot be allowed here. Put the settings that you trust into your own Git settings.")
	errCodeStudioGitProgramsBlocked = codeStudioGitError(http.StatusConflict, "git_programs_blocked", "Git cannot show this without a program that this repository names. Allow its programs first, or remove the setting.")
)

// codeStudioGitProgram is one command in the settings of a repository, or a file with settings
// that the agent can change.
type codeStudioGitProgram struct {
	Name    string `json:"name"`             // of the filter; an extension of git-lfs is "lfs.extension.<name>", a hook "hook.<name>", a file "include", "includeif.<condition>" or "config"
	Kind    string `json:"kind"`             // clean, smudge or process, of a hook command, of a file path
	Folder  string `json:"folder,omitempty"` // of the submodule that has it, with a slash at the end
	Command string `json:"command"`          // or the file; without control characters
	Cut     bool   `json:"cut,omitempty"`
}

// codeStudioGitPrograms is the text of the script: one program in each line, the submodule or
// nothing, \x02, the setting, \x01 and the command.
type codeStudioGitPrograms string

func (p codeStudioGitPrograms) id() string {
	if p == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(p))
	return hex.EncodeToString(sum[:])
}

func (p codeStudioGitPrograms) count() int {
	if p == "" {
		return 0
	}
	return strings.Count(string(p), "\n") + 1
}

// shown returns the programs for the page and whether they are complete.
func (p codeStudioGitPrograms) shown() ([]codeStudioGitProgram, bool) {
	list, complete := []codeStudioGitProgram{}, p.count() <= codeStudioGitProgramsShown
	if p == "" {
		return list, true
	}
	for line := range strings.SplitSeq(string(p), "\n") {
		if len(list) == codeStudioGitProgramsShown {
			break
		}
		folder, line, _ := strings.Cut(line, "\x02")
		key, command, _ := strings.Cut(line, "\x01")
		at := strings.LastIndexByte(key, '.')
		one := codeStudioGitProgram{Kind: key[at+1:]}
		nameCut, folderCut := false, false
		one.Folder, folderCut = codeStudioGitProgramText(folder)
		one.Name, nameCut = codeStudioGitProgramText(strings.TrimPrefix(key[:max(at, 0)], "filter."))
		one.Command, one.Cut = codeStudioGitProgramText(command)
		one.Cut = one.Cut || nameCut || folderCut
		complete = complete && !one.Cut
		list = append(list, one)
	}
	return list, complete
}

// codeStudioGitProgramText makes a text harmless to look at. A character that nobody would
// see stays visible as a replacement: a line break begins a second command.
func codeStudioGitProgramText(text string) (string, bool) {
	text = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) || unicode.Is(unicode.Zl, r) || unicode.Is(unicode.Zp, r) {
			return utf8.RuneError
		}
		return r
	}, strings.ToValidUTF8(text, string(utf8.RuneError)))
	runes := []rune(text)
	if len(runes) <= codeStudioGitProgramsLength {
		return text, false
	}
	return string(runes[:codeStudioGitProgramsLength]), true
}

// in puts the programs into an answer, with what the user has said about them.
func (p codeStudioGitPrograms) in(answer map[string]any, consent codeStudioGitConsent) map[string]any {
	answer["programs"], _ = p.shown()
	answer["programs_id"], answer["programs_count"], answer["programs_state"] = p.id(), p.count(), consent.about(p)
	return answer
}

// codeStudioGitProgramsScript prints the programs, NUL, and then what a command says.
var codeStudioGitProgramsScript = codeStudioGitLook + `ask_programs "$3"
printf '%s\000' "$programs"
[ $# -gt ` + strconv.Itoa(len(codeStudioGitIn(""))) + ` ] || exit 0
exec 3>&1
err=$(look_last "$@" 2>&1 >&3 3>&-) && exit 0
code=$?
printf '%s' "$err"
exit "$code"`

// readCodeStudioGitPrograms runs a command that looks, and tells in the same step which
// programs the repository names. Without args it only does the latter.
func readCodeStudioGitPrograms(ctx context.Context, b codeStudioBackend, args ...string) (codeStudioGitPrograms, codeStudioExecResult, error) {
	result, err := codeStudioGitLooking(ctx, b, codeStudioGitProgramsScript, args...)
	if err != nil {
		return "", result, err
	}
	programs, output, found := strings.Cut(result.Output, "\x00")
	if !found { // the settings cannot be read
		return "", result, nil
	}
	result.Output = output
	return codeStudioGitPrograms(programs), result, nil
}

// ---- what the user has said ----

type codeStudioGitConsent struct {
	Programs codeStudioGitPrograms
	Allowed  bool
}

func (c codeStudioGitConsent) about(p codeStudioGitPrograms) string {
	switch {
	case p == "":
		return ""
	case c.Programs != p:
		return codeStudioGitProgramsAsk
	case c.Allowed:
		return codeStudioGitProgramsAllowed
	}
	return codeStudioGitProgramsRefused
}

const codeStudioGitConsentSchema = `CREATE TABLE IF NOT EXISTS code_studio_git_programs (
	workspace TEXT NOT NULL,
	repo TEXT NOT NULL,
	programs TEXT NOT NULL,
	allowed INTEGER NOT NULL,
	decided_at TEXT NOT NULL,
	PRIMARY KEY(workspace, repo))`

func (s *codeStudioWorkspaceStore) GitConsent(ctx context.Context, workspace, repo string) (codeStudioGitConsent, error) {
	var consent codeStudioGitConsent
	err := s.db.QueryRowContext(ctx, `SELECT programs, allowed FROM code_studio_git_programs WHERE workspace = ? AND repo = ?`, workspace, repo).
		Scan(&consent.Programs, &consent.Allowed)
	if errors.Is(err, sql.ErrNoRows) {
		return codeStudioGitConsent{}, nil
	}
	return consent, err
}

func (s *codeStudioWorkspaceStore) SaveGitConsent(ctx context.Context, workspace, repo string, consent codeStudioGitConsent) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO code_studio_git_programs (workspace, repo, programs, allowed, decided_at) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT(workspace, repo) DO UPDATE SET programs = excluded.programs, allowed = excluded.allowed, decided_at = excluded.decided_at`,
		workspace, repo, string(consent.Programs), consent.Allowed, s.now().Format(time.RFC3339Nano))
	if err != nil {
		return fmt.Errorf("save consent for git programs: %w", err)
	}
	return nil
}

// ForgetGitConsent takes back what the user has said about the repositories in a folder, "" for
// all of the workspace. Another project can get the same name.
func (s *codeStudioWorkspaceStore) ForgetGitConsent(ctx context.Context, workspace, folder string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM code_studio_git_programs WHERE workspace = ? AND (? = '' OR repo = ? OR substr(repo, 1, length(?) + 1) = ? || '/')`,
		workspace, folder, folder, folder, folder)
	return err
}

// forgetGitConsent is ForgetGitConsent for paths of a workspace that were moved or removed.
func (h codeStudioHandlers) forgetGitConsent(ctx context.Context, workspace string, vpaths ...string) {
	store, err := h.workspaceStore(ctx)
	for _, vpath := range vpaths {
		if err == nil {
			err = store.ForgetGitConsent(ctx, workspace, codeStudioRelativePath(vpath))
		}
	}
	if err != nil {
		h.codeStudioLogger().Warn("Code Studio could not take back which Git programs are allowed", "workspace", workspace, "error", err)
	}
}

func (h codeStudioHandlers) gitConsent(ctx context.Context, workspace, repo string) (codeStudioGitConsent, error) {
	store, err := h.workspaceStore(ctx)
	if err != nil {
		return codeStudioGitConsent{}, err
	}
	return store.GitConsent(ctx, workspace, repo)
}

// allowedGitPrograms is allowedPrograms of both backends. What cannot be read is not allowed.
func (h codeStudioHandlers) allowedGitPrograms(workspace, repo string) string {
	if h.server == nil {
		return ""
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	consent, err := h.gitConsent(ctx, workspace, repo)
	if err != nil {
		h.codeStudioLogger().Warn("Code Studio could not read which Git programs are allowed", "workspace", workspace, "error", err)
	}
	if err != nil || !consent.Allowed {
		return ""
	}
	return string(consent.Programs)
}

// handleGitPrograms is POST /api/code-studio/git/programs: the user allows the programs that
// he has seen in the status, or refuses them. Whoever may say this may run commands.
func (h codeStudioHandlers) handleGitPrograms(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopExecute) || h.rejectReadOnly(w) {
		return
	}
	var body struct {
		ID    string `json:"programs_id"`
		Allow *bool  `json:"allow"`
	}
	if !h.codeStudioBody(w, r, &body) {
		return
	}
	if body.Allow == nil || body.ID == "" {
		refuseCodeStudioRequest(w, "programs_id and allow are required.")
		return
	}
	repo, err := codeStudioGitRepoOf(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	programs, result, err := readCodeStudioGitPrograms(r.Context(), b)
	if err == nil && result.ExitCode != 0 {
		err = codeStudioGitFailure(result)
	}
	if err == nil && programs.id() != strings.ToLower(body.ID) {
		err = errCodeStudioGitProgramsChanged
	}
	if _, complete := programs.shown(); err == nil && *body.Allow && !complete {
		err = errCodeStudioGitProgramsHidden
	}
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	consent := codeStudioGitConsent{Programs: programs, Allowed: *body.Allow}
	store, err := h.workspaceStore(r.Context())
	if err == nil {
		err = store.SaveGitConsent(r.Context(), b.Info().ID, repo, consent)
	}
	if err != nil {
		h.writeGitError(w, r, codeStudioUnavailableError{err})
		return
	}
	h.notifyWorkspaceChange(b.Info().ID)
	writeJSON(w, programs.in(map[string]any{"status": "ok"}, consent))
}

// codeStudioGitUnsure reports whether a list of changes (git status --porcelain=v1 -z) has
// only such that can come from a program that was switched off. Git itself looks again, with
// its programs, before it replaces anything.
func codeStudioGitUnsure(programs codeStudioGitPrograms, allowed, changes string) bool {
	if programs == "" || string(programs) == allowed {
		return false
	}
	return !slices.ContainsFunc(strings.Split(strings.TrimSuffix(changes, "\x00"), "\x00"), func(record string) bool {
		return !strings.HasPrefix(record, " M ")
	})
}
