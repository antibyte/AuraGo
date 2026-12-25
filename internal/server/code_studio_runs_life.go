package server

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"
)

// The life of one run: start, output, input, end.

const (
	codeStudioRunRunning = "running"
	codeStudioRunExited  = "exited"  // the program ended by itself, or it was stopped and left something behind
	codeStudioRunStopped = "stopped" // ended by AuraGo, nothing of the group is left
	codeStudioRunLost    = "lost"    // nobody knows how the program ended
	codeStudioRunFailed  = "failed"  // the program never ran

	// codeStudioRunDrain is how long the end of a run waits for output that a child holds
	// open. After the group has ended, it is the silence that ends the wait.
	codeStudioRunDrain = time.Second
	// codeStudioRunDrainLimit bounds the wait for output that still arrives from a slow host.
	codeStudioRunDrainLimit = 30 * time.Second
	// codeStudioRunExitWait is how long the exit code may take after the group was ended.
	codeStudioRunExitWait = 4 * time.Second
	codeStudioRunInputs   = 16
	// codeStudioRunSettleOutput is how much output Settle of a run gets.
	codeStudioRunSettleOutput = 16 << 10
)

// Why a run ended, if not by itself. The values are reason codes, except that of a user,
// who needs no explanation.
const (
	codeStudioRunCauseNone     = ""
	codeStudioRunCauseUser     = "user"
	codeStudioRunCauseTime     = "time_limit"
	codeStudioRunCauseRevoked  = "access_revoked"
	codeStudioRunCauseShutdown = "server_shutdown"

	codeStudioRunStopIncomplete = "stop_incomplete"
)

var codeStudioRunCauseTexts = map[string]string{
	codeStudioRunCauseTime:     "The program was stopped because it ran for 12 hours.",
	codeStudioRunCauseRevoked:  "The program was stopped because the settings were changed.",
	codeStudioRunCauseShutdown: "The program was stopped because AuraGo was shut down.",
}

type codeStudioRunInput struct {
	data []byte
	eof  bool
}

// codeStudioRunEntry is a run in the registry. Subscribers read output by offset and
// send to input; they never touch the process.
type codeStudioRunEntry struct {
	id, tag, workspace string
	request            string // of the start, "" when the page gave it no name
	pty                bool
	output             *codeStudioRunOutput
	input              chan codeStudioRunInput
	size               chan [2]int   // the latest terminal size
	stop               chan struct{} // one pending request
	visible            chan struct{} // closed when the start is decided and there is a run
	done               chan struct{} // closed after the final state is set and everything is released
	cancel             context.CancelFunc
	processes          codeStudioProcessBackend // for what is left at the end
	onExit             func(codeStudioRun)
	settle             func(codeStudioRunFinal, []byte) codeStudioRunFinal

	mu      sync.Mutex
	run     codeStudioRun
	version int // of run, for open streams
}

func newCodeStudioRunEntry(tag codeStudioProcessTag, workspace string, spec codeStudioRunSpec, envNames []string, cancel context.CancelFunc) *codeStudioRunEntry {
	pty := codeStudioRunHasTerminal(spec.Kind)
	return &codeStudioRunEntry{id: tag.Nonce, tag: tag.String(), workspace: workspace, request: spec.Request, pty: pty,
		output: newCodeStudioRunOutput(codeStudioRunRing), input: make(chan codeStudioRunInput, codeStudioRunInputs),
		size: make(chan [2]int, 1), stop: make(chan struct{}, 1), visible: make(chan struct{}), done: make(chan struct{}), cancel: cancel, onExit: spec.OnExit, settle: spec.Settle,
		run: codeStudioRun{ID: tag.Nonce, Workspace: workspace, Name: spec.Name, Kind: spec.Kind, Command: spec.Command,
			Argv: append([]string{}, spec.Argv...), Cwd: spec.Cwd, Entry: spec.Entry, Request: spec.Request, Dir: spec.Dir,
			EnvNames: envNames, PTY: pty, State: codeStudioRunRunning, StartedAt: time.Now().UTC()}}
}

// show makes the run visible: its start is decided.
func (e *codeStudioRunEntry) show() { close(e.visible) }

func (e *codeStudioRunEntry) shown() bool { return isClosed(e.visible) }

func (e *codeStudioRunEntry) finished() bool { return isClosed(e.done) }

func isClosed(signal <-chan struct{}) bool {
	select {
	case <-signal:
		return true
	default:
		return false
	}
}

func (e *codeStudioRunEntry) snapshot() codeStudioRun {
	run, _ := e.current()
	return run
}

// current returns the run and the version of its state. Bytes does not count as a change.
func (e *codeStudioRunEntry) current() (codeStudioRun, int) {
	e.mu.Lock()
	defer e.mu.Unlock()
	run := e.run
	run.Bytes = e.output.size()
	return run, e.version
}

// change updates the run and tells the open streams.
func (e *codeStudioRunEntry) change(update func(*codeStudioRun)) {
	e.mu.Lock()
	update(&e.run)
	e.version++
	e.mu.Unlock()
	e.output.wake()
}

func (e *codeStudioRunEntry) requestStop() {
	if e.finished() {
		return
	}
	e.change(func(run *codeStudioRun) {
		if run.State != codeStudioRunRunning {
			return
		}
		run.Stopping, run.Reason, run.ReasonCode, run.Left = true, "", "", codeStudioRunRest{}
		select {
		case e.stop <- struct{}{}:
		default: // already asked
		}
	})
}

// send passes input on. It waits while the program does not read, but not longer than
// the run or ctx lasts. Input for a finished run is dropped.
func (e *codeStudioRunEntry) send(ctx context.Context, input codeStudioRunInput) {
	if e.finished() {
		return
	}
	select {
	case e.input <- input:
	case <-e.done:
	case <-ctx.Done():
	}
}

// resize keeps only the latest size: the terminal of the page can change faster than
// the workspace answers.
func (e *codeStudioRunEntry) resize(cols, rows int) {
	if !e.pty {
		return
	}
	for {
		select {
		case e.size <- [2]int{cols, rows}:
			return
		default:
		}
		select {
		case <-e.size:
		default:
		}
	}
}

func (e *codeStudioRunEntry) passInput(process codeStudioManaged) {
	for {
		select {
		case <-e.done:
			return
		case input := <-e.input:
			// An error means that the program is gone or ignores its input. The end of
			// the run is noticed elsewhere.
			if input.eof {
				if !e.pty {
					_ = process.CloseWrite()
				}
			} else {
				_, _ = process.Write(input.data)
			}
		}
	}
}

func (e *codeStudioRunEntry) passSize(ctx context.Context, process codeStudioManaged) {
	for {
		select {
		case <-e.done:
			return
		case size := <-e.size:
			ctx, cancel := context.WithTimeout(ctx, containerTerminalEndTimeout)
			_ = process.Resize(ctx, size[0], size[1])
			cancel()
		}
	}
}

// copyOutput copies until the streams end. The returned channel is closed then.
func (e *codeStudioRunEntry) copyOutput(process codeStudioManaged) <-chan struct{} {
	copied := make(chan struct{})
	stderr := process.Stderr()
	if stderr == nil {
		go func() {
			defer close(copied)
			copyCodeStudioRunOutput(codeStudioRunTerminal{e.output}, process)
		}()
		return copied
	}
	var streams sync.WaitGroup
	copyLines := func(lines *codeStudioRunLines, src interface{ Read([]byte) (int, error) }) {
		copyCodeStudioRunOutput(lines, src)
		lines.flush()
	}
	streams.Go(func() { copyLines(&codeStudioRunLines{out: e.output}, process) })
	streams.Go(func() { copyLines(&codeStudioRunLines{out: e.output}, stderr) })
	go func() { streams.Wait(); close(copied) }()
	return copied
}

// drain waits until the output has ended, nothing came for codeStudioRunDrain, or limit
// is over.
func (e *codeStudioRunEntry) drain(copied <-chan struct{}, limit time.Duration) {
	ticker := time.NewTicker(codeStudioRunDrain)
	defer ticker.Stop()
	for size, waited := e.output.size(), codeStudioRunDrain; ; waited += codeStudioRunDrain {
		select {
		case <-copied:
			return
		case <-ticker.C:
		}
		now := e.output.size()
		if now == size || waited >= limit {
			return
		}
		size = now
	}
}

type codeStudioRunExit struct {
	code *int
	err  error
}

// codeStudioRunEnd is what is known when a run is over.
type codeStudioRunEnd struct {
	cause   string // codeStudioRunCause*
	code    *int
	lost    error // why code is nil
	ended   bool  // the group was already ended
	left    codeStudioLeft
	failed  error               // the group could not be ended or counted
	unsure  bool                // the program can still start
	refused *codeStudioRunFinal // of a program that did not start, instead of cause, code and lost
}

type codeStudioRunFinal struct {
	State, ReasonCode, Reason string
	ExitCode                  *int
	Left                      codeStudioLeft
}

// open reports whether something of the run may still be running.
func (end codeStudioRunEnd) open() bool { return end.unsure || end.failed != nil || end.left.Count > 0 }

// incomplete explains to the user why the program has not ended completely, "" if it has.
func (end codeStudioRunEnd) incomplete() string {
	if end.failed != nil {
		return "AuraGo could not check whether everything this program started has ended."
	}
	return end.left.text("this program")
}

// final says only what is known: stopped needs an empty group, an exit code must have
// been reported.
func (end codeStudioRunEnd) final() codeStudioRunFinal {
	incomplete := end.incomplete()
	if incomplete != "" {
		incomplete += " AuraGo tries again when the next program starts."
	}
	final := codeStudioRunFinal{ExitCode: end.code}
	switch {
	case end.refused != nil:
		final = *end.refused
		final.Reason = strings.TrimSpace(final.Reason + " " + incomplete)
	case end.cause != codeStudioRunCauseNone && incomplete == "":
		if final.State, final.Reason = codeStudioRunStopped, codeStudioRunCauseTexts[end.cause]; final.Reason != "" {
			final.ReasonCode = end.cause
		}
	case end.code != nil || end.cause != codeStudioRunCauseNone:
		if final.State, final.Reason = codeStudioRunExited, incomplete; end.code == nil {
			final.State = codeStudioRunLost
		}
		if incomplete != "" {
			final.ReasonCode = codeStudioRunStopIncomplete
		}
	default:
		lost := errCodeStudioExitUnknown
		errors.As(end.lost, &lost)
		final.State, final.ReasonCode, final.Reason = codeStudioRunLost, lost.Code, strings.TrimSpace(lost.Message+" "+incomplete)
	}
	final.Left = end.left
	return final
}

// supervise owns a started process until nothing of the run is left.
func (s *codeStudioRuns) supervise(ctx context.Context, release func(), e *codeStudioRunEntry, processes codeStudioProcessBackend, process codeStudioManaged) {
	copied := e.copyOutput(process)
	go e.passInput(process)
	go e.passSize(ctx, process)
	waitCtx, stopWaiting := context.WithCancel(context.Background())
	defer stopWaiting()
	exits := make(chan codeStudioRunExit, 1)
	go func() {
		code, err := process.Wait(waitCtx)
		exits <- codeStudioRunExit{code, err}
	}()

	end := s.awaitEnd(ctx, e, processes, exits)
	if !end.ended {
		e.drain(copied, codeStudioRunDrain)
		// The program is over; what it left in the background goes with it.
		end.left, end.failed = s.endGroup(processes, e.tag, 2)
	}
	e.drain(copied, codeStudioRunDrainLimit)
	_ = process.Close()
	e.drain(copied, codeStudioRunDrain)
	if end.failed != nil || end.left.Count > 0 {
		s.logger.Warn("The processes of a Code Studio run could not be ended", "run", e.id, "workspace", e.workspace, "left", end.left.Count, "why", end.left.Why, "error", end.failed)
	}
	s.finish(e, release, end)
}

// awaitEnd returns when the program has ended or must not run any longer. The first
// cause it sees decides, so a stop and a natural end at the same time give one state.
func (s *codeStudioRuns) awaitEnd(ctx context.Context, e *codeStudioRunEntry, processes codeStudioProcessBackend, exits <-chan codeStudioRunExit) codeStudioRunEnd {
	exited := func(wait time.Duration) (codeStudioRunExit, bool) {
		timer := time.NewTimer(wait)
		defer timer.Stop()
		select {
		case exit := <-exits:
			return exit, true
		case <-timer.C:
			return codeStudioRunExit{}, false
		}
	}
	for {
		cause, tries := codeStudioRunCauseUser, 1
		select {
		case exit := <-exits:
			return codeStudioRunEnd{code: exit.code, lost: exit.err}
		case <-ctx.Done():
			cause, tries = s.endCause(ctx), 3
		case <-e.stop:
		}
		select {
		case exit := <-exits: // it was faster
			return codeStudioRunEnd{code: exit.code, lost: exit.err}
		default:
		}
		end := codeStudioRunEnd{cause: cause, ended: true}
		end.left, end.failed = s.endGroup(processes, e.tag, tries)
		wait := codeStudioRunExitWait
		if end.failed != nil || end.left.Count > 0 {
			wait = codeStudioRunDrain
		}
		exit, over := exited(wait)
		end.code = exit.code
		if over || cause != codeStudioRunCauseUser || (end.failed == nil && end.left.Count == 0) {
			return end
		}
		// The program is still there. The user can try again; a request from before this
		// result is answered by it.
		e.change(func(run *codeStudioRun) {
			select {
			case <-e.stop:
			default:
			}
			run.Stopping, run.ReasonCode, run.Reason, run.Left = false, codeStudioRunStopIncomplete, end.incomplete(), codeStudioRunRest{codeStudioLeft: end.left}
		})
	}
}

func (s *codeStudioRuns) endCause(ctx context.Context) string {
	s.mu.Lock()
	closing := s.closing
	s.mu.Unlock()
	switch {
	case closing || (s.server.integrationCtx != nil && s.server.integrationCtx.Err() != nil):
		return codeStudioRunCauseShutdown
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return codeStudioRunCauseTime
	}
	return codeStudioRunCauseRevoked
}

// finish sets the final state after everything of the run was released, and keeps the group
// if it is not known to have ended.
func (s *codeStudioRuns) finish(e *codeStudioRunEntry, release func(), end codeStudioRunEnd) {
	final := end.final()
	if e.settle != nil {
		final = e.settle(final, e.output.tail(codeStudioRunSettleOutput))
	}
	release()
	now := time.Now().UTC()
	e.change(func(run *codeStudioRun) {
		run.State, run.ExitCode, run.ReasonCode, run.Reason, run.Left = final.State, final.ExitCode, final.ReasonCode, final.Reason, e.rest(end)
		run.Stopping, run.EndedAt = false, &now
	})
	if end.open() {
		s.keepUnfinished(e, end) // before anybody sees the end and starts the next program
	}
	e.output.close()
	close(e.done)
	s.mu.Lock()
	s.pruneLocked(now)
	s.mu.Unlock()
	fields := []any{"run", e.id, "workspace", e.workspace, "state", final.State, "reason", final.ReasonCode}
	if final.ExitCode != nil {
		fields = append(fields, "exit_code", *final.ExitCode)
	}
	s.logger.Info("Code Studio run ended", fields...)
	s.events.note(e.snapshot())
	if e.onExit != nil {
		e.onExit(e.snapshot())
	}
}
