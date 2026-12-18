package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/conformance"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// suiteFuel is the fuel the Node harness and the conformance runner refill (Part 0 §5.6).
const suiteFuel = 10000

func init() {
	register("build-suite", "--out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX] [--passes LIST]", cmdBuildSuite)
}

// suiteManifest is DIR/manifest.json (Part 0 §9.1).
type suiteManifest struct {
	Version int         `json:"version"`
	ABI     int         `json:"abi"`
	Fuel    int         `json:"fuel"`
	Cases   []suiteCase `json:"cases"`
}

type suiteCase struct {
	Name     string                `json:"name"`
	Source   string                `json:"source"`
	Stdin    []string              `json:"stdin"`
	Keys     string                `json:"keys"`
	Endless  bool                  `json:"endless"`
	MaxSteps int64                 `json:"max_steps"`
	Expect   suiteOutcome          `json:"expect"`
	Interp   *suiteOutcome         `json:"interp"`
	Assets   map[string]string     `json:"assets,omitempty"` // path → base64 bytes
	AI       string                `json:"ai,omitempty"`     // raw NAME.ai.json sidecar text (K13)
	Builds   map[string]suiteBuild `json:"builds"`
}

// suiteOutcome is expect or interp of a case. Pix is the pixel hash (P4c
// F.8): the .pix file in expect (null without one), the L1 run's PixelHash
// in interp ("" without a QB screen).
type suiteOutcome struct {
	Stop     string      `json:"stop"`
	ExitCode int         `json:"exit_code"`
	Stdout   string      `json:"stdout"`
	Screen   *string     `json:"screen"`
	Error    *suiteError `json:"error"`
	Pix      *string     `json:"pix"`
}

type suiteError struct {
	Number int `json:"number"`
	Line   int `json:"line"`
}

type suiteBuild struct {
	Wasm    string   `json:"wasm"`
	Map     string   `json:"map"`
	Modules []string `json:"modules"`
	Imports []string `json:"imports"`
	Bytes   int      `json:"bytes"`
}

func cmdBuildSuite(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("build-suite", stderr)
	outDir := fl.String("out", "", "output directory (required)")
	suiteDir := fl.String("suite", "", "conformance directory (default: internal/wasbas/testdata/conformance)")
	profileList := fl.String("profiles", "debug,ide,release", "comma-separated build profiles")
	filter := fl.String("filter", "", "only cases whose name matches this regular expression")
	passList := fl.String("passes", "", "optimizer pass list for the L1 reference and every build (see wasbas-dev passes)")
	pos, err := parseFlags(fl, args)
	if err != nil {
		return exitUsage
	}
	if len(pos) != 0 || *outDir == "" {
		fmt.Fprintln(stderr, "build-suite: --out is required and no PATH is taken")
		return exitUsage
	}
	profiles, err := parseProfiles(*profileList)
	if err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	if _, err := passFlag(*passList, ir.L1, ir.ProfileNone); err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	var re *regexp.Regexp
	if *filter != "" {
		if re, err = regexp.Compile(*filter); err != nil {
			fmt.Fprintf(stderr, "build-suite: %v\n", err)
			return exitUsage
		}
	}
	dir := *suiteDir
	if dir == "" {
		dir = conformance.DefaultDir()
	}
	cases, err := conformance.Load(dir)
	if err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	manifest := suiteManifest{Version: 1, ABI: 1, Fuel: suiteFuel, Cases: []suiteCase{}}
	failed := 0
	for _, c := range cases {
		if re != nil && !re.MatchString(c.Name) {
			continue
		}
		sc, ok, err := buildCase(c, *outDir, profiles, *passList, stderr)
		if err != nil {
			fmt.Fprintf(stderr, "build-suite: %v\n", err)
			return exitUsage
		}
		if !ok {
			failed++
		}
		manifest.Cases = append(manifest.Cases, sc)
	}
	var buf bytes.Buffer
	if err := writeJSON(&buf, manifest); err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	if err := os.WriteFile(filepath.Join(*outDir, "manifest.json"), buf.Bytes(), 0o644); err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	fmt.Fprintf(stdout, "build-suite: %d cases, %d failed, written to %s\n", len(manifest.Cases), failed, *outDir)
	if failed > 0 {
		return exitInternal
	}
	return exitOK
}

func parseProfiles(list string) ([]ir.Profile, error) {
	var out []ir.Profile
	for _, name := range strings.Split(list, ",") {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		p, err := ir.ParseProfile(name)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("no profiles in %q", list)
	}
	return out, nil
}

// buildCase runs the L1 interpreter reference (non-endless cases) and builds every profile,
// both with the --passes list passList, which cmdBuildSuite has already checked.
// ok is false when a stage failed; err is an I/O error that aborts the whole suite.
func buildCase(c *conformance.Case, outDir string, profiles []ir.Profile, passList string, stderr io.Writer) (suiteCase, bool, error) {
	ctx := context.Background()
	p := project.Single(filepath.Base(c.Path), c.Source)
	sc := suiteCase{Name: c.Name, Source: repoRelative(c.Path), Stdin: nonNilStrings(c.Stdin), Keys: c.Keys, Endless: c.Endless, MaxSteps: c.MaxSteps}
	sc.Expect = suiteOutcome{Stop: c.Stop, ExitCode: c.ExitCode, Stdout: c.Stdout, Screen: c.Screen, Pix: c.Pix}
	if c.Error != nil {
		sc.Expect.Error = &suiteError{Number: c.Error.Number, Line: c.Error.Line}
	}
	if len(c.Assets) > 0 {
		sc.Assets = map[string]string{}
		for p, b := range c.Assets {
			sc.Assets[p] = base64.StdEncoding.EncodeToString(b)
		}
	}
	if c.AI != nil {
		sc.AI = string(c.AI)
	}
	sc.Builds = map[string]suiteBuild{}
	ok := true
	if !c.Endless {
		l1, err := passFlag(passList, ir.L1, ir.ProfileNone)
		if err != nil {
			return sc, false, err
		}
		res := compiler.IRWith(ctx, p, ir.L1, ir.ProfileNone, l1)
		if res.Module == nil {
			fmt.Fprintf(stderr, "%s: L1 failed\n", c.Name)
			printDiags(stderr, res.FileSet, res.Diagnostics)
			ok = false
		} else {
			r := interp.Run(ctx, res.Module, interp.Options{Stdin: c.Stdin, Keys: c.Keys, MaxSteps: c.MaxSteps, Assets: c.AssetLoader(), AI: c.ScriptAI()})
			screen, pix := r.Screen, r.PixelHash
			sc.Interp = &suiteOutcome{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: &screen, Pix: &pix}
			if r.Error != nil {
				sc.Interp.Error = &suiteError{Number: r.Error.Number, Line: r.Error.Line}
			}
		}
	}
	for _, prof := range profiles {
		if c.Endless && prof == ir.ProfileRelease {
			continue
		}
		bo, err := passFlag(passList, ir.L2, prof)
		if err != nil {
			return sc, false, err
		}
		b := compiler.BuildWith(ctx, p, prof, bo)
		if b.Wasm == nil {
			fmt.Fprintf(stderr, "%s (%s): build failed\n", c.Name, prof)
			printDiags(stderr, b.FileSet, b.Diagnostics)
			ok = false
			continue
		}
		if err := os.MkdirAll(filepath.Join(outDir, c.Name), 0o755); err != nil {
			return sc, false, err
		}
		wasmRel := c.Name + "/" + prof.String() + ".wasm"
		mapRel := c.Name + "/" + prof.String() + ".map.json"
		if err := os.WriteFile(filepath.Join(outDir, filepath.FromSlash(wasmRel)), b.Wasm, 0o644); err != nil {
			return sc, false, err
		}
		if err := os.WriteFile(filepath.Join(outDir, filepath.FromSlash(mapRel)), b.DebugMap, 0o644); err != nil {
			return sc, false, err
		}
		sc.Builds[prof.String()] = suiteBuild{Wasm: wasmRel, Map: mapRel, Modules: nonNilStrings(b.Modules), Imports: nonNilStrings(b.Imports), Bytes: len(b.Wasm)}
	}
	return sc, ok, nil
}

// repoRelative returns abs relative to the nearest directory above it that holds go.mod,
// with forward slashes; without such a directory it returns abs with forward slashes.
func repoRelative(abs string) string {
	dir := filepath.Dir(abs)
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			if rel, err := filepath.Rel(dir, abs); err == nil {
				return filepath.ToSlash(rel)
			}
			break
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return filepath.ToSlash(abs)
}

func nonNilStrings(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
