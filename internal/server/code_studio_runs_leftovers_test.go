package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// leftoverTestRun is a finished run of which the workspace still finds left.
func leftoverTestRun(t *testing.T, env *runTestServer, left codeStudioLeft) (run func() codeStudioRun, tries func() int, answer chan codeStudioLeft) {
	t.Helper()
	answer = make(chan codeStudioLeft, 8)
	first, p := env.start(t, `{"command":"npm start"}`)
	var tag string
	env.docker.set(func() {
		tag = p.spec.Tag
		env.docker.onEnd = func(ended *runTestProcess) (codeStudioLeft, error) {
			if ended != p {
				ended.finish(143, nil)
				return codeStudioLeft{}, nil
			}
			return <-answer, nil
		}
	})
	answer <- left
	p.finish(0, nil)
	run = func() codeStudioRun {
		runs := env.list(t)
		if i := slices.IndexFunc(runs, func(r codeStudioRun) bool { return r.ID == first.ID }); i >= 0 {
			return runs[i]
		}
		return codeStudioRun{}
	}
	tries = func() (n int) {
		env.docker.mu.Lock()
		defer env.docker.mu.Unlock()
		for _, end := range env.docker.ends {
			if end.Want == tag {
				n++
			}
		}
		return n
	}
	waitCodeStudioLSP(t, "the end of the run", func() bool { return run().State != codeStudioRunRunning })
	return run, tries, answer
}

// Processes that survive are tried again with each start, which does not wait for them, and
// the user sees that they are still running and why, until they are gone.
func TestCodeStudioRunSurvivorsAreTriedAgain(t *testing.T) {
	env := newRunTestServer(t)
	requireLeft := func(run codeStudioRun, left codeStudioLeft, reason string) {
		t.Helper()
		if run.State != codeStudioRunExited || run.ReasonCode != codeStudioRunStopIncomplete || run.Left.codeStudioLeft != left || run.Left.CanEnd != (left.Why != codeStudioLeftOtherUser) || run.Reason != reason {
			t.Errorf("run = %s %s %+v %q, want %+v %q", run.State, run.ReasonCode, run.Left, run.Reason, left, reason)
		}
	}
	run, tries, answer := leftoverTestRun(t, env, codeStudioLeft{2, codeStudioLeftOtherUser})
	const otherUser = "2 processes of this program are still running. AuraGo is not allowed to end what belongs to another user, for example after sudo. AuraGo tries again when the next program starts."
	requireLeft(run(), codeStudioLeft{2, codeStudioLeftOtherUser}, otherUser)
	service := env.codeStudioRuns.service.(*codeStudioRuns)
	hourLater := func() {
		service.mu.Lock()
		defer service.mu.Unlock()
		service.pruneLocked(time.Now().Add(codeStudioRunsKeptFor))
	}
	if hourLater(); run().ID == "" {
		t.Fatal("the user cannot see any longer that something is running")
	}

	env.start(t, `{"command":"the workspace has not answered the second try yet"}`)
	waitCodeStudioLSP(t, "the second try", func() bool { return tries() == 2 })
	env.start(t, `{"command":"and that one is enough"}`)
	requireLeft(run(), codeStudioLeft{2, codeStudioLeftOtherUser}, otherUser)
	answer <- codeStudioLeft{1, codeStudioLeftDevice}
	waitCodeStudioLSP(t, "the answer to the second try", func() bool { return run().Left.Count == 1 })
	requireLeft(run(), codeStudioLeft{1, codeStudioLeftDevice}, "1 process of this program is still running. A disk or a network share does not answer, and a program that waits for it cannot be ended. AuraGo tries again when the next program starts.")

	env.start(t, `{"command":"third try"}`)
	answer <- codeStudioLeft{}
	waitCodeStudioLSP(t, "the news that nothing is left", func() bool { return run().Left.Count == 0 })
	if now := run(); now.State != codeStudioRunExited || now.ReasonCode != "" || now.Reason != "" {
		t.Errorf("run = %+v", now)
	}
	env.start(t, `{"command":"nothing to try"}`)
	if tries() != 3 {
		t.Errorf("%d tries, want 3", tries())
	}
	if hourLater(); run().ID != "" {
		t.Error("the finished run is kept for ever")
	}
}

// A stop of a run that has ended is the wish to end its rest now. The page sees that it is on its
// way, how it went, and whether another try makes sense.
func TestCodeStudioRunEndsItsRest(t *testing.T) {
	env := newRunTestServer(t)
	run, tries, answer := leftoverTestRun(t, env, codeStudioLeft{Count: 2})
	id := run().ID
	stop := func() (now codeStudioRun) {
		t.Helper()
		if status, body := env.call(t, http.MethodPost, "/"+id+"/stop", ""); status != http.StatusAccepted || json.Unmarshal([]byte(body), &now) != nil {
			t.Fatalf("stop = %d %s", status, body)
		}
		return now
	}
	rested := func(what string) codeStudioRun {
		t.Helper()
		waitCodeStudioLSP(t, what, func() bool { return !run().Stopping })
		return run()
	}
	if now := run(); !now.Left.CanEnd || now.Stopping {
		t.Fatalf("run = %+v", now)
	}
	if now := stop(); !now.Stopping || now.State != codeStudioRunExited || now.Left.Count != 2 {
		t.Errorf("after the stop = %+v", now)
	}
	stop()
	answer <- codeStudioLeft{Count: 2}
	if now := rested("the first answer"); now.Left.Count != 2 || !now.Left.CanEnd || now.ReasonCode != codeStudioRunStopIncomplete || tries() != 2 {
		t.Errorf("after %d tries = %+v", tries(), now)
	}

	// A start looks at the rest as well. The answer to its try is the one to the stop.
	env.start(t, `{"command":"another one"}`)
	waitCodeStudioLSP(t, "the try of the start", func() bool { return tries() == 3 })
	if now := stop(); !now.Stopping {
		t.Errorf("beside the start = %+v", now)
	}
	answer <- codeStudioLeft{1, codeStudioLeftOtherUser}
	if now := rested("the second answer"); now.Left.CanEnd || now.Left.Why != codeStudioLeftOtherUser {
		t.Errorf("the rest of another user = %+v", now)
	}
	if now := stop(); now.Stopping || tries() != 3 {
		t.Errorf("%d tries, after a stop that cannot help = %+v", tries(), now)
	}

	env.start(t, `{"command":"and one more"}`)
	answer <- codeStudioLeft{Count: 1}
	waitCodeStudioLSP(t, "the rest that can be ended again", func() bool { return run().Left.CanEnd })
	stop()
	answer <- codeStudioLeft{}
	if now := rested("the last answer"); now.Left != (codeStudioRunRest{}) || now.ReasonCode != "" {
		t.Errorf("at the end = %+v", now)
	}
	if now := stop(); now.Stopping || tries() != 5 {
		t.Errorf("%d tries, a stop of nothing = %+v", tries(), now)
	}
}

// What an earlier AuraGo process left in the container is swept until nothing is left.
func TestCodeStudioRunSweepIsRepeated(t *testing.T) {
	env := newRunTestServer(t)
	var sweeps atomic.Int32
	answers := []struct {
		left codeStudioLeft
		err  error
	}{{err: errors.New("no answer")}, {left: codeStudioLeft{Count: 1}}, {}}
	env.docker.set(func() {
		env.docker.onSweep = func() (codeStudioLeft, error) {
			if n := int(sweeps.Add(1)); n <= len(answers) {
				return answers[n-1].left, answers[n-1].err
			}
			return codeStudioLeft{}, nil
		}
	})
	for start, want := range []int32{1, 2, 3, 3} {
		_, p := env.start(t, `{"command":"x"}`)
		p.finish(0, nil)
		waitCodeStudioLSP(t, fmt.Sprintf("sweep %d", want), func() bool { return sweeps.Load() >= want })
		if got := sweeps.Load(); got != want {
			t.Fatalf("%d sweeps after start %d, want %d", got, start+1, want)
		}
	}
}

// A group nobody can ask about does not keep the others from their turn.
func TestCodeStudioRunLeftoversTakeTurns(t *testing.T) {
	env := newRunTestServer(t)
	service, err := env.openCodeStudioRuns()
	if err != nil {
		t.Fatal(err)
	}
	runs := service.(*codeStudioRuns)
	tag := func() string { return newSSHTestTag(t) }
	broken, fine, elsewhere := tag(), tag(), tag()
	env.docker.set(func() {
		env.docker.processes[broken] = newRunTestProcess(codeStudioProcessSpec{Tag: broken})
		env.docker.onEnd = func(p *runTestProcess) (codeStudioLeft, error) {
			if p.spec.Tag == broken {
				return codeStudioLeft{}, errors.New("no answer")
			}
			p.finish(143, nil)
			return codeStudioLeft{}, nil
		}
	})
	runs.leftoverMu.Lock()
	for _, group := range []*codeStudioUnfinishedRun{{workspace: "local", tag: broken}, {workspace: "local", tag: fine}, {workspace: "ssh_1", tag: elsewhere}} {
		runs.unfinished = append(runs.unfinished, group)
	}
	runs.leftoverMu.Unlock()
	env.start(t, `{"command":"x"}`)
	env.start(t, `{"command":"x"}`)
	runs.leftoverMu.Lock()
	defer runs.leftoverMu.Unlock()
	kept := map[string]bool{}
	for _, group := range runs.unfinished {
		kept[group.tag] = true
	}
	if len(kept) != 2 || !kept[broken] || !kept[elsewhere] {
		t.Errorf("kept %v", kept)
	}
}

// What the user reads about the end of a run stays true when its leftovers end later.
func TestCodeStudioRunTellsWhatIsLeft(t *testing.T) {
	code := func(n int) *int { return &n }
	const again = " AuraGo tries again when the next program starts."
	const sudo = "1 process of this program is still running. AuraGo is not allowed to end what belongs to another user, for example after sudo." + again
	const unchecked = "AuraGo could not check whether everything this program started has ended." + again
	const part = "A part of it can still be in repo."
	left := codeStudioLeft{1, codeStudioLeftOtherUser}
	settle := func(final codeStudioRunFinal, _ []byte) codeStudioRunFinal { return final }
	for name, tc := range map[string]struct {
		end           codeStudioRunEnd
		state, reason string
		text          string
		settled       bool   // by a clone, which adds:
		added         string //
		stateLater    string // when nothing is left any more
		textLater     string
	}{
		"ended by itself":     {end: codeStudioRunEnd{code: code(0), left: left}, state: "exited", reason: "stop_incomplete", text: sudo, stateLater: "exited"},
		"stopped by the user": {end: codeStudioRunEnd{cause: "user", code: code(143), left: left}, state: "exited", reason: "stop_incomplete", text: sudo, stateLater: "stopped"},
		"nobody could check":  {end: codeStudioRunEnd{cause: "user", failed: errors.New("secret detail")}, state: "lost", reason: "stop_incomplete", text: unchecked, stateLater: "stopped"},
		"connection lost": {end: codeStudioRunEnd{lost: errCodeStudioContainerStopped, left: left}, state: "lost", reason: "container_stopped",
			text: errCodeStudioContainerStopped.Message + " " + sudo, stateLater: "lost", textLater: errCodeStudioContainerStopped.Message},
		"start without an answer": {end: codeStudioRunEnd{refused: &codeStudioRunFinal{State: "failed", ReasonCode: "start_refused", Reason: "No."}, left: left},
			state: "failed", reason: "start_refused", text: "No. " + sudo, stateLater: "failed", textLater: "No."},
		"complete clone, stopped too late": {end: codeStudioRunEnd{cause: "user", code: code(0), left: left}, settled: true,
			state: "exited", reason: "stop_incomplete", text: sudo, stateLater: "exited"},
		"clone in pieces": {end: codeStudioRunEnd{cause: "user", failed: errors.New("x")}, settled: true, added: " " + part,
			state: "lost", reason: "stop_incomplete", text: unchecked + " " + part, stateLater: "stopped", textLater: part},
	} {
		t.Run(name, func(t *testing.T) {
			env := newRunTestServer(t)
			service, err := env.openCodeStudioRuns()
			if err != nil {
				t.Fatal(err)
			}
			runs := service.(*codeStudioRuns)
			parsed, _ := newCodeStudioProcessTag(codeStudioProcessRun)
			spec := codeStudioRunSpec{Kind: "clone"}
			if tc.settled {
				spec.Settle = func(final codeStudioRunFinal, output []byte) codeStudioRunFinal {
					final.Reason += tc.added
					return settle(final, output)
				}
			}
			entry := newCodeStudioRunEntry(parsed, "local", spec, nil, func() {})
			if _, err := runs.reserve(entry); err != nil {
				t.Fatal(err)
			}
			entry.show()
			runs.finish(entry, func() {}, tc.end)
			if run := entry.snapshot(); run.State != tc.state || run.ReasonCode != tc.reason || run.Reason != tc.text || run.Left.codeStudioLeft != tc.end.left {
				t.Errorf("run = %s %s %q %+v", run.State, run.ReasonCode, run.Reason, run.Left)
			}
			reason := tc.reason
			if reason == codeStudioRunStopIncomplete {
				reason = ""
			}
			env.start(t, `{"command":"finds nothing of it any more"}`)
			waitCodeStudioLSP(t, "the news", func() bool { return entry.snapshot().ReasonCode == reason && entry.snapshot().Left.Count == 0 })
			if run := entry.snapshot(); run.State != tc.stateLater || run.Reason != tc.textLater || strings.Contains(run.Reason, "secret") {
				t.Errorf("later = %s %q", run.State, run.Reason)
			}
		})
	}
}

func TestCodeStudioParseEndGroup(t *testing.T) {
	for output, want := range map[string]codeStudioLeft{
		"0\n": {}, "2\n": {Count: 2}, "other_user 3\n": {3, codeStudioLeftOtherUser}, "device 1": {1, codeStudioLeftDevice}, "a banner\n1\n": {Count: 1},
	} {
		if left, ok := parseCodeStudioEndGroup(output); !ok || left != want {
			t.Errorf("%q = %+v %v, want %+v", output, left, ok, want)
		}
	}
	for _, output := range []string{"", "other_user", "-1", "1 device"} {
		if left, ok := parseCodeStudioEndGroup(output); ok {
			t.Errorf("%q = %+v", output, left)
		}
	}
}
