//go:build !windows && !linux

package llamacpp

import "os/exec"

// StartChild starts the command and returns its handle. There is no parent-death hook here (macOS has none):
// systemd and Docker end the child with AuraGo, and a hand-started AuraGo that is killed hard leaves it behind.
func StartChild(cmd *exec.Cmd) (*Child, error) {
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	h := &Child{done: make(chan struct{}), kill: cmd.Process.Kill, pid: cmd.Process.Pid}
	go func() { h.err = cmd.Wait(); close(h.done) }()
	return h, nil
}
