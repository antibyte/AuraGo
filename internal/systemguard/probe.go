package systemguard

import (
	"bytes"
	"context"
	"errors"
	"os"
	"os/exec"
	"time"

	"aurago/internal/sandbox"
)

const maxProbeOutput = 1 << 20

type probeOutput struct{ buffer bytes.Buffer }

func (b *probeOutput) Write(p []byte) (int, error) {
	if len(p) > maxProbeOutput-b.buffer.Len() {
		return 0, errors.New("local probe output exceeds limit")
	}
	return b.buffer.Write(p)
}

// probe executes a fixed system utility with no model or request supplied arguments.
func probe(ctx context.Context, exe string, environment []string, args ...string) ([]byte, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	cmd := exec.CommandContext(ctx, exe, args...)
	cmd.Env = append(sandbox.FilterEnv(os.Environ()), environment...)
	cmd.WaitDelay = time.Second
	var output probeOutput
	cmd.Stdout = &output
	err := cmd.Run()
	return output.buffer.Bytes(), err
}
