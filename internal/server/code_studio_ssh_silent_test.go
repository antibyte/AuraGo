package server

import (
	"context"
	"errors"
	"io"
	"net/http"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

// A host that keeps its connection but stops answering must hold up nothing: not the
// caller, not another workspace, and no goroutine.

// newSilentSSHTest returns a host with a patience of its callers in milliseconds.
func newSilentSSHTest(t *testing.T, patience time.Duration) (*codeStudioSSHFixture, *codeStudioSSHBackend) {
	t.Helper()
	unmute := make(chan struct{})
	f, b, programs := newSSHProcessTest(t, "ok 9")
	go func() {
		for range programs {
		}
	}()
	b.pool.closeAll()
	f.files = func(inner sftp.Handlers) sftp.Handlers {
		inner.FileList = muteSFTPList{inner.FileList, &f.mute, unmute}
		return inner
	}
	b.pool = newCodeStudioSSHPool(f.testDial(t), b.pool.logger)
	b.pool.patience = patience
	t.Cleanup(func() {
		close(unmute)
		b.pool.closeAll()
		waitCodeStudioLSP(t, "the goroutines of the SSH connection", func() bool { return sshTestGoroutines() == 0 })
	})
	if _, err := b.pool.get(t.Context(), "dev1", ""); err != nil {
		t.Fatal(err)
	}
	return f, b
}

// muteSFTPList does not answer questions about files while the host is mute.
type muteSFTPList struct {
	sftp.FileLister
	mute   *atomic.Bool
	unmute chan struct{}
}

func (l muteSFTPList) Filelist(r *sftp.Request) (sftp.ListerAt, error) {
	if l.mute.Load() {
		<-l.unmute
		return nil, io.ErrUnexpectedEOF
	}
	return l.FileLister.Filelist(r)
}

func sshTestGoroutines() int {
	stacks := make([]byte, 4<<20)
	count := 0
	for _, stack := range strings.Split(string(stacks[:runtime.Stack(stacks, true)]), "\n\n") {
		for _, frame := range []string{"codeStudioSSHAnswer", "awaitCodeStudioSSH", "(*codeStudioSSHConn)", "(*codeStudioSSHManaged)",
			"(*codeStudioSSHPipes)", "startCodeStudioSSHPipes", "codeStudioSSHInput", "codeStudioSFTP"} {
			if strings.Contains(stack, "server."+frame) {
				count++
				break
			}
		}
	}
	return count
}

func TestCodeStudioSilentSSHHostEndsEveryCall(t *testing.T) {
	spec := codeStudioProcessSpec{Argv: []string{"npm", "start"}, TTY: true}
	calls := map[string]func(context.Context, *codeStudioSSHBackend) error{
		"exec": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.Exec(ctx, []string{"true"}, "", nil, 0)
			return err
		},
		"terminal": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.OpenTerminal(ctx, 80, 24)
			return err
		},
		"language server": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.StartProcess(ctx, []string{"gopls"}, "")
			return err
		},
		"run": func(ctx context.Context, b *codeStudioSSHBackend) error {
			spec := spec
			spec.Tag = newSSHTestTag(t)
			_, err := b.StartManaged(ctx, spec)
			return err
		},
		"end of a run": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.EndManaged(ctx, newSSHTestTag(t))
			return err
		},
		"port": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.DialPort(ctx, 80)
			return err
		},
		"connect": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.pool.get(ctx, "dev2", "")
			return err
		},
		"list": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.List(ctx, "/workspace")
			return err
		},
		"read": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.Read(ctx, "/workspace/a", 1024)
			return err
		},
		"write": func(ctx context.Context, b *codeStudioSSHBackend) error {
			return b.Write(ctx, "/workspace/a", []byte("x"), true)
		},
		"download": func(ctx context.Context, b *codeStudioSSHBackend) error {
			_, err := b.OpenDownload(ctx, "/workspace/a")
			return err
		},
	}
	for name, call := range calls {
		t.Run(name+" without a time limit", func(t *testing.T) {
			f, b := newSilentSSHTest(t, 200*time.Millisecond)
			f.mute.Store(true)
			started := time.Now()
			if err := call(t.Context(), b); !errors.Is(err, errCodeStudioSSHSilent) {
				t.Fatalf("error = %v", err)
			}
			if waited := time.Since(started); waited > 5*time.Second {
				t.Fatalf("it took %s", waited)
			}
			waitCodeStudioLSP(t, "the end of the connection", func() bool { _, open := b.pool.connected("dev1"); return !open || name == "connect" })
		})
		t.Run(name+" with a context that ends", func(t *testing.T) {
			f, b := newSilentSSHTest(t, 2*time.Second)
			f.mute.Store(true)
			ctx, cancel := context.WithTimeout(t.Context(), 200*time.Millisecond)
			defer cancel()
			started := time.Now()
			if err := call(ctx, b); err == nil {
				t.Fatal("no error")
			}
			if waited := time.Since(started); waited > 1500*time.Millisecond {
				t.Fatalf("it took %s", waited)
			}
		})
	}
}

// The start of a run cleans up first. On a silent host that must not keep the starts of
// other workspaces waiting.
func TestCodeStudioSilentSSHHostDoesNotBlockRuns(t *testing.T) {
	f, b := newSilentSSHTest(t, 500*time.Millisecond)
	env := newRunTestServer(t)
	service, err := env.openCodeStudioRuns()
	if err != nil {
		t.Fatal(err)
	}
	runs := service.(*codeStudioRuns)
	answer := f.launch
	f.launch = func(cmd, _ string, ch ssh.Channel) { _, _ = io.WriteString(ch, "no start line"); _ = ch.Close() }
	run, err := runs.Start(t.Context(), b, codeStudioRunSpec{Command: "npm start"})
	if err != nil || run.State != codeStudioRunFailed || len(runs.unfinished) != 1 {
		t.Fatalf("run = %+v, %v, unfinished %v", run, err, runs.unfinished)
	}

	f.launch = answer
	f.mute.Store(true)
	refused := make(chan error, 1)
	started := time.Now()
	go func() {
		_, err := runs.Start(context.Background(), b, codeStudioRunSpec{Command: "npm start"})
		refused <- err
	}()
	waitCodeStudioLSP(t, "the cleanup on the silent host", func() bool {
		runs.leftoverMu.Lock()
		defer runs.leftoverMu.Unlock()
		return len(runs.cleaning) == 1
	})
	env.start(t, `{"command":"x"}`)
	if waited := time.Since(started); waited > 2*time.Second {
		t.Fatalf("the other workspace waited %s", waited)
	}
	select {
	case err := <-refused:
		requireCodeStudioError(t, err, http.StatusGatewayTimeout, "ssh_unreachable")
	case <-time.After(20 * time.Second):
		t.Fatal("the start on the silent host did not end")
	}
	runs.mu.Lock()
	entries := len(runs.entries) // the failed one and the local one
	runs.mu.Unlock()
	if entries != 2 || len(runs.unfinished) != 1 || len(runs.cleaning) != 0 {
		t.Fatalf("entries %d, unfinished %v, cleaning %v", entries, runs.unfinished, runs.cleaning)
	}

	f.mute.Store(false)
	f.exec = func(string, []byte) (string, uint32) { return "0\n", 0 }
	if run, err = runs.Start(t.Context(), b, codeStudioRunSpec{Command: "npm start"}); err != nil || run.State != codeStudioRunRunning || len(runs.unfinished) != 0 {
		t.Fatalf("run after the host is back = %+v, %v, unfinished %v", run, err, runs.unfinished)
	}
}

// A run ends and frees its place even if its host cannot be asked to end it.
func TestCodeStudioRunEndsOnSilentSSHHost(t *testing.T) {
	f, b := newSilentSSHTest(t, 200*time.Millisecond)
	env := newRunTestServer(t)
	service, err := env.openCodeStudioRuns()
	if err != nil {
		t.Fatal(err)
	}
	ended := make(chan codeStudioRun, 1)
	if _, err := service.Start(t.Context(), b, codeStudioRunSpec{Command: "npm start", OnExit: func(run codeStudioRun) { ended <- run }}); err != nil {
		t.Fatal(err)
	}
	f.mute.Store(true)
	env.revokeDesktopRuns()
	select {
	case run := <-ended:
		if run.State != codeStudioRunLost || run.ReasonCode != codeStudioRunStopIncomplete {
			t.Fatalf("run = %+v", run)
		}
	case <-time.After(20 * time.Second):
		t.Fatal("the run did not end")
	}
	env.requireNothingLeft(t)
	waitCodeStudioLSP(t, "the goroutines of the SSH connection", func() bool { return sshTestGoroutines() == 0 })
}

// A connection with a request that was not answered serves no new one. A terminal on it
// goes on, and the connection closes with the terminal.
func TestCodeStudioRetiredSSHConnection(t *testing.T) {
	f, b := newSilentSSHTest(t, 200*time.Millisecond)
	terminal, err := b.OpenTerminal(t.Context(), 80, 24)
	if err != nil {
		t.Fatal(err)
	}
	old, err := b.pool.get(t.Context(), "dev1", "")
	if err != nil {
		t.Fatal(err)
	}
	f.mute.Store(true)
	if _, err := b.List(t.Context(), "/workspace"); !errors.Is(err, errCodeStudioSSHSilent) {
		t.Fatalf("list = %v", err)
	}
	f.mute.Store(false)
	if _, err := b.Exec(t.Context(), []string{"true"}, "", nil, 0); err != nil {
		t.Fatalf("exec on a fresh connection = %v", err)
	}
	if fresh, err := b.pool.get(t.Context(), "dev1", ""); err != nil || fresh == old {
		t.Fatalf("the silent connection is still in use, %v", err)
	}
	echo := make([]byte, 5)
	if _, err := io.WriteString(terminal, "hello"); err != nil {
		t.Fatal(err)
	}
	if _, err := io.ReadFull(terminal, echo); err != nil || string(echo) != "hello" || old.dead() {
		t.Fatalf("the terminal answered %q, %v", echo, err)
	}
	_ = terminal.Close()
	waitCodeStudioLSP(t, "the end of the silent connection", old.dead)
}

// muteSFTPReads does not answer reads while the host is mute, until the connection ends.
type muteSFTPReads struct {
	sftp.FileReader
	mute *atomic.Bool
	gone chan struct{}
	held atomic.Int32
}

type muteSFTPFile struct {
	io.ReaderAt
	reads *muteSFTPReads
}

func (m *muteSFTPReads) Fileread(r *sftp.Request) (io.ReaderAt, error) {
	f, err := m.FileReader.Fileread(r)
	return muteSFTPFile{f, m}, err
}

func (f muteSFTPFile) ReadAt(p []byte, off int64) (int, error) {
	if f.reads.mute.Load() {
		f.reads.held.Add(1)
		<-f.reads.gone
		return 0, io.ErrClosedPipe
	}
	return f.ReaderAt.ReadAt(p, off)
}

// A host that falls silent in the middle of a download keeps neither the request nor the
// file, whether the client waits or leaves.
func TestCodeStudioDownloadFromASilentSSHHost(t *testing.T) {
	for _, leaves := range []bool{false, true} {
		t.Run(map[bool]string{false: "the client waits", true: "the client leaves"}[leaves], func(t *testing.T) {
			f, b := newSilentSSHTest(t, 300*time.Millisecond)
			reads := &muteSFTPReads{mute: &f.mute, gone: make(chan struct{})}
			files := &countingFiles{FileReader: reads}
			lists := f.files
			f.files = func(inner sftp.Handlers) sftp.Handlers {
				inner = lists(inner)
				reads.FileReader, inner.FileGet = inner.FileGet, files
				return inner
			}
			b.pool.closeAll()
			b.pool = newCodeStudioSSHPool(f.testDial(t), b.pool.logger)
			b.pool.patience = 300 * time.Millisecond
			t.Cleanup(b.pool.closeAll)
			c, err := b.pool.get(t.Context(), "dev1", "")
			if err != nil {
				t.Fatal(err)
			}
			go func() { <-c.done; close(reads.gone) }()
			big, err := c.sftpClient.Create(b.root + "/big.bin")
			if err != nil {
				t.Fatal(err)
			}
			if _, err := big.Write(make([]byte, 2*codeStudioSFTPReadAhead)); err != nil {
				t.Fatal(err)
			}
			_ = big.Close()

			ctx, leave := context.WithCancel(t.Context())
			defer leave()
			file, err := b.OpenDownload(ctx, "/workspace/big.bin")
			if err != nil {
				t.Fatal(err)
			}
			if _, err := io.ReadFull(file.Content, make([]byte, 100)); err != nil {
				t.Fatal(err)
			}
			f.mute.Store(true)
			want, limit := errCodeStudioSSHSilent, 5*time.Second
			if leaves {
				want, limit = context.Canceled, time.Second
				go func() {
					for reads.held.Load() == 0 && ctx.Err() == nil {
						time.Sleep(time.Millisecond)
					}
					leave()
				}()
			}
			began := time.Now()
			_, err = io.Copy(io.Discard, file.Content)
			_ = file.Close()
			if took := time.Since(began); !errors.Is(err, want) || took > limit || reads.held.Load() == 0 {
				t.Fatalf("the download ended after %s with %v, %d reads waited", took, err, reads.held.Load())
			}
			waitCodeStudioLSP(t, "the end of the connection", func() bool { return files.open.Load() == 0 && sshTestGoroutines() == 0 })
			if files.opened.Load() != 1 {
				t.Fatalf("%d files opened", files.opened.Load())
			}
		})
	}
}
