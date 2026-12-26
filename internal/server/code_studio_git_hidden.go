package server

import (
	"context"
	_ "embed"
	"slices"
)

//go:embed code_studio_git_hidden.sh
var codeStudioGitHiddenScript string

// protectCodeStudioGitHidden keeps a command from replacing files whose changes the user has
// hidden from Git: no status shows them, so nobody would notice. settings belong to the
// command. done has to be called when it has ended.
func (h codeStudioHandlers) protectCodeStudioGitHidden(ctx context.Context, b codeStudioBackend) (settings []string, done func(), err error) {
	command := slices.Concat(codeStudioGitAllowed(b), []string{"sh", "-c", codeStudioGitLook + codeStudioProgram(codeStudioGitHiddenScript), "aurago-hidden"}, codeStudioGitIn(codeStudioGitHere(b)))
	result, err := codeStudioGitRun(withCodeStudioExecLimit(ctx, codeStudioKeepNames), b, codeStudioGitReadEnv, codeStudioGitStdoutScript, nil, codeStudioGitTimeout, command...)
	if err == nil && result.ExitCode != 0 {
		err = codeStudioGitFailure(result)
	}
	if err != nil || result.Output == "" {
		return nil, func() {}, err
	}
	settings = []string{"-c", "core.sparseCheckout=false"}
	return settings, func() {
		args := slices.Concat(settings, []string{"update-index", "--no-skip-worktree", "-z", "--stdin"})
		result, err := codeStudioGitRun(context.WithoutCancel(ctx), b, nil, `exec "$@"`, []byte(result.Output), codeStudioGitTimeout, codeStudioGitIn(codeStudioGitHere(b), args...)...)
		if err == nil && result.ExitCode != 0 {
			err = codeStudioGitFailure(result)
		}
		if err != nil { // the files stay as they are and hidden, only more so
			h.warnCodeStudioFiles("code studio could not take the protection of hidden changes back", "error", err)
		}
	}, nil
}
