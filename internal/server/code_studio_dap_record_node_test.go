package server

import (
	"encoding/json"
	"strings"
)

// The process a Node session starts comes as a child of js-debug, so the root only waits.
var dapRecordNodeRuns = []dapRecording{
	{name: "node-steps", shows: "stop, values, a list with 10,000 elements in parts, evaluation in every context, a hover that changes something, completion, changing a value, steps, the end with code 3; then the same program with outputCapture console, whose object can be opened", record: func(r *dapRecorder) {
		const main = dapRecordWeb + "/src/main.js"
		more := map[string]any{"program": main, "args": []string{"--all", "a b"}}
		r.page = func(p *dapRecordPage, _ string) {
			at := p.stop()
			p.variables(at.variables["satellite"].VariablesReference, nil)
			at = p.step("stepOut", at)
			at = p.step("next", at)
			numbers := at.variables["numbers"].VariablesReference
			if numbers == 0 && len(at.scopes) > 1 { // in a scope of its own
				for _, variable := range p.variables(at.scopes[1], nil) {
					if variable.Name == "numbers" {
						numbers = variable.VariablesReference
					}
				}
			}
			p.variables(numbers, map[string]any{"filter": "indexed", "start": 0, "count": 100})
			p.variables(numbers, map[string]any{"filter": "indexed", "start": 9_900, "count": 100})
			p.variables(numbers, map[string]any{"filter": "named"})
			p.evaluate("satellite.altitude", "hover", at)
			p.evaluate("numbers.push(1)", "hover", at)
			p.evaluate("nobody", "watch", at)
			p.evaluate("numbers[3] + numbers.length", "repl", at)
			p.evaluate("satellite", "repl", at)
			p.evaluate("'orbit '.repeat(2000)", "clipboard", at)
			p.evaluate("'orbit '.repeat(2000)", "hover", at)
			p.ask("completions", map[string]any{"text": "satellite.al", "column": 13, "frameId": at.frame})
			p.ask("setVariable", map[string]any{"variablesReference": numbers, "name": "0", "value": "41"})
			p.ask("setVariable", map[string]any{"variablesReference": numbers, "name": "0", "value": "no number"})
			p.proceed(at)
		}
		r.run(dapRecordNodeProgram(dapRecordWeb, dapRecordPoints{main: {r.pointAt(main, "stop here")}}, more), (*dapRecordPage).finish)
		r.page = func(p *dapRecordPage, _ string) {
			m := p.next("an object in the output", func(m dapTestMessage) bool {
				var body dapRecordVariable
				_ = json.Unmarshal(m.Body, &body)
				return m.Event == "output" && body.VariablesReference > 0
			})
			var body dapRecordVariable
			_ = json.Unmarshal(m.Body, &body)
			at := p.stop()
			for _, argument := range p.variables(body.VariablesReference, nil) {
				if argument.VariablesReference > 0 {
					p.variables(argument.VariablesReference, nil)
				}
			}
			p.proceed(at)
		}
		more["outputCapture"] = "console"
		r.run(dapRecordNodeProgram(dapRecordWeb, dapRecordPoints{main: {r.pointAt(main, "stop here")}}, more), (*dapRecordPage).finish)
	}},
	{name: "node-breakpoints", shows: "a stop at the beginning, conditions, counts (5, >8, %4, >=3, ==2 and a wrong one), log text, a breakpoint set and a pause asked for while the program runs", record: func(r *dapRecorder) {
		const main = dapRecordWeb + "/src/signals.js"
		point := func(more ...string) map[string]any { return r.pointAt(main, "stop here", more...) }
		r.page = func(p *dapRecordPage, _ string) {
			p.breakpoints(1, main, point, "hitCondition", "5", "hitCondition", ">8", "hitCondition", "%4", "hitCondition", ">=3", "hitCondition", "==2",
				"hitCondition", "often", "condition", "nobody > 1", "condition", "n +", "logMessage", "n is {n}, twice {twice}")
		}
		r.run(dapRecordNodeProgram(dapRecordWeb, dapRecordPoints{main: {point("condition", "n === 3")}}, map[string]any{"program": main, "stopOnEntry": true}), (*dapRecordPage).finish)
	}},
	{name: "node-errors", shows: "an unhandled error with the filter uncaught, then every error with the filter all, then without a filter", record: func(r *dapRecorder) {
		r.page = func(p *dapRecordPage, _ string) {
			p.untilEnd(func(at dapRecordStop) { p.ask("exceptionInfo", map[string]any{"threadId": at.ThreadID}) })
		}
		for _, filters := range [][]string{{"uncaught"}, {"all"}, {}} {
			program := dapRecordNodeProgram(dapRecordWeb, nil, map[string]any{"program": dapRecordWeb + "/src/errors.js"})
			program.filters = filters
			r.run(program, (*dapRecordPage).finish)
		}
	}},
	{name: "node-child", shows: "a program that starts another Node process, with a stop in both", record: func(r *dapRecorder) {
		const parent, child = dapRecordWeb + "/src/parent.js", dapRecordWeb + "/src/child.js"
		r.page = func(p *dapRecordPage, _ string) { p.proceed(p.stop()) }
		r.run(dapRecordNodeProgram(dapRecordWeb, dapRecordPoints{parent: {r.pointAt(parent, "stop in the parent")}, child: {r.pointAt(child, "stop in the child")}},
			map[string]any{"program": parent}), (*dapRecordPage).finish)
	}},
	{name: "node-typescript", shows: "TypeScript with tsx: the process of tsx, then that of the program, which stops in the .ts file", record: func(r *dapRecorder) {
		const main = dapRecordWeb + "/src/typed.ts"
		r.page = func(p *dapRecordPage, _ string) { p.untilEnd(func(at dapRecordStop) { p.step("next", at) }) }
		r.run(dapRecordNodeProgram(dapRecordWeb, dapRecordPoints{main: {r.pointAt(main, "stop here")}}, map[string]any{"program": main, "runtimeExecutable": "tsx"}), (*dapRecordPage).finish)
	}},
	{name: "node-scripts", shows: "npm, pnpm and yarn run start, npm run with two commands and a line of /bin/sh -c: the processes each one has; last npm again with resolveSourceMapLocations, which ends its warnings", record: func(r *dapRecorder) {
		for _, line := range [][]string{{"npm", "run", "start"}, {"pnpm", "run", "start"}, {"yarn", "run", "start"}, {"npm", "run", "chain"},
			{"/bin/sh", "-c", "cd src && node quick.js && ORBIT_MODE=shell node main.js 'a b'"}} {
			r.run(dapRecordNodeProgram(dapRecordWeb, nil, map[string]any{"runtimeExecutable": line[0], "runtimeArgs": line[1:]}), (*dapRecordPage).finish)
		}
		r.run(dapRecordNodeProgram(dapRecordWeb, nil, map[string]any{"runtimeExecutable": "npm", "runtimeArgs": []string{"run", "start"},
			"resolveSourceMapLocations": []string{dapRecordWeb + "/**", "!**/node_modules/**"}}), (*dapRecordPage).finish)
	}},
	{name: "node-script-refused", shows: "npm run start whose own process the page refuses: the program still reports and stops", record: func(r *dapRecorder) {
		const main = dapRecordWeb + "/src/main.js"
		r.refuse = func(name string) bool { return strings.Contains(name, "npm") }
		r.page = func(p *dapRecordPage, _ string) { p.proceed(p.stop()) }
		r.run(dapRecordNodeProgram(dapRecordWeb, dapRecordPoints{main: {r.pointAt(main, "stop here")}}, map[string]any{"runtimeExecutable": "npm", "runtimeArgs": []string{"run", "start"}}), (*dapRecordPage).finish)
	}},
	{name: "node-input", shows: "as go-input", record: func(r *dapRecorder) {
		r.run(dapRecordNodeProgram(dapRecordWeb, nil, map[string]any{"program": dapRecordWeb + "/src/ask.js"}), (*dapRecordPage).waitAndLeave)
	}},
	{name: "node-start-fails", shows: "a runtime that is not there: no answer to the launch, the end comes from the bridge", record: func(r *dapRecorder) {
		r.run(dapRecordNodeProgram(dapRecordWeb, nil, map[string]any{"program": dapRecordWeb + "/src/main.js", "runtimeExecutable": "not-here"}), (*dapRecordPage).over)
	}},
	{name: "node-restart", shows: "as go-restart", record: func(r *dapRecorder) {
		const main = dapRecordWeb + "/src/serve.js"
		r.restart(main, dapRecordNodeProgram(dapRecordWeb, nil, map[string]any{"program": main}))
	}},
	{name: "node-test", shows: "one test of a file with node --test by its name", record: func(r *dapRecorder) {
		const file = dapRecordLab + "/node-test/satellites.test.js"
		r.page = func(p *dapRecordPage, _ string) { p.untilEnd(func(dapRecordStop) {}) }
		r.run(dapRecordNodeProgram(dapRecordLab, dapRecordPoints{file: {r.pointAt(file, "it('adds'")}},
			map[string]any{"program": file, "runtimeArgs": []string{"--test", "--test-name-pattern=^adds$"}}), (*dapRecordPage).finish)
	}},
	// vitest 5 joins the names of a suite and its test with " > ", older versions with a blank.
	{name: "node-vitest", lab: true, shows: "one test with vitest by its name", record: func(r *dapRecorder) {
		const file = dapRecordLab + "/src/satellites.test.ts"
		r.page = func(p *dapRecordPage, _ string) { p.untilEnd(func(dapRecordStop) {}) }
		r.run(dapRecordNodeProgram(dapRecordLab, dapRecordPoints{file: {r.pointAt(file, "'hubble').seen).toBe(3)")}}, map[string]any{"runtimeExecutable": "vitest",
			"runtimeArgs": []string{"run", "--no-file-parallelism", "--testTimeout=0", "-t", "^find(?: >)? returns the satellite$", "src/satellites.test.ts"}}), (*dapRecordPage).finish)
	}},
	{name: "node-jest", lab: true, shows: "one test with jest by its name", record: func(r *dapRecorder) {
		const file = dapRecordLab + "/jest/satellites.test.cjs"
		r.page = func(p *dapRecordPage, _ string) { p.untilEnd(func(dapRecordStop) {}) }
		r.run(dapRecordNodeProgram(dapRecordLab, dapRecordPoints{file: {r.pointAt(file, "'hubble').seen).toBe(3)")}}, map[string]any{"runtimeExecutable": "jest",
			"runtimeArgs": []string{"--rootDir", "jest", "--runInBand", "--testTimeout=3600000", "-t", "^find returns the satellite$", "jest/satellites.test.cjs"}}), (*dapRecordPage).finish)
	}},
}
