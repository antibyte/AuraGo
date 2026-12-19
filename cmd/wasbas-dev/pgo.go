package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
)

const maxProfileBytes = 4 << 20

type callProfile struct {
	Version int               `json:"version"`
	Source  string            `json:"source_sha256"`
	Calls   map[string]uint64 `json:"calls"`
}

// Bind measurements to the sorted project sources and selected entry.
// No input, output, arguments or project text go in the profile.
func sourceDigest(p *project.Project) string {
	h := sha256.New()
	enc := json.NewEncoder(h)
	_ = enc.Encode(p.Entry)
	_ = enc.Encode(p.Files)
	return fmt.Sprintf("%x", h.Sum(nil))
}

func writePGO(path string, p *project.Project, counts map[string]uint64) error {
	data, err := json.Marshal(callProfile{1, sourceDigest(p), counts})
	if err != nil {
		return err
	}
	if len(data) >= maxProfileBytes {
		return fmt.Errorf("call profile exceeds %d bytes", maxProfileBytes)
	}
	return os.WriteFile(path, append(data, '\n'), 0600)
}

func readProfileFile(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxProfileBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxProfileBytes {
		return nil, fmt.Errorf("profile input exceeds %d bytes", maxProfileBytes)
	}
	return data, nil
}

// loadPGOScenario accepts gallery inputs. Only the CLI controls the execution
// budgets. A fixture's max_steps is for the optimized gallery test, not L0.
func loadPGOScenario(path string, opts *interp.Options) error {
	data, err := readProfileFile(path)
	if err != nil {
		return err
	}
	var script *struct {
		Stdin     []string        `json:"stdin"`
		Keys      string          `json:"keys"`
		Frames    int             `json:"frames"`
		KeyEvents []host.KeyEvent `json:"key_events"`
		MaxSteps  int64           `json:"max_steps"`
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&script); err != nil {
		return err
	}
	if script == nil || dec.Decode(new(any)) != io.EOF {
		return fmt.Errorf("expected a single scenario object")
	}
	if script.Frames < 0 || script.Frames > 6000 || script.Frames == 0 && len(script.KeyEvents) != 0 {
		return fmt.Errorf("frames must be in 0..6000 and positive for key events")
	}
	for i, e := range script.KeyEvents {
		if _, ok := host.KeyCode(e.Key); !ok || e.Frame < 0 || e.Hold < 0 {
			return fmt.Errorf("invalid key event %d", i)
		}
	}
	opts.Stdin, opts.Keys = script.Stdin, script.Keys
	opts.MaxFrames, opts.KeyEvents = script.Frames, script.KeyEvents
	return nil
}

func applyPGO(path string, p *project.Project, prof ir.Profile, options *compiler.Options) error {
	if prof != ir.ProfileRelease {
		return fmt.Errorf("requires --profile release")
	}
	if options.Passes == nil {
		set := opt.ForProfile(prof)
		options.Passes = &set
	}
	if !options.Passes.Inline {
		return fmt.Errorf("requires the inline pass")
	}
	data, err := readProfileFile(path)
	if err != nil {
		return err
	}
	var profile callProfile
	if err := json.Unmarshal(data, &profile); err != nil {
		return err
	}
	if profile.Version != 1 || profile.Calls == nil {
		return fmt.Errorf("invalid or unsupported call profile")
	}
	if profile.Source != sourceDigest(p) {
		return fmt.Errorf("profile does not match project sources")
	}
	// Ignore startup noise and use only entries with at least 5% of the
	// busiest user function's call count. No untrusted count changes a cap.
	var peak uint64
	for _, n := range profile.Calls {
		peak = max(peak, n)
	}
	hot := map[string]bool{}
	for name, n := range profile.Calls {
		if n >= 32 && n > (peak-1)/20 {
			hot[name] = true
		}
	}
	options.Passes.Profile = &opt.CallProfile{Hot: hot}
	return nil
}
