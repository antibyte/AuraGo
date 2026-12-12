package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"

	"aurago/internal/wasbas/compiler"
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
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxProfileBytes+1))
	if err != nil {
		return err
	}
	if len(data) > maxProfileBytes {
		return fmt.Errorf("call profile exceeds %d bytes", maxProfileBytes)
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
