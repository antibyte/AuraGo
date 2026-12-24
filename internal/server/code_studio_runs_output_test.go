package server

import (
	"bytes"
	"errors"
	"math/rand/v2"
	"net/http"
	"strings"
	"testing"
	"time"
)

// runTestPattern returns n bytes of a stream in which every offset has its own content.
func runTestPattern(offset int64, n int) []byte {
	data := make([]byte, n)
	for i := range data {
		at := offset + int64(i)
		data[i] = byte(at>>2>>(8*(at&3))) ^ 0x5a
	}
	return data
}

func readRunTestOutput(t *testing.T, o *codeStudioRunOutput, from int64) (offset int64, data []byte) {
	t.Helper()
	first := o.read(from)
	offset = first.offset
	for part := first; len(part.data) > 0; part = o.read(offset + int64(len(data))) {
		if part.offset != offset+int64(len(data)) {
			t.Fatalf("part at %d, want %d", part.offset, offset+int64(len(data)))
		}
		data = append(data, part.data...)
	}
	return offset, data
}

func TestCodeStudioRunOutputRing(t *testing.T) {
	const limit = 256 << 10
	o := newCodeStudioRunOutput(limit)
	var total int64
	held := codeStudioOutputPart{}
	for total < 3*limit+777 {
		n := 1 + rand.IntN(50_000)
		o.append(runTestPattern(total, n))
		if held.data == nil {
			held = o.read(0)
		}
		total += int64(n)
		if from := rand.Int64N(total + 1); from >= 0 {
			offset, data := readRunTestOutput(t, o, from)
			if offset < from || offset+int64(len(data)) != total || !bytes.Equal(data, runTestPattern(offset, len(data))) {
				t.Fatalf("read from %d of %d gave %d bytes at %d", from, total, len(data), offset)
			}
			if offset > from && int64(len(data)) < limit-codeStudioRunBlock {
				t.Fatalf("only %d of %d bytes are kept", len(data), limit)
			}
		}
	}
	if o.size() != total {
		t.Fatalf("size = %d, want %d", o.size(), total)
	}
	kept := 0
	for _, block := range o.blocks {
		kept += cap(block.data)
	}
	if kept > limit+codeStudioRunBlock {
		t.Fatalf("the ring holds %d bytes, limit %d", kept, limit)
	}
	// A slow reader still has the bytes it got, although the ring has dropped them.
	if !bytes.Equal(held.data, runTestPattern(0, len(held.data))) {
		t.Fatal("bytes of a reader changed")
	}

	end := o.read(total)
	if len(end.data) != 0 || end.closed || end.changed == nil {
		t.Fatalf("part at the end = %+v", end)
	}
	if ahead := o.read(total + 5); ahead.offset != total {
		t.Fatalf("offset behind the end = %d, want %d", ahead.offset, total)
	}
	o.append([]byte("x"))
	select {
	case <-end.changed:
	default:
		t.Fatal("new output did not wake the reader")
	}
	o.close()
	o.append([]byte("late"))
	if part := o.read(total); string(part.data) != "x" || !part.closed {
		t.Fatalf("last part = %+v", part)
	}
	if part := o.read(total + 1); !part.closed || part.changed != nil {
		t.Fatalf("part behind the end = %+v", part)
	}
}

func TestCodeStudioRunLinesKeepLinesWhole(t *testing.T) {
	o := newCodeStudioRunOutput(codeStudioRunRing)
	stdout, stderr := &codeStudioRunLines{out: o}, &codeStudioRunLines{out: o}
	for _, step := range []struct {
		to   *codeStudioRunLines
		text string
	}{{stdout, `{"Action":`}, {stderr, "warn"}, {stdout, `"run"}` + "\n" + `{"Act`}, {stderr, "ing\n"}, {stdout, "ion\"}\n"}} {
		_, _ = step.to.Write([]byte(step.text))
	}
	want := "{\"Action\":\"run\"}\nwarning\n{\"Action\"}\n"
	if _, got := readRunTestOutput(t, o, 0); string(got) != want {
		t.Fatalf("output = %q, want %q", got, want)
	}
	// A question without a line end still appears, and a line without end needs no memory.
	_, _ = stdout.Write([]byte("Name? "))
	waitCodeStudioLSP(t, "the unfinished line", func() bool { return o.size() == int64(len(want)+6) })
	_, _ = stdout.Write(bytes.Repeat([]byte("a"), codeStudioRunLineLimit+1))
	if got := o.size(); got != int64(len(want)+6+codeStudioRunLineLimit+1) {
		t.Fatalf("size = %d: a long line was held back", got)
	}
}

func TestCodeStudioRunSpecRefusals(t *testing.T) {
	env := func(pairs ...string) map[string]string {
		m := map[string]string{}
		for i := 0; i < len(pairs); i += 2 {
			m[pairs[i]] = pairs[i+1]
		}
		return m
	}
	many := map[string]string{}
	for i := range codeStudioRunEnvEntries + 1 {
		many["V"+strings.Repeat("x", i+1)] = ""
	}
	const secret = "s3cr3t-value"
	for name, tc := range map[string]struct {
		spec codeStudioRunSpec
		code string
	}{
		"nothing to run":     {codeStudioRunSpec{}, "invalid_command"},
		"blank command":      {codeStudioRunSpec{Command: "  "}, "invalid_command"},
		"command and argv":   {codeStudioRunSpec{Command: "ls", Argv: []string{"ls"}}, "invalid_command"},
		"empty program":      {codeStudioRunSpec{Argv: []string{"", "x"}}, "invalid_command"},
		"null byte":          {codeStudioRunSpec{Argv: []string{"ls", "a\x00b"}}, "invalid_command"},
		"long command":       {codeStudioRunSpec{Command: strings.Repeat("a", codeStudioRunCommandLimit+1)}, "invalid_command"},
		"kind":               {codeStudioRunSpec{Command: "ls", Kind: "debug"}, "invalid_kind"},
		"folder":             {codeStudioRunSpec{Command: "ls", Cwd: "/etc"}, "invalid_cwd"},
		"variable name":      {codeStudioRunSpec{Command: "ls", Env: env("A=B", secret)}, "invalid_env"},
		"empty name":         {codeStudioRunSpec{Command: "ls", Env: env("", secret)}, "invalid_env"},
		"our tag":            {codeStudioRunSpec{Command: "ls", Env: env(codeStudioSessionEnv, secret)}, "invalid_env"},
		"null byte in value": {codeStudioRunSpec{Command: "ls", Env: env("A", secret+"\x00")}, "invalid_env"},
		"long value":         {codeStudioRunSpec{Command: "ls", Env: env("A", secret+strings.Repeat("a", codeStudioRunEnvLimit))}, "invalid_env"},
		"many variables":     {codeStudioRunSpec{Command: "ls", Env: many}, "invalid_env"},
	} {
		_, err := checkCodeStudioRunSpec(tc.spec)
		if err == nil {
			t.Errorf("%s: accepted", name)
			continue
		}
		requireCodeStudioError(t, err, http.StatusBadRequest, tc.code)
		if strings.Contains(err.Error(), secret) {
			t.Errorf("%s: the error repeats the value: %v", name, err)
		}
	}
	spec, err := checkCodeStudioRunSpec(codeStudioRunSpec{Name: " Dev\tserver\n", Command: "npm run dev", Env: env("PORT", "1", "_a", "")})
	if err != nil || spec.Kind != "run" || spec.Name != "Dev server" || spec.Cwd != codeStudioWorkspaceRoot {
		t.Fatalf("spec = %+v, %v", spec, err)
	}
	if spec, err = checkCodeStudioRunSpec(codeStudioRunSpec{Argv: []string{"go", "test"}, Kind: "test"}); err != nil || spec.Name != "test" {
		t.Fatalf("spec = %+v, %v", spec, err)
	}
}

func TestCodeStudioRunFinalStates(t *testing.T) {
	code := func(n int) *int { return &n }
	for name, tc := range map[string]struct {
		end           codeStudioRunEnd
		state, reason string
		code          *int
	}{
		"natural end":                 {codeStudioRunEnd{code: code(3)}, "exited", "", code(3)},
		"children cannot be ended":    {codeStudioRunEnd{code: code(0), left: codeStudioLeft{Count: 2}}, "exited", "stop_incomplete", code(0)},
		"stopped":                     {codeStudioRunEnd{cause: "user", code: code(143)}, "stopped", "", code(143)},
		"stopped, code unknown":       {codeStudioRunEnd{cause: "user", lost: errCodeStudioExitUnknown}, "stopped", "", nil},
		"stopped, something is left":  {codeStudioRunEnd{cause: "user", code: code(143), left: codeStudioLeft{Count: 1}}, "exited", "stop_incomplete", code(143)},
		"revoked":                     {codeStudioRunEnd{cause: "access_revoked", code: code(143)}, "stopped", "access_revoked", code(143)},
		"revoked, nobody could check": {codeStudioRunEnd{cause: "access_revoked", failed: errors.New("x")}, "lost", "stop_incomplete", nil},
		"time":                        {codeStudioRunEnd{cause: "time_limit", code: code(137)}, "stopped", "time_limit", code(137)},
		"container stopped":           {codeStudioRunEnd{lost: errCodeStudioContainerStopped}, "lost", "container_stopped", nil},
		"unknown code":                {codeStudioRunEnd{lost: errors.New("internal detail")}, "lost", "exit_unknown", nil},
	} {
		final := tc.end.final()
		if final.State != tc.state || final.ReasonCode != tc.reason || (final.Reason == "") != (tc.reason == "") ||
			(final.ExitCode == nil) != (tc.code == nil) || (tc.code != nil && *final.ExitCode != *tc.code) || strings.Contains(final.Reason, "internal") {
			t.Errorf("%s: %+v, want %s %q", name, final, tc.state, tc.reason)
		}
	}
}

func TestCodeStudioRunEnvironmentIsSorted(t *testing.T) {
	names, entries := codeStudioRunEnvironment(map[string]string{"B": "2=3", "A": ""})
	if strings.Join(names, " ") != "A B" || strings.Join(entries, " ") != "A= B=2=3" {
		t.Fatalf("names %q, entries %q", names, entries)
	}
	if names, _ := codeStudioRunEnvironment(nil); names == nil {
		t.Fatal("the page expects a list")
	}
	started := time.Now()
	if codeStudioSleep(t.Context(), time.Millisecond); time.Since(started) < time.Millisecond {
		t.Fatal("codeStudioSleep did not wait")
	}
}
