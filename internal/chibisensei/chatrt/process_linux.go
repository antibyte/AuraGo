//go:build linux

package chatrt

import (
	"os/exec"
	"runtime"
	"syscall"
)

// startProcess starts the command with a parent-death signal, so the kernel kills the server when AuraGo dies
// (also after kill -9).
//
// Pdeathsig fires when the OS thread that created the child exits, not when the process does. The child is
// therefore started and waited for by one goroutine that locks its OS thread and never unlocks it: the thread
// lives exactly as long as the child (Wait returns, the goroutine ends, the locked thread is retired by the
// runtime). Any other goroutine would be free to let its thread exit while the child still runs.
func startProcess(cmd *exec.Cmd) (*procHandle, error) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.Pdeathsig = syscall.SIGKILL
	type started struct {
		h   *procHandle
		err error
	}
	ch := make(chan started, 1)
	go func() {
		runtime.LockOSThread() // deliberately never unlocked, see above
		if err := cmd.Start(); err != nil {
			ch <- started{err: err}
			return
		}
		h := &procHandle{done: make(chan struct{}), kill: cmd.Process.Kill, pid: cmd.Process.Pid}
		ch <- started{h: h}
		h.err = cmd.Wait()
		close(h.done)
	}()
	r := <-ch
	return r.h, r.err
}
