package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os/exec"
	"slices"
	"strings"
	"testing"

	"golang.org/x/crypto/ssh"
)

// Programs of a codeStudioKeepBench whose output passes on while it comes, as Docker and an
// SSH server do it: with standard error of its own, and without a reader the program ends.

func (c realContainer) real(text string) string {
	if rest, ok := strings.CutPrefix(text, codeStudioWorkspaceRoot); ok && (rest == "" || rest[0] == '/') {
		return c.root + rest
	}
	return text
}

func (c realContainer) StartProcess(_ context.Context, _ string, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	argv := slices.Clone(spec.Argv)
	for i, arg := range argv {
		argv[i] = c.real(arg)
	}
	cmd := exec.Command(argv[0], argv[1:]...)
	cmd.Dir = c.real(codeStudioProcessCwd(spec))
	cmd.Env = append(studioGitWatched(), codeStudioProcessEnv(spec)...)
	output, outputErr := cmd.StdoutPipe()
	complaints, complaintsErr := cmd.StderrPipe()
	if err := errors.Join(outputErr, complaintsErr, cmd.Start()); err != nil {
		return nil, err
	}
	return &realProcess{Reader: output, output: output, complaints: complaints, cmd: cmd}, nil
}

func (c realContainer) EndProcesses(ctx context.Context, _ string, request codeStudioEndRequest) (codeStudioLeft, error) {
	if request.Mode == codeStudioEndSweep {
		return codeStudioLeft{}, nil // without a container it would end the programs of other tests
	}
	argv := request.argv()
	output, err := exec.CommandContext(ctx, argv[0], argv[1:]...).Output()
	if left, ok := parseCodeStudioEndGroup(string(output)); ok {
		return left, nil
	}
	return codeStudioLeft{}, errors.Join(err, errors.New("no count"))
}

type realProcess struct {
	io.Reader
	output, complaints io.ReadCloser
	cmd                *exec.Cmd
}

func (p *realProcess) Write(data []byte) (int, error)         { return len(data), nil }
func (p *realProcess) CloseWrite() error                      { return nil }
func (p *realProcess) Resize(context.Context, int, int) error { return nil }
func (p *realProcess) Stderr() io.Reader                      { return p.complaints }
func (p *realProcess) Close() error                           { return errors.Join(p.output.Close(), p.complaints.Close()) }
func (p *realProcess) Wait(context.Context) (*int, error) {
	_ = p.cmd.Wait()
	code := projectTestExit(p.cmd)
	return &code, nil
}

// pipeStudioCommand is codeStudioSSHFixture.pipe with a real shell.
func pipeStudioCommand(line string, channel ssh.Channel) {
	cmd := exec.Command("sh", "-c", line)
	cmd.Stdout, cmd.Stderr, cmd.Env = channel, channel.Stderr(), studioGitWatched()
	_ = cmd.Run()
	_, _ = channel.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{uint32(projectTestExit(cmd))}))
	_ = channel.Close()
}

// onBothWorkspaces runs a test for the container and for an SSH host, there also with the
// shell and the tools of BusyBox.
func onBothWorkspaces(t *testing.T, test func(t *testing.T, b *codeStudioKeepBench)) {
	t.Run("container", func(t *testing.T) { test(t, newCodeStudioKeepBench(t, false)) })
	t.Run("ssh", func(t *testing.T) { test(t, newCodeStudioKeepBench(t, true)) })
	t.Run("busybox", func(t *testing.T) {
		b := newCodeStudioKeepBench(t, true)
		useBusyBox(t)
		test(t, b)
	})
}

// studioGitFails runs a Git command that is expected to fail and returns its exit code.
func studioGitFails(t *testing.T, dir string, args ...string) int {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	if output, err := cmd.CombinedOutput(); err == nil {
		t.Fatalf("git %q has worked: %s", args, output)
	}
	return cmd.ProcessState.ExitCode()
}

// lines reads an answer that has one object in each line.
func (b *codeStudioHistoryBench) lines(path string) (paths []string, last codeStudioFileListEnd) {
	b.t.Helper()
	rec := b.send(b.one, http.MethodGet, path, nil)
	if rec.Code != http.StatusOK || !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/x-ndjson") {
		b.t.Fatalf("%s = %d %s", path, rec.Code, rec.Body)
	}
	decoder := json.NewDecoder(rec.Body)
	for last.Status == "" {
		var line struct {
			Paths []string
			codeStudioFileListEnd
		}
		if err := decoder.Decode(&line); err != nil {
			b.t.Fatalf("%s: %v after %d names", path, err, len(paths))
		}
		paths, last = append(paths, line.Paths...), line.codeStudioFileListEnd
	}
	if decoder.More() || last.Count != len(paths) {
		b.t.Fatalf("%s: %d names, the last line says %+v", path, len(paths), last)
	}
	return paths, last
}
