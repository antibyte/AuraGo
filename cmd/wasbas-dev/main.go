// Command wasbas-dev is the WasBas developer CLI (Part 0 §9):
//
//	wasbas-dev check [--json] PATH
//	wasbas-dev build --profile debug|ide|release -o OUT.wasm [--map OUT.map.json] [--passes LIST] PATH
//	wasbas-dev run [--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH
//	wasbas-dev ir [--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--func NAME] PATH
//	wasbas-dev dump [--tokens | --ast] PATH
//	wasbas-dev build-suite --out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX] [--passes LIST]
//	wasbas-dev passes
//	wasbas-dev numcorpus --out FILE [--seed N]
//	wasbas-dev qbshot [--scale N] [--frames N] [--steps N] PATH OUT.png
//	wasbas-dev reference
//	wasbas-dev diagnostics
//
// PATH is a .bas file or a project directory. Each command file registers its commands in init.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
)

// Exit codes (Part 0 §9).
const (
	exitOK       = 0
	exitCompile  = 1
	exitUsage    = 2
	exitInternal = 3
	exitRuntime  = 4
	exitStopped  = 5
)

// command is one subcommand: its usage line and its entry point.
type command struct {
	usage string
	run   func(args []string, stdout, stderr io.Writer) int
}

var commands = map[string]command{}

func register(name, usage string, fn func(args []string, stdout, stderr io.Writer) int) {
	commands[name] = command{usage: usage, run: fn}
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 {
		printUsage(stderr)
		return exitUsage
	}
	if args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		printUsage(stdout)
		return exitOK
	}
	c, ok := commands[args[0]]
	if !ok {
		fmt.Fprintf(stderr, "wasbas-dev: unknown command %q\n", args[0])
		printUsage(stderr)
		return exitUsage
	}
	return c.run(args[1:], stdout, stderr)
}

func printUsage(w io.Writer) {
	names := make([]string, 0, len(commands))
	for name := range commands {
		names = append(names, name)
	}
	sort.Strings(names)
	fmt.Fprintln(w, "usage:")
	for _, name := range names {
		fmt.Fprintf(w, "  wasbas-dev %s %s\n", name, commands[name].usage)
	}
}

// newFlags returns a flag set that reports errors to stderr instead of exiting.
func newFlags(name string, stderr io.Writer) *flag.FlagSet {
	fl := flag.NewFlagSet("wasbas-dev "+name, flag.ContinueOnError)
	fl.SetOutput(stderr)
	return fl
}

// parseFlags parses flags that may appear before or after the positional arguments.
func parseFlags(fl *flag.FlagSet, args []string) ([]string, error) {
	var positional []string
	for {
		if err := fl.Parse(args); err != nil {
			return nil, err
		}
		rest := fl.Args()
		if len(rest) == 0 {
			return positional, nil
		}
		positional = append(positional, rest[0])
		args = rest[1:]
	}
}

// onePath parses args and returns the single PATH argument, or a usage exit code.
func onePath(fl *flag.FlagSet, args []string, stderr io.Writer) (string, int) {
	pos, err := parseFlags(fl, args)
	if err != nil {
		return "", exitUsage
	}
	if len(pos) != 1 {
		fmt.Fprintf(stderr, "%s: want exactly one PATH, got %d\n", fl.Name(), len(pos))
		return "", exitUsage
	}
	return pos[0], exitOK
}

// loadProject loads a .bas file or a project directory; I/O errors are usage errors.
func loadProject(path string, stderr io.Writer) (*project.Project, bool) {
	p, err := project.Load(path)
	if err != nil {
		fmt.Fprintf(stderr, "wasbas-dev: %v\n", err)
		return nil, false
	}
	return p, true
}

// entryFile returns the project's entry file.
func entryFile(p *project.Project) (project.File, bool) {
	for _, f := range p.Files {
		if f.Path == p.Entry && p.Entry != "" {
			return f, true
		}
	}
	return project.File{}, false
}

// levelAndProfile validates --level and --profile.
func levelAndProfile(level int, profile string, stderr io.Writer) (ir.Level, ir.Profile, bool) {
	if level < 0 || level > 2 {
		fmt.Fprintf(stderr, "wasbas-dev: --level must be 0, 1 or 2, got %d\n", level)
		return 0, 0, false
	}
	prof, err := ir.ParseProfile(profile)
	if err != nil {
		fmt.Fprintf(stderr, "wasbas-dev: %v\n", err)
		return 0, 0, false
	}
	return ir.Level(level), prof, true
}

func printDiags(w io.Writer, fs *source.FileSet, ds []diag.Diagnostic) {
	for _, d := range ds {
		fmt.Fprintln(w, diag.Format(fs, d))
	}
}

// diagExit is 3 for an internal compiler error (WB9xxx), 1 for any other error, else 0.
func diagExit(ds []diag.Diagnostic) int {
	code := exitOK
	for _, d := range ds {
		if d.Severity != diag.Error {
			continue
		}
		if strings.HasPrefix(string(d.Code), "WB9") {
			return exitInternal
		}
		code = exitCompile
	}
	return code
}

// moduleExit is the exit code when no module came back: diagExit, or 3 without any error.
func moduleExit(ds []diag.Diagnostic) int {
	if code := diagExit(ds); code != exitOK {
		return code
	}
	return exitInternal
}

func writeJSON(w io.Writer, v any) error {
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	return enc.Encode(v)
}
