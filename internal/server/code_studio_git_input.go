package server

import (
	"context"
	"time"
)

// codeStudioGitInput is codeStudioBackend.Git with stdin, for content that must never
// appear in an argument vector. Stdin is always attached: nil input is an empty file.
func codeStudioGitInput(ctx context.Context, b codeStudioBackend, stdin []byte, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	if stdin == nil {
		stdin = []byte{}
	}
	argv := append([]string{"git", "-C", b.Info().Root, "--literal-pathspecs"}, args...)
	return b.Exec(ctx, argv, "", stdin, timeout)
}
