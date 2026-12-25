package server

import (
	"bufio"
	"encoding/binary"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"

	"golang.org/x/crypto/ssh"
)

// sshTestProgram is a program the fixture plays for one managed process.
type sshTestProgram struct {
	ssh.Channel
	cmd, modes string
	env        string // what came on stdin before the program started
	nonce      string
}

func (p *sshTestProgram) exit(code uint32) {
	_, _ = p.SendRequest("exit-status", false, ssh.Marshal(struct{ Code uint32 }{code}))
}

// newSSHProcessTest returns a backend whose programs answer with status and then belong
// to the test.
func newSSHProcessTest(t *testing.T, status string) (*codeStudioSSHFixture, *codeStudioSSHBackend, chan *sshTestProgram) {
	t.Helper()
	f := startCodeStudioSSHFixture(t)
	programs := make(chan *sshTestProgram, 4)
	b, _ := newCodeStudioTestSSHBackend(t, f, "/srv/app")
	f.launch = func(cmd, modes string, ch ssh.Channel) {
		_, args, _ := strings.Cut(cmd, "'aurago-run' ")
		fields := strings.Split(args, "' '") // tag, workspace, env or -, nonce, folder, argv...
		tag := strings.Trim(fields[0], "'")
		p := &sshTestProgram{Channel: ch, cmd: cmd, modes: modes, nonce: fields[3]}
		if fields[2] == "env" {
			// One reader for the whole life would take the input of the program.
			var line strings.Builder
			for one := make([]byte, 1); ; {
				if _, err := ch.Read(one); err != nil {
					return
				}
				if line.WriteByte(one[0]); one[0] == '\n' {
					if strings.TrimSpace(line.String()) == tag {
						break
					}
					p.env += line.String()
					line.Reset()
				}
			}
		}
		_, _ = io.WriteString(ch, "Welcome!\r\n[aurago-start "+p.nonce+" "+status+"]")
		programs <- p
	}
	return f, b, programs
}

func newSSHTestTag(t *testing.T) string {
	t.Helper()
	tag, err := newCodeStudioProcessTag(codeStudioProcessRun)
	if err != nil {
		t.Fatal(err)
	}
	return tag.String()
}

func TestCodeStudioSSHProcessWithTerminal(t *testing.T) {
	f, b, programs := newSSHProcessTest(t, "ok 77")
	spec := codeStudioProcessSpec{Argv: []string{"/bin/sh", "-c", "echo 'a b'"}, Cwd: "/workspace/web", TTY: true, Cols: 90, Rows: 25,
		Env: []string{"KEY=s3cr3t 'quoted'\nnext"}, Tag: newSSHTestTag(t)}
	process, err := b.StartManaged(t.Context(), spec)
	if err != nil {
		t.Fatal(err)
	}
	defer process.Close()
	p := <-programs
	if strings.Contains(p.cmd, "s3cr3t") || !strings.Contains(p.env, "s3cr3t") || !strings.HasPrefix(p.cmd, "exec 'sh' '-c' ") || !strings.Contains(p.cmd, "'/srv/app/web'") {
		t.Fatalf("command %q, stdin %q", p.cmd, p.env)
	}
	// The echo of the terminal would show the variables.
	for modes := []byte(p.modes); len(modes) >= 5; modes = modes[5:] {
		if modes[0] == ssh.ECHO && binary.BigEndian.Uint32(modes[1:]) != 0 {
			t.Error("the terminal echoes the variables")
		}
	}
	_, _ = io.WriteString(p, "$ ")
	output := make([]byte, 2)
	if _, err := io.ReadFull(process, output); err != nil || string(output) != "$ " {
		t.Fatalf("output %q %v: the greeting of the host must not appear", output, err)
	}
	if _, err := process.Write([]byte("\x03")); err != nil {
		t.Fatal(err)
	}
	if _, err := io.ReadFull(p, output[:1]); err != nil || output[0] != 3 {
		t.Fatalf("input = %q %v", output[:1], err)
	}
	if err := process.Resize(t.Context(), 120, 50); err != nil {
		t.Fatal(err)
	}
	waitCodeStudioLSP(t, "the new size", func() bool {
		f.mu.Lock()
		defer f.mu.Unlock()
		return slices.Equal(f.windows, [][2]int{{90, 25}, {120, 50}})
	})

	// The program ends although a child keeps the channel open.
	p.exit(5)
	if code, err := process.Wait(t.Context()); err != nil || code == nil || *code != 5 {
		t.Fatalf("code %v, %v", code, err)
	}
	f.exec = func(cmd string, _ []byte) (string, uint32) { return "0\n", 0 }
	if left, err := b.EndManaged(t.Context(), spec.Tag); err != nil || left.Count != 0 {
		t.Fatalf("left %+v, %v", left, err)
	}
	if end := f.lastExec(); !strings.Contains(end, "aurago-end-group") || !strings.Contains(end, spec.Tag) || !strings.Contains(end, "77") {
		t.Fatalf("end = %q", end)
	}
}

func TestCodeStudioSSHProcessWithPipes(t *testing.T) {
	_, b, programs := newSSHProcessTest(t, "ok 0")
	process, err := b.StartManaged(t.Context(), codeStudioProcessSpec{Argv: []string{"go", "test"}, Tag: newSSHTestTag(t)})
	if err != nil {
		t.Fatal(err)
	}
	defer process.Close()
	p := <-programs
	if p.env != "" || p.modes != "" {
		t.Fatalf("env %q, modes %q", p.env, p.modes)
	}
	_, _ = io.WriteString(p.Stderr(), "warning\n")
	if line, err := bufio.NewReader(process.Stderr()).ReadString('\n'); err != nil || line != "warning\n" {
		t.Fatalf("stderr %q %v", line, err)
	}
	if err := process.CloseWrite(); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Read(make([]byte, 1)); !errors.Is(err, io.EOF) {
		t.Fatalf("after CloseWrite: %v", err)
	}
	_, _ = p.SendRequest("exit-signal", false, ssh.Marshal(struct {
		Name       string
		Core       bool
		Text, Lang string
	}{"TERM", false, "", ""}))
	_ = p.Channel.Close()
	if code, err := process.Wait(t.Context()); err != nil || code == nil || *code != 143 {
		t.Fatalf("code %v, %v", code, err)
	}
}

func TestCodeStudioSSHProcessUnknownEnds(t *testing.T) {
	_, b, programs := newSSHProcessTest(t, "ok 0")
	start := func() (codeStudioManaged, *sshTestProgram) {
		process, err := b.StartManaged(t.Context(), codeStudioProcessSpec{Argv: []string{"x"}, Tag: newSSHTestTag(t)})
		if err != nil {
			t.Fatal(err)
		}
		return process, <-programs
	}
	process, p := start()
	_ = p.Channel.Close()
	if code, err := process.Wait(t.Context()); code != nil || !errors.Is(err, errCodeStudioExitUnknown) {
		t.Fatalf("code %v, %v", code, err)
	}
	_ = process.Close()

	process, _ = start()
	b.pool.closeAll()
	if code, err := process.Wait(t.Context()); code != nil || !errors.Is(err, errCodeStudioConnectionLost) {
		t.Fatalf("code %v, %v", code, err)
	}
	_ = process.Close()
}

func TestCodeStudioSSHRefusedStarts(t *testing.T) {
	_, b, _ := newSSHProcessTest(t, "command 0")
	conn, err := b.pool.get(t.Context(), "dev1", "")
	if err != nil {
		t.Fatal(err)
	}
	_, err = b.StartManaged(t.Context(), codeStudioProcessSpec{Argv: []string{"nosuch"}, Tag: newSSHTestTag(t)})
	requireCodeStudioError(t, err, http.StatusConflict, "command_not_found")
	waitCodeStudioLSP(t, "the place of the refused program", func() bool { return len(conn.longSem) == 0 })

	for range cap(conn.longSem) {
		conn.longSem <- struct{}{}
	}
	_, err = b.StartManaged(t.Context(), codeStudioProcessSpec{Argv: []string{"x"}, Tag: newSSHTestTag(t)})
	requireCodeStudioError(t, err, http.StatusTooManyRequests, "ssh_sessions_busy")
	for range cap(conn.longSem) {
		<-conn.longSem
	}
}
