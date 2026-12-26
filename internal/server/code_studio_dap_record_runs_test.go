package server

import (
	"fmt"
	"strings"
	"time"
)

const (
	dapRecordGo   = "/workspace/orbit"
	dapRecordPy   = "/workspace/py"
	dapRecordWeb  = "/workspace/web"
	dapRecordLab  = "/workspace/orbit-lab"
	dapRecordPort = 8123 // of the servers among the programs
)

// dapRecording is one file. shows says in a sentence what one finds in it.
type dapRecording struct {
	name, shows string
	lab         bool // needs the packages of orbit-lab
	record      func(r *dapRecorder)
}

type dapRecordPoints = map[string][]map[string]any

func dapRecordGoProgram(program string, points dapRecordPoints, more map[string]any) dapRecordProgram {
	return dapRecordProgramOf("go", dapRecordGo, points, map[string]any{"mode": "debug", "outputMode": "remote", "hideSystemGoroutines": true, "program": program}, more)
}

func dapRecordPyProgram(points dapRecordPoints, more map[string]any) dapRecordProgram {
	return dapRecordProgramOf("python", dapRecordPy, points, map[string]any{"console": "internalConsole", "redirectOutput": true, "subProcess": false}, more)
}

func dapRecordNodeProgram(project string, points dapRecordPoints, more map[string]any) dapRecordProgram {
	return dapRecordProgramOf("node", project, points, map[string]any{"type": "pwa-node", "console": "internalConsole", "outputCapture": "std",
		"sourceMaps": true, "skipFiles": []string{"<node_internals>/**", "**/node_modules/**"}, "__workspaceFolder": project}, more)
}

func dapRecordProgramOf(adapter, project string, points dapRecordPoints, launch, more map[string]any) dapRecordProgram {
	launch["cwd"], launch["args"], launch["env"] = project, []string{}, map[string]string{"ORBIT_MODE": "debug"}
	for name, value := range more {
		launch[name] = value
	}
	// What stops at an error nobody has handled.
	filters := map[string][]string{"go": {"unrecovered-panic", "runtime-fatal-throw"}, "python": {"uncaught"}, "node": {"uncaught"}}[adapter]
	return dapRecordProgram{adapter: adapter, cwd: launch["cwd"].(string), launch: launch, points: points, filters: filters}
}

var dapRecordings = []dapRecording{
	{name: "go-steps", shows: "stop at a breakpoint, over, out, into the standard library and out of it, the end with code 3", record: func(r *dapRecorder) {
		const store = dapRecordGo + "/internal/store/store.go"
		const main = dapRecordGo + "/cmd/orbit/main.go"
		program := dapRecordGoProgram(dapRecordGo+"/cmd/orbit", dapRecordPoints{store: {r.pointAt(store, "s.sats[sat.ID] = sat")}}, map[string]any{"args": []string{"--all", "a b"}})
		r.run(program, func(p *dapRecordPage) {
			at := p.stop()
			p.variables(at.variables["sat"].VariablesReference, nil)
			p.evaluate("s.sats", "watch", at)
			at = p.step("next", at)
			p.evaluate("len(s.sats)", "watch", at)
			at = p.step("stepOut", at)
			p.answer(p.sendPoints(main, r.pointAt(main, "into the standard library")))
			p.proceed(at)
			at = p.stop()
			at = p.step("stepIn", at)
			at = p.step("stepOut", at)
			p.proceed(at)
			p.finish()
		})
	}},
	{name: "go-values", shows: "1,200 goroutines, a list with 10,000 elements in parts, a map, a long text, evaluation in every context, changing a value, a refused completion", record: func(r *dapRecorder) {
		const main = dapRecordGo + "/cmd/fleet/main.go"
		r.run(dapRecordGoProgram(dapRecordGo+"/cmd/fleet", dapRecordPoints{main: {r.pointAt(main, "stop here")}}, nil), func(p *dapRecordPage) {
			at := p.stop()
			numbers := at.variables["numbers"].VariablesReference
			p.variables(numbers, map[string]any{"filter": "indexed", "start": 0, "count": 100})
			p.variables(numbers, map[string]any{"filter": "indexed", "start": 9_900, "count": 100})
			for _, name := range []string{"altitudes", "first"} {
				p.variables(at.variables[name].VariablesReference, nil)
			}
			p.evaluate("first.Next.ID", "hover", at)
			p.evaluate("nobody", "watch", at)
			p.evaluate("numbers[3] + count", "repl", at)
			p.evaluate("text", "clipboard", at)
			p.evaluate("text", "hover", at)
			p.ask("setVariable", map[string]any{"variablesReference": at.scopes[0], "name": "count", "value": "41"})
			p.ask("setVariable", map[string]any{"variablesReference": at.scopes[0], "name": "count", "value": "no number"})
			p.ask("completions", map[string]any{"text": "fir", "column": 4, "frameId": at.frame})
			p.proceed(at)
			p.finish()
		})
	}},
	{name: "go-panic", shows: "a panic, what the adapter says about it, the end with code 2; then the same without a filter for exceptions: no stop", record: func(r *dapRecorder) {
		program := dapRecordGoProgram(dapRecordGo+"/cmd/crash", nil, nil)
		r.run(program, func(p *dapRecordPage) {
			at := p.stop()
			p.ask("exceptionInfo", map[string]any{"threadId": at.ThreadID})
			p.proceed(at)
			p.finish()
		})
		program.filters = nil
		r.run(program, (*dapRecordPage).finish)
	}},
	{name: "go-breakpoints", shows: "a breakpoint on a function, conditions, counts (5, >8, %4, >=3, ==2 and a wrong one), log text, a breakpoint set and a pause asked for while the program runs", record: func(r *dapRecorder) {
		const main = dapRecordGo + "/cmd/signals/main.go"
		point := func(more ...string) map[string]any { return r.pointAt(main, "stop here", more...) }
		program := dapRecordGoProgram(dapRecordGo+"/cmd/signals", dapRecordPoints{main: {point("condition", "n == 3")}}, nil)
		program.functions = []string{"main.main"}
		r.run(program, func(p *dapRecordPage) {
			p.breakpoints(1, main, point, "hitCondition", "5", "hitCondition", ">8", "hitCondition", "%4", "hitCondition", ">=3", "hitCondition", "==2",
				"hitCondition", "often", "condition", "nobody > 1", "condition", "n +", "logMessage", "n is {n}, twice {twice}")
		})
	}},
	{name: "go-build-error", shows: "a program that does not build: the output of the compiler and the refused launch", record: func(r *dapRecorder) {
		r.run(dapRecordGoProgram(dapRecordGo+"/cmd/broken", nil, nil), func(p *dapRecordPage) { p.launchFails() })
	}},
	{name: "go-input", shows: "a program that reads its input and gets none; the page ends it after a few seconds if it has not ended", record: func(r *dapRecorder) {
		r.run(dapRecordGoProgram(dapRecordGo+"/cmd/echo", nil, nil), (*dapRecordPage).waitAndLeave)
	}},
	{name: "go-file-and-flags", shows: "a file as the program, then a package folder with buildFlags as a list and as text", record: func(r *dapRecorder) {
		const file = dapRecordGo + "/tools/version.go"
		points := dapRecordPoints{file: {r.pointAt(file, "stop here")}}
		for _, more := range []map[string]any{{"program": file},
			{"program": dapRecordGo + "/tools", "buildFlags": []string{"-tags=extra", "-ldflags=-X main.version=1.2"}},
			{"program": dapRecordGo + "/tools", "buildFlags": "-tags=extra -ldflags='-X main.version=1.2'"}} {
			r.run(dapRecordGoProgram("", points, more), func(p *dapRecordPage) {
				at := p.stop()
				p.evaluate("version", "watch", at)
				p.proceed(at)
				p.finish()
			})
		}
	}},
	{name: "go-tests", shows: "all tests of a package, one of which fails, then one test, then one subtest", record: func(r *dapRecorder) {
		const folder = dapRecordGo + "/internal/store"
		const file = folder + "/store_test.go"
		run := func(point string, args ...string) {
			points := dapRecordPoints{}
			if point != "" {
				points[file] = []map[string]any{r.pointAt(file, point)}
			}
			r.run(dapRecordGoProgram(folder, points, map[string]any{"mode": "test", "cwd": folder, "args": append([]string{"-test.v"}, args...)}), func(p *dapRecordPage) {
				if point != "" {
					p.proceed(p.stop())
				}
				p.finish()
			})
		}
		run("")
		run("if err != nil ||", "-test.run", "^TestPutGet$")
		run("stop in a subtest", "-test.run", "^TestOpen$/^empty_path$")
	}},
	{name: "go-restart", shows: "stop while the program runs, start again with the same session ID and port, stop while it is paused, start again", record: func(r *dapRecorder) {
		const main = dapRecordGo + "/cmd/serve/main.go"
		r.restart(main, dapRecordGoProgram(dapRecordGo+"/cmd/serve", nil, nil))
	}},

	{name: "python-steps", shows: "stop, values, a list with 10,000 elements in parts, evaluation in every context, completion, changing a value, into the standard library, a jump that is refused and one that is not, a stop at sys.exit(3), the end with code 3", record: func(r *dapRecorder) {
		const main = dapRecordPy + "/main.py"
		r.run(dapRecordPyProgram(dapRecordPoints{main: {r.pointAt(main, "stop here")}}, map[string]any{"program": main, "args": []string{"--all", "a b"}, "justMyCode": false}), func(p *dapRecordPage) {
			at := p.stop()
			p.inside(p.variables(at.variables["satellites"].VariablesReference, nil), "'hubble'")
			at = p.step("stepOut", at)
			at = p.step("next", at)
			numbers := at.variables["numbers"].VariablesReference
			p.variables(numbers, map[string]any{"filter": "indexed", "start": 0, "count": 100})
			p.variables(numbers, map[string]any{"filter": "indexed", "start": 9_900, "count": 100})
			p.inside(p.variables(numbers, nil), "more") // debugpy has pages of its own
			p.evaluate("satellites['hubble'].far", "hover", at)
			p.evaluate("nobody", "watch", at)
			p.evaluate("numbers[3] + count", "repl", at)
			p.evaluate("count = 7", "repl", at)
			p.evaluate("print('from the console')", "repl", at)
			p.evaluate("'orbit ' * 2000", "clipboard", at)
			p.evaluate("'orbit ' * 2000", "hover", at)
			p.ask("completions", map[string]any{"text": "satellites.ke", "column": 14, "frameId": at.frame})
			p.ask("setVariable", map[string]any{"variablesReference": at.scopes[0], "name": "count", "value": "41"})
			p.ask("setVariable", map[string]any{"variablesReference": at.scopes[0], "name": "count", "value": "no number"})
			at = p.step("stepIn", at)
			at = p.step("stepOut", at)
			p.jump(main, "text = json.dumps", at) // refused, because the line is not at its beginning
			at = p.step("next", at)
			p.jump(main, "text = json.dumps", at)
			at = p.stop()
			p.proceed(at)
			p.untilEnd(func(dapRecordStop) {}) // without justMyCode, sys.exit(3) counts as an error
		})
	}},
	{name: "python-breakpoints", shows: "conditions, counts (5, >8, %4, >=3, ==2 and a wrong one), log text, a breakpoint on a function, a breakpoint set and a pause asked for while the program runs", record: func(r *dapRecorder) {
		const main = dapRecordPy + "/signals.py"
		point := func(more ...string) map[string]any { return r.pointAt(main, "stop here", more...) }
		program := dapRecordPyProgram(dapRecordPoints{main: {point("condition", "n == 3")}}, map[string]any{"program": main, "stopOnEntry": true})
		program.functions = []string{"receive"}
		r.run(program, func(p *dapRecordPage) {
			p.breakpoints(2, main, point, "hitCondition", "5", "hitCondition", ">8", "hitCondition", "%4", "hitCondition", ">=3", "hitCondition", "==2",
				"hitCondition", "often", "condition", "nobody > 1", "condition", "n +", "logMessage", "n is {n}, twice {twice}")
		})
	}},
	{name: "python-errors", shows: "an unhandled error with the filter uncaught, then every error with the filter raised, then without a filter", record: func(r *dapRecorder) {
		for _, filters := range [][]string{{"uncaught"}, {"raised"}, {}} {
			program := dapRecordPyProgram(nil, map[string]any{"program": dapRecordPy + "/errors.py"})
			program.filters = filters
			r.run(program, func(p *dapRecordPage) {
				p.untilEnd(func(at dapRecordStop) { p.ask("exceptionInfo", map[string]any{"threadId": at.ThreadID}) })
			})
		}
	}},
	{name: "python-tests", shows: "one test with pytest by its node ID, one that fails, --no-cov without the plugin for it, one test with unittest", record: func(r *dapRecorder) {
		const file = dapRecordPy + "/tests/test_main.py"
		run := func(point, module string, args ...string) {
			points := dapRecordPoints{}
			if point != "" {
				points[file] = []map[string]any{r.pointAt(file, point)}
			}
			r.run(dapRecordPyProgram(points, map[string]any{"module": module, "args": args}), func(p *dapRecordPage) { p.untilEnd(func(dapRecordStop) {}) })
		}
		run("stop in pytest", "pytest", "tests/test_main.py::test_far[535-True]")
		run("", "pytest", "tests/test_main.py::test_fails")
		run("", "pytest", "--no-cov", "tests/test_main.py::test_fails")
		run("stop in unittest", "unittest", "tests.test_main.ReadTest.test_a")
	}},
	{name: "python-input", shows: "a program that reads its input and gets none; the page ends it after a few seconds if it has not ended", record: func(r *dapRecorder) {
		r.run(dapRecordPyProgram(nil, map[string]any{"program": dapRecordPy + "/ask.py"}), (*dapRecordPage).waitAndLeave)
	}},
	{name: "python-start-fails", shows: "a Python that is not there: the refused launch names it", record: func(r *dapRecorder) {
		r.run(dapRecordPyProgram(nil, map[string]any{"program": dapRecordPy + "/main.py", "python": []string{"not-here"}}), (*dapRecordPage).launchFails)
	}},
	{name: "python-restart", shows: "as go-restart", record: func(r *dapRecorder) {
		const main = dapRecordPy + "/serve.py"
		r.restart(main, dapRecordPyProgram(nil, map[string]any{"program": main}))
	}},
}

// breakpoints tries one kind of breakpoint after the other at the same line. The program first
// stops as often as first says, at its beginning and last in a function.
func (p *dapRecordPage) breakpoints(first int, file string, point func(more ...string) map[string]any, kinds ...string) {
	for i := range first {
		at := p.stop()
		if p.functions != nil && i == first-1 {
			p.ask("setFunctionBreakpoints", map[string]any{"breakpoints": []any{}})
		}
		p.proceed(at)
	}
	at := p.stop()
	for i := 0; i < len(kinds); i += 2 {
		p.answer(p.sendPoints(file, point(kinds[i], kinds[i+1])))
		since := p.mark()
		p.proceed(at)
		if kinds[i] == "logMessage" {
			p.printed("n is", since, 2)
			p.ask("pause", map[string]any{"threadId": at.ThreadID})
		}
		at = p.stopOrPause(at)
	}
	// The program runs, and the page wants a stop.
	p.answer(p.sendPoints(file))
	p.proceed(at)
	p.answer(p.sendPoints(file, point()))
	at = p.stop()
	p.answer(p.sendPoints(file))
	p.proceed(at)
	time.Sleep(200 * time.Millisecond)
	p.ask("pause", map[string]any{"threadId": at.ThreadID})
	at = p.stop()
	p.disconnect()
}

// stopOrPause waits for a stop and pauses the program if none comes. js-debug can answer a pause
// and yet not stop, when it is just looking at a breakpoint whose condition fails.
func (p *dapRecordPage) stopOrPause(last dapRecordStop) dapRecordStop {
	stopped := make(chan struct{})
	p.pages.Go(func() {
		for {
			select {
			case <-stopped:
				return
			case <-time.After(2 * time.Second):
				p.send("pause", map[string]any{"threadId": last.ThreadID})
			}
		}
	})
	func() {
		defer close(stopped)
		p.kept = append(p.kept, p.event("stopped"))
	}()
	return p.stop()
}

// untilEnd lets the program go on after each stop.
func (p *dapRecordPage) untilEnd(stopped func(at dapRecordStop)) {
	for {
		m := p.next("a stop or the end", func(m dapTestMessage) bool { return m.Event == "stopped" || m.Event == "terminated" })
		p.kept = append(p.kept, m)
		if m.Event == "terminated" {
			p.finish()
			return
		}
		at := p.stop()
		stopped(at)
		p.proceed(at)
	}
}

// waitAndLeave gives a program that reads its input time to end by itself.
func (p *dapRecordPage) waitAndLeave() {
	p.printed("Your name?", 0, 1)
	time.Sleep(3 * time.Second)
	p.disconnect()
}

func (p *dapRecordPage) launchFails() {
	p.next("the refused launch", func(m dapTestMessage) bool { return m.Type == "response" && m.Command == "launch" && !m.Success })
	p.disconnect()
}

// jump continues at the line with mark, without what lies between.
func (p *dapRecordPage) jump(file, mark string, at dapRecordStop) {
	line := p.pointAt(file, mark)["line"]
	answer := p.ask("gotoTargets", map[string]any{"source": map[string]any{"path": file}, "line": line})
	var id int
	if _, rest, found := strings.Cut(string(answer.Body), `"id":`); found {
		_, _ = fmt.Sscan(strings.TrimLeft(rest, " "), &id)
	}
	p.ask("goto", map[string]any{"threadId": at.ThreadID, "targetId": id})
}

// restart stops a server while it runs and while it is paused, each time with a new start
// under the same session ID right after the end.
func (r *dapRecorder) restart(file string, program dapRecordProgram) {
	id := dapTestID(1)
	r.session = 1
	point := r.pointAt(file, "stop here")
	since := 0
	// The program itself is the child of js-debug.
	do := func(own func(p *dapRecordPage), root func(p *dapRecordPage)) {
		since = r.mark()
		if program.adapter == "node" {
			r.page = func(p *dapRecordPage, _ string) { own(p) }
			r.start(program, id, root)
		} else {
			r.start(program, id, func(p *dapRecordPage) { own(p); root(p) })
		}
		r.pages.Wait()
	}
	ready := make(chan struct{}, 1)
	running := func(p *dapRecordPage) { p.printed("orbit on http", since, 1); ready <- struct{}{} }
	paused := func(p *dapRecordPage) {
		p.printed("orbit on http", since, 1)
		p.answer(p.sendPoints(file, point))
		p.stop()
		ready <- struct{}{}
	}
	stop := func(p *dapRecordPage) { <-ready; p.disconnect() }
	do(running, stop)
	do(paused, stop)
	do(running, stop)
}
