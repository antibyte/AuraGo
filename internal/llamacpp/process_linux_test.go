//go:build linux

package llamacpp

import (
	"bufio"
	"errors"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestStartProcessReportsExit(t *testing.T) {
	h, err := StartChild(exec.Command("/bin/sh", "-c", "exit 3"))
	if err != nil {
		t.Fatal(err)
	}
	select {
	case <-h.done:
	case <-time.After(5 * time.Second):
		t.Fatal("done did not close")
	}
	var ee *exec.ExitError
	if !errors.As(h.err, &ee) || ee.ExitCode() != 3 {
		t.Fatalf("handle error %v, want exit code 3", h.err)
	}
}

func TestStartProcessKill(t *testing.T) {
	h, err := StartChild(exec.Command("/bin/sleep", "60"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = syscall.Kill(h.pid, syscall.SIGKILL) })
	if err := h.kill(); err != nil {
		t.Fatal(err)
	}
	select {
	case <-h.done:
	case <-time.After(5 * time.Second):
		t.Fatal("done did not close after kill")
	}
}

// TestStartProcessHelper is the helper process of TestStartProcessParentDeathSignal; it does nothing unless
// the environment variable switches it on.
func TestStartProcessHelper(t *testing.T) {
	if os.Getenv("LLAMACPP_PDEATHSIG_HELPER") != "1" {
		return
	}
	h, err := StartChild(exec.Command("/bin/sleep", "300"))
	if err != nil {
		os.Stdout.WriteString("error " + err.Error() + "\n")
		os.Exit(1)
	}
	os.Stdout.WriteString(strconv.Itoa(h.pid) + "\n")
	select {}
}

func processGone(pid int) bool {
	if err := syscall.Kill(pid, 0); errors.Is(err, syscall.ESRCH) {
		return true
	}
	data, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
	if err != nil {
		return true
	}
	s := string(data)
	if i := strings.LastIndexByte(s, ')'); i >= 0 && i+2 < len(s) {
		return s[i+2] == 'Z'
	}
	return false
}

func TestStartProcessParentDeathSignal(t *testing.T) {
	helper := exec.Command(os.Args[0], "-test.run=^TestStartProcessHelper$")
	helper.Env = append(os.Environ(), "LLAMACPP_PDEATHSIG_HELPER=1")
	out, err := helper.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := helper.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = helper.Process.Kill(); _ = helper.Wait() })
	line := make(chan string, 1)
	go func() {
		s, _ := bufio.NewReader(out).ReadString('\n')
		line <- strings.TrimSpace(s)
	}()
	var pid int
	select {
	case s := <-line:
		pid, err = strconv.Atoi(s)
		if err != nil || pid <= 0 {
			t.Fatalf("helper printed %q", s)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("helper did not print the child pid")
	}
	t.Cleanup(func() { _ = syscall.Kill(pid, syscall.SIGKILL) })
	if err := syscall.Kill(pid, 0); err != nil {
		t.Fatalf("child not alive before the helper died: %v", err)
	}
	if err := helper.Process.Kill(); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for !processGone(pid) {
		if time.Now().After(deadline) {
			t.Fatal("child survived the death of its parent")
		}
		time.Sleep(50 * time.Millisecond)
	}
}
