package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestCodeStudioRunFromStartToEnd(t *testing.T) {
	env := newRunTestServer(t)
	run, p := env.start(t, `{"name":"Dev server","kind":"run","command":"npm run dev --token=abc123","cwd":"/workspace/web","env":{"API_KEY":"s3cr3t-value","PORT":"1"},"cols":90,"rows":25}`)
	if tag, ok := parseCodeStudioProcessTag(p.spec.Tag); !ok || tag.Nonce != run.ID || tag.Kind != codeStudioProcessRun || !tag.ThisBoot() {
		t.Fatalf("tag %q of run %s", p.spec.Tag, run.ID)
	}
	if want := []string{"/bin/sh", "-c", "npm run dev --token=abc123"}; !slices.Equal(p.spec.Argv, want) || p.spec.Cwd != "/workspace/web" ||
		!p.spec.TTY || p.spec.Cols != 90 || p.spec.Rows != 25 || !slices.Equal(p.spec.Env, []string{"API_KEY=s3cr3t-value", "PORT=1"}) {
		t.Fatalf("spec = %+v", p.spec)
	}
	if run.Workspace != "local" || !run.PTY || !slices.Equal(run.EnvNames, []string{"API_KEY", "PORT"}) || run.ExitCode != nil || run.EndedAt != nil {
		t.Fatalf("run = %+v", run)
	}

	first := env.stream(t, run.ID, "0")
	if hello := first.until(t, "hello"); hello.Run == nil || hello.Run.ID != run.ID || hello.Offset != 0 || !strings.Contains(hello.raw, `"skipped":0`) {
		t.Fatalf("hello = %s", hello.raw)
	}
	_, _ = p.outW.Write([]byte("ready\r\n\xff\x00"))
	first.untilData(t, "ready\r\n\xff\x00")

	// Ctrl-C is a byte like any other; the terminal of the program makes a signal of it.
	_ = first.WriteMessage(websocket.BinaryMessage, []byte("ls\x03"))
	_ = first.WriteMessage(websocket.TextMessage, []byte(`{"type":"resize","cols":132,"rows":43}`))
	_ = first.WriteMessage(websocket.TextMessage, []byte(`{"type":"eof"}`))
	waitCodeStudioLSP(t, "input and size", func() bool {
		p.mu.Lock()
		defer p.mu.Unlock()
		return p.input.String() == "ls\x03" && slices.Equal(p.sizes, [][2]int{{132, 43}})
	})
	if p.eof {
		t.Fatal("eof must not close a terminal")
	}

	// The page goes away and the program runs on.
	_ = first.Close()
	_, _ = p.outW.Write([]byte("while away "))
	second := env.stream(t, run.ID, "4")
	second.untilData(t, "while away ")
	if string(second.data) != "y\r\n\xff\x00while away " {
		t.Fatalf("replay from 4 = %q", second.data)
	}
	if status, answer := env.call(t, http.MethodDelete, "/"+run.ID, ""); status != http.StatusConflict || !strings.Contains(answer, `"run_active"`) {
		t.Fatalf("delete of a running program = %d %s", status, answer)
	}

	_, _ = p.outW.Write([]byte("last words"))
	p.finish(7, nil)
	exit := second.until(t, "exit")
	if exit.State != "exited" || exit.ExitCode == nil || *exit.ExitCode != 7 || exit.EndedAt == nil || !strings.HasSuffix(string(second.data), "last words") {
		t.Fatalf("exit = %s after %q", exit.raw, second.data)
	}
	second.requireClose(t, websocket.CloseNormalClosure)

	late := env.stream(t, run.ID, "0")
	_ = late.WriteMessage(websocket.BinaryMessage, []byte("too late"))
	late.until(t, "exit")
	if string(late.data) != "ready\r\n\xff\x00while away last words" || p.received() != "ls\x03" {
		t.Fatalf("late reader got %q, the program got %q", late.data, p.received())
	}
	if status, answer := env.call(t, http.MethodPost, "/"+run.ID+"/stop", ""); status != http.StatusAccepted || !strings.Contains(answer, `"state":"exited"`) {
		t.Fatalf("stop of a finished run = %d %s", status, answer)
	}
	list := env.list(t)
	if len(list) != 1 || list[0].Bytes != int64(len(late.data)) || list[0].State != "exited" || list[0].Stopping {
		t.Fatalf("list = %+v", list)
	}
	if modes := env.docker.endModes(); modes != "sweep end" {
		t.Fatalf("ends = %q, want the sweep and the children of the ended program", modes)
	}

	_, answers := env.call(t, http.MethodGet, "", "")
	for name, text := range map[string]string{"answers": answers + exit.raw + second.texts[0].raw, "log": env.log.text()} {
		if strings.Contains(text, "s3cr3t") || (name == "log" && (strings.Contains(text, "abc123") || strings.Contains(text, "Dev server"))) {
			t.Errorf("the %s tell too much: %s", name, text)
		}
	}
	if status, _ := env.call(t, http.MethodDelete, "/"+run.ID, ""); status != http.StatusNoContent {
		t.Fatalf("delete = %d", status)
	}
	if status, answer := env.call(t, http.MethodPost, "/"+run.ID+"/stop", ""); status != http.StatusNotFound || !strings.Contains(answer, `"run_not_found"`) {
		t.Fatalf("stop of a forgotten run = %d %s", status, answer)
	}
}

func TestCodeStudioRunStop(t *testing.T) {
	env := newRunTestServer(t)
	run, p := env.start(t, `{"kind":"test","argv":["go","test","-json"]}`)
	if p.spec.TTY || !slices.Equal(p.spec.Argv, []string{"go", "test", "-json"}) {
		t.Fatalf("spec = %+v", p.spec)
	}
	stream := env.stream(t, run.ID, "0")
	_, _ = p.errW.Write([]byte("on stderr\n"))
	stream.untilData(t, "on stderr\n")
	_ = stream.WriteMessage(websocket.TextMessage, []byte(`{"type":"eof"}`))
	waitCodeStudioLSP(t, "the end of the input", func() bool { p.mu.Lock(); defer p.mu.Unlock(); return p.eof })

	// Two processes survive: the run must not claim that it has stopped.
	env.docker.set(func() {
		env.docker.onEnd = func(*runTestProcess) (codeStudioLeft, error) { return codeStudioLeft{Count: 2}, nil }
	})
	if status, answer := env.call(t, http.MethodPost, "/"+run.ID+"/stop", ""); status != http.StatusAccepted || !strings.Contains(answer, `"stopping":true`) {
		t.Fatalf("stop = %d %s", status, answer)
	}
	for {
		if frame := stream.until(t, "run"); !frame.Run.Stopping {
			if frame.Run.State != "running" || frame.Run.ReasonCode != "stop_incomplete" || !strings.Contains(frame.Run.Reason, "2 processes") {
				t.Fatalf("frame = %s", frame.raw)
			}
			break
		}
	}
	env.docker.set(func() { env.docker.onEnd = nil })
	env.call(t, http.MethodPost, "/"+run.ID+"/stop", "")
	if exit := stream.until(t, "exit"); exit.State != "stopped" || exit.ExitCode == nil || *exit.ExitCode != 143 || exit.ReasonCode != "" {
		t.Fatalf("exit = %s", exit.raw)
	}
}

func TestCodeStudioRunLost(t *testing.T) {
	env := newRunTestServer(t)
	run, p := env.start(t, `{"command":"sleep 100"}`)
	stream := env.stream(t, run.ID, "0")
	p.finish(0, errCodeStudioContainerStopped)
	if exit := stream.until(t, "exit"); exit.State != "lost" || exit.ReasonCode != "container_stopped" || !strings.Contains(exit.raw, `"exit_code":null`) {
		t.Fatalf("exit = %s", exit.raw)
	}
}

func TestCodeStudioRunRefusedStart(t *testing.T) {
	env := newRunTestServer(t)
	for body, code := range map[string]string{
		`{"command":"ls","env":{"AURAGO_STUDIO_SESSION":"x"}}`: "invalid_env",
		`{"command":"ls","argv":["ls"]}`:                       "invalid_command",
		`{"command":`:                                          "invalid_json",
	} {
		if status, answer := env.call(t, http.MethodPost, "", body); status != http.StatusBadRequest || !strings.Contains(answer, `"code":"`+code+`"`) {
			t.Errorf("%s = %d %s, want %s", body, status, answer, code)
		}
	}
	if modes := env.docker.endModes(); modes != "" {
		t.Fatalf("a refused request reached the container: %s", modes)
	}

	env.docker.set(func() {
		env.docker.startErr = codeStudioRefusedStart(codeStudioCodeStartRefused, "The workspace could not start the program.", "sh: broken\n", errors.New("internal detail"))
	})
	status, answer := env.call(t, http.MethodPost, "", `{"command":"ls"}`)
	var run codeStudioRun
	if err := json.Unmarshal([]byte(answer), &run); err != nil || status != http.StatusCreated || run.State != "failed" || run.ReasonCode != "start_refused" ||
		run.Reason == "" || run.ExitCode != nil || run.EndedAt == nil || strings.Contains(answer, "internal detail") {
		t.Fatalf("refused start = %d %s", status, answer)
	}
	stream := env.stream(t, run.ID, "0")
	if exit := stream.until(t, "exit"); exit.State != "failed" || string(stream.data) != "sh: broken\n" {
		t.Fatalf("exit = %s after %q", exit.raw, stream.data)
	}
	if modes := env.docker.endModes(); modes != "sweep end" {
		t.Fatalf("ends = %q: nobody looked for a program of the failed start", modes)
	}

	// Without a program there is no run when the workspace itself was not reachable.
	env.docker.set(func() {
		env.docker.startErr = &codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: "ssh_sessions_busy", Message: "busy"}
	})
	if status, answer := env.call(t, http.MethodPost, "", `{"command":"ls"}`); status != http.StatusTooManyRequests || !strings.Contains(answer, "ssh_sessions_busy") {
		t.Fatalf("busy workspace = %d %s", status, answer)
	}
	if list := env.list(t); len(list) != 1 {
		t.Fatalf("list = %+v", list)
	}
	// The next start looked again for the program of the failed one.
	if modes := env.docker.endModes(); modes != "sweep end end" {
		t.Fatalf("ends = %q", modes)
	}
}

func TestCodeStudioRunReadOnlyRevokes(t *testing.T) {
	env := newRunTestServer(t)
	run, _ := env.start(t, `{"command":"npm start"}`)
	other, _ := env.start(t, `{"command":"npm test"}`)
	stream := env.stream(t, run.ID, "0")
	stream.until(t, "hello")

	req := http.Header{"Origin": {"http://evil.example"}}
	_, resp, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(env.url, "http")+"/api/code-studio/runs/"+run.ID+"/stream", req)
	if err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("foreign origin: %v %v", resp, err)
	}

	env.CfgMu.Lock()
	env.Cfg.VirtualDesktop.ReadOnly = true
	env.CfgMu.Unlock()
	env.revokeDesktopRuns()
	stream.requireClose(t, codeStudioCloseForbidden)
	waitCodeStudioLSP(t, "the end of both runs", func() bool {
		return !slices.ContainsFunc(env.list(t), func(run codeStudioRun) bool { return run.State != "stopped" || run.ReasonCode != "access_revoked" })
	})
	if status, answer := env.call(t, http.MethodPost, "", `{"command":"ls"}`); status != http.StatusForbidden || !strings.Contains(answer, "desktop_readonly") {
		t.Fatalf("start while read-only = %d %s", status, answer)
	}
	if status, _ := env.call(t, http.MethodPost, "/"+run.ID+"/stop", ""); status != http.StatusAccepted {
		t.Fatalf("stop while read-only = %d", status)
	}
	if status, _ := env.call(t, http.MethodDelete, "/"+other.ID, ""); status != http.StatusNoContent {
		t.Fatalf("delete while read-only = %d", status)
	}

	env.CfgMu.Lock()
	env.Cfg.VirtualDesktop.ReadOnly = false
	env.CfgMu.Unlock()
	run, _ = env.start(t, `{"command":"npm start"}`)
	env.revokeDockerTerminals()
	waitCodeStudioLSP(t, "the end after Docker was revoked", func() bool { return env.list(t)[0].ID == run.ID && env.list(t)[0].State == "stopped" })
}

// A page that sleeps must neither hold up the program nor miss a gap.
func TestCodeStudioRunSleepingPage(t *testing.T) {
	env := newRunTestServer(t)
	run, p := env.start(t, `{"command":"yes"}`)
	sleeper := env.stream(t, run.ID, "0")
	sleeper.until(t, "hello")
	const total = 24 << 20
	started := time.Now()
	for at := int64(0); at < total; at += 64 << 10 {
		if _, err := p.outW.Write(runTestPattern(at, 64<<10)); err != nil {
			t.Fatal(err)
		}
	}
	if took := time.Since(started); took > codeStudioRunFrameWait/2 {
		t.Fatalf("the program waited %v for the page", took)
	}
	p.finish(0, nil)

	var got int64
	for {
		at := sleeper.next
		frame, err := sleeper.step(t)
		if err != nil {
			t.Fatalf("after %d bytes: %v", got, err)
		}
		if frame.Type == "exit" {
			break
		}
		if frame.Type == "" {
			if !bytes.Equal(sleeper.data, runTestPattern(at, len(sleeper.data))) {
				t.Fatalf("wrong bytes at %d", at)
			}
			got += int64(len(sleeper.data))
			sleeper.data = sleeper.data[:0]
		}
	}
	if sleeper.skipped == 0 || got+sleeper.skipped != total || sleeper.next != total {
		t.Fatalf("got %d + skipped %d of %d, next %d", got, sleeper.skipped, total, sleeper.next)
	}
	again := env.stream(t, run.ID, "100")
	if hello := again.until(t, "hello"); hello.Skipped < total-codeStudioRunRing-codeStudioRunBlock-100 || hello.Offset != hello.Skipped+100 {
		t.Fatalf("hello = %s", hello.raw)
	}
	again.until(t, "exit")
	if again.next != total || !bytes.Equal(again.data, runTestPattern(total-int64(len(again.data)), len(again.data))) {
		t.Fatalf("replay ended at %d of %d", again.next, total)
	}
}

func TestCodeStudioRunShutdown(t *testing.T) {
	env := newRunTestServer(t)
	run, _ := env.start(t, `{"command":"npm start"}`)
	stream := env.stream(t, run.ID, "0")
	stream.until(t, "hello")
	env.shutdownCodeStudioRuns(10 * time.Second)
	if exit := stream.until(t, "exit"); exit.State != "stopped" || exit.ReasonCode != "server_shutdown" {
		t.Fatalf("exit = %s", exit.raw)
	}
	if status, answer := env.call(t, http.MethodPost, "", `{"command":"ls"}`); status != http.StatusServiceUnavailable || !strings.Contains(answer, "shutting_down") {
		t.Fatalf("start after the shutdown = %d %s", status, answer)
	}
}

// runTestBackend is a workspace without a container.
type runTestBackend struct {
	codeStudioProcessBackend
	id     string
	docker *runTestDocker
}

func (b *runTestBackend) Info() codeStudioWorkspaceInfo { return codeStudioWorkspaceInfo{ID: b.id} }
func (b *runTestBackend) StartManaged(ctx context.Context, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	return b.docker.StartProcess(ctx, b.id, spec)
}
func (b *runTestBackend) EndManaged(ctx context.Context, tag string) (codeStudioLeft, error) {
	return b.docker.EndProcesses(ctx, b.id, codeStudioEndRequest{Mode: codeStudioEndTag, Want: tag})
}

func TestCodeStudioRunLimitsHoldForParallelStarts(t *testing.T) {
	env := newRunTestServer(t)
	service, err := env.openCodeStudioRuns()
	if err != nil {
		t.Fatal(err)
	}
	var started, refused atomic.Int32
	perWorkspace := make([]atomic.Int32, 3)
	var wg sync.WaitGroup
	for i := range 36 {
		wg.Go(func() {
			workspace := i % 3
			_, err := service.Start(t.Context(), &runTestBackend{id: fmt.Sprint("ssh_", workspace), docker: env.docker}, codeStudioRunSpec{Command: "x"})
			var coded *codeStudioRemoteError
			switch {
			case err == nil:
				started.Add(1)
				perWorkspace[workspace].Add(1)
			case errors.As(err, &coded) && coded.Status == http.StatusTooManyRequests && coded.Code == "run_limit":
				refused.Add(1)
			default:
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if started.Load() != codeStudioRunsActive || refused.Load() != 36-codeStudioRunsActive {
		t.Fatalf("%d started, %d refused", started.Load(), refused.Load())
	}
	for i := range perWorkspace {
		if n := perWorkspace[i].Load(); n > codeStudioRunsPerWorkspace {
			t.Fatalf("%d runs in one workspace", n)
		}
	}
	// A finished run makes room.
	(<-env.docker.started).finish(0, nil)
	waitCodeStudioLSP(t, "room for another run", func() bool {
		_, err := service.Start(t.Context(), &runTestBackend{id: "ssh_new", docker: env.docker}, codeStudioRunSpec{Command: "x"})
		return err == nil
	})
}

func TestCodeStudioRunStopAgainstNaturalEnd(t *testing.T) {
	env := newRunTestServer(t)
	opened, err := env.openCodeStudioRuns()
	if err != nil {
		t.Fatal(err)
	}
	service := opened.(*codeStudioRuns)
	backend := &runTestBackend{id: "ssh_a", docker: env.docker}
	states := map[string]int{}
	for i := range 60 {
		var exits atomic.Int32
		last := make(chan codeStudioRun, 4)
		run, err := service.Start(t.Context(), backend, codeStudioRunSpec{Command: "x", OnExit: func(run codeStudioRun) { exits.Add(1); last <- run }})
		if err != nil {
			t.Fatal(err)
		}
		p := env.docker.next(t)
		var wg sync.WaitGroup
		wg.Go(func() { p.finish(5, nil) })
		for range 2 {
			wg.Go(func() {
				if i%3 > 0 { // a moment after the end, or later
					<-p.over
					time.Sleep(time.Duration(i%3-1) * 10 * time.Millisecond)
				}
				_, _ = service.Stop("ssh_a", run.ID)
			})
		}
		wg.Wait()
		final := <-last
		entry, err := service.find("ssh_a", run.ID)
		if err != nil {
			t.Fatal(err)
		}
		<-entry.done
		now := entry.snapshot()
		if now.State != final.State || now.Stopping || now.EndedAt == nil || final.ExitCode == nil || (final.State != "exited" && final.State != "stopped") ||
			(final.State == "exited" && *final.ExitCode != 5) || exits.Load() != 1 {
			t.Fatalf("final %+v, now %+v, OnExit %d times", final, now, exits.Load())
		}
		states[final.State]++
	}
	if states["exited"] == 0 {
		t.Errorf("a stop long after the end still won: %v", states)
	}
	service.mu.Lock()
	kept := len(service.entries)
	service.mu.Unlock()
	if kept != codeStudioRunsKept {
		t.Fatalf("%d finished runs are kept, want %d", kept, codeStudioRunsKept)
	}
	service.mu.Lock()
	service.pruneLocked(time.Now().Add(codeStudioRunsKeptFor))
	kept = len(service.entries)
	service.mu.Unlock()
	if kept != 0 {
		t.Fatalf("%d runs are kept after an hour", kept)
	}
}

// A request that ends during the start must not leave a program behind.
func TestCodeStudioRunCanceledStart(t *testing.T) {
	env := newRunTestServer(t)
	service, err := env.openCodeStudioRuns()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	env.docker.set(func() { env.docker.startErr = codeStudioCanceledStart(ctx) })
	_, err = service.Start(ctx, &runTestBackend{id: "ssh_a", docker: env.docker}, codeStudioRunSpec{Command: "x"})
	requireCodeStudioError(t, err, http.StatusRequestTimeout, "canceled")
	if modes := env.docker.endModes(); modes != "end" {
		t.Fatalf("ends = %q", modes)
	}
	if runs := service.(*codeStudioRuns); len(runs.entries) != 0 || len(runs.List("ssh_a")) != 0 {
		t.Fatal("a run is left")
	}
}

// A browser sends a request again when the connection broke off. That is one start and one run,
// whether the first one is on its way, runs, has ended or came to nothing.
func TestCodeStudioRunStartsOnceForARequest(t *testing.T) {
	env := newRunTestServer(t)
	const body = `{"command":"serve","request":"0123456789abcdef"}`
	first, p := env.start(t, body)
	again := func(what, state string) {
		t.Helper()
		status, answer := env.call(t, http.MethodPost, "", body)
		var run codeStudioRun
		if err := json.Unmarshal([]byte(answer), &run); err != nil || status != http.StatusCreated || run.ID != first.ID || run.State != state || run.Request != "0123456789abcdef" {
			t.Errorf("%s = %d %s", what, status, answer)
		}
	}
	again("while it runs", codeStudioRunRunning)
	p.finish(0, nil)
	waitCodeStudioLSP(t, "the end", func() bool { return env.list(t)[0].State == codeStudioRunExited })
	again("after its end", codeStudioRunExited)
	if other, _ := env.start(t, `{"command":"serve","request":"another-one"}`); other.ID == first.ID {
		t.Error("another request got the same run")
	}
	if one, _ := env.start(t, `{"command":"serve"}`); one.Request != "" {
		t.Errorf("a start without a name = %+v", one)
	}
	for _, request := range []string{"short", strings.Repeat("a", 65), "a name with spaces", `12345678\n`} {
		if status, answer := env.call(t, http.MethodPost, "", `{"command":"x","request":"`+request+`"}`); status != http.StatusBadRequest || !strings.Contains(answer, `"code":"invalid_request"`) {
			t.Errorf("%q = %d %s", request, status, answer)
		}
	}
	if len(env.docker.started) != 0 {
		t.Errorf("%d programs too many", len(env.docker.started))
	}
}

func TestCodeStudioRunRequestAtTheSameTime(t *testing.T) {
	for name, tc := range map[string]struct {
		isCut  bool // the first request ends before its program has started
		starts int
	}{"both wait": {starts: 1}, "the first one is cut": {isCut: true, starts: 2}} {
		t.Run(name, func(t *testing.T) {
			env := newRunTestServer(t)
			service, err := env.openCodeStudioRuns()
			if err != nil {
				t.Fatal(err)
			}
			backend := &slowStartBackend{runTestBackend: runTestBackend{id: "ssh_a", docker: env.docker}, asked: make(chan struct{}, 8), pass: make(chan struct{})}
			type answer struct {
				run codeStudioRun
				err error
			}
			start := func(ctx context.Context) chan answer {
				answers := make(chan answer, 1)
				go func() {
					run, err := service.Start(ctx, backend, codeStudioRunSpec{Command: "serve", Request: "0123456789abcdef"})
					answers <- answer{run, err}
				}()
				return answers
			}
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			one := start(ctx)
			<-backend.asked
			two := start(t.Context())
			if tc.isCut {
				cancel()
				requireCodeStudioError(t, (<-one).err, http.StatusRequestTimeout, "canceled")
				<-backend.asked
			}
			close(backend.pass)
			second := <-two
			if second.err != nil || second.run.State != codeStudioRunRunning {
				t.Fatalf("second = %+v, %v", second.run, second.err)
			}
			if !tc.isCut {
				if first := <-one; first.err != nil || first.run.ID != second.run.ID {
					t.Errorf("two runs: %+v, %+v", first, second)
				}
			}
			if got := int(backend.starts.Load()); got != tc.starts {
				t.Errorf("%d starts, want %d", got, tc.starts)
			}
			if runs := service.(*codeStudioRuns).List("ssh_a"); len(runs) != 1 {
				t.Errorf("runs = %+v", runs)
			}
		})
	}
}

// slowStartBackend starts nothing before pass is closed.
type slowStartBackend struct {
	runTestBackend
	starts atomic.Int32
	asked  chan struct{}
	pass   chan struct{}
}

func (b *slowStartBackend) StartManaged(ctx context.Context, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	b.starts.Add(1)
	b.asked <- struct{}{}
	select {
	case <-b.pass:
		return b.runTestBackend.StartManaged(ctx, spec)
	case <-ctx.Done():
		return nil, codeStudioCanceledStart(ctx)
	}
}

// Processes with another boot ID end with the first run, and only then.
func TestCodeStudioRunSweepsOlderBoot(t *testing.T) {
	env := newRunTestServer(t)
	for range 2 {
		env.start(t, `{"command":"x"}`)
	}
	boot, err := codeStudioBootID()
	if err != nil {
		t.Fatal(err)
	}
	env.docker.mu.Lock()
	defer env.docker.mu.Unlock()
	if want := (codeStudioEndRequest{Mode: codeStudioEndSweep, Want: boot}); len(env.docker.ends) != 1 || env.docker.ends[0] != want {
		t.Fatalf("ends = %+v, want one %+v", env.docker.ends, want)
	}
}

// A run over SSH from its start to a stop, with the real run service.
func TestCodeStudioSSHRunStops(t *testing.T) {
	f, b, programs := newSSHProcessTest(t, "ok 9")
	env := newRunTestServer(t)
	service, err := env.openCodeStudioRuns()
	if err != nil {
		t.Fatal(err)
	}
	ended := make(chan codeStudioRun, 1)
	run, err := service.Start(t.Context(), b, codeStudioRunSpec{Command: "npm start", OnExit: func(run codeStudioRun) { ended <- run }})
	if err != nil || run.Workspace != "ssh_test" {
		t.Fatalf("run %+v, %v", run, err)
	}
	p := <-programs
	f.exec = func(cmd string, _ []byte) (string, uint32) {
		p.exit(143)
		_ = p.Channel.Close()
		return "0\n", 0
	}
	if _, err := service.(*codeStudioRuns).Stop("ssh_test", run.ID); err != nil {
		t.Fatal(err)
	}
	select {
	case run = <-ended:
	case <-time.After(20 * time.Second):
		t.Fatal("the run did not end")
	}
	if run.State != "stopped" || run.ExitCode == nil || *run.ExitCode != 143 {
		t.Fatalf("run = %+v", run)
	}
	conn, err := b.pool.get(t.Context(), "dev1", "")
	if err != nil {
		t.Fatal(err)
	}
	waitCodeStudioLSP(t, "the SSH sessions of the run", func() bool { return len(conn.longSem) == 0 })
}
