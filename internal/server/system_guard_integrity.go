package server

import (
	"context"
	"errors"
	"os"
	"time"

	"aurago/internal/config"
	"aurago/internal/systemguard"
	"aurago/internal/webassets"
)

func checkSystemGuardIntegrity(ctx context.Context, cfg *config.Config, watch *systemguard.State, r *systemguard.Report, refs map[string][]systemguard.Reference) {
	ctx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	exe, err := os.Executable()
	var digest string
	if err == nil {
		digest, err = systemguard.BinaryDigest(ctx, exe)
	}
	compareGuardDigest(r, watch, refs, "binary_integrity", digest, err)
	for _, group := range []struct{ id, dir string }{
		{"tools_integrity", cfg.Directories.ToolsDir},
		{"skills_integrity", cfg.Directories.SkillsDir},
		{"agent_skills_integrity", cfg.Directories.AgentSkillsDir},
	} {
		if group.dir == "" {
			continue
		}
		digest, err := systemguard.ExtensionDigest(ctx, group.dir)
		compareGuardDigest(r, watch, refs, group.id, digest, err)
	}
	const source = "ui_integrity"
	switch err := webassets.Default.Recheck(ctx); {
	case err == nil:
		r.AddCheck(source, systemguard.StatusOK)
	case errors.Is(err, webassets.ErrIntegrity) || errors.Is(err, os.ErrNotExist):
		r.AddCheck(source, systemguard.StatusFinding)
		r.AddFinding(source, "ui_modified", SevCritical)
	default:
		r.AddCheck(source, systemguard.StatusUnknown)
	}
}

// Keep the first complete measurement. A scan alone must never approve a new executable.
func compareGuardDigest(r *systemguard.Report, watch *systemguard.State, refs map[string][]systemguard.Reference, id, digest string, err error) {
	var baseline string
	if watch != nil && watch.Enabled && len(watch.Reference[id]) == 1 {
		baseline = watch.Reference[id][0].Key
	}
	switch {
	case err != nil && !(baseline != "" && errors.Is(err, os.ErrNotExist)):
		r.AddCheck(id, systemguard.StatusUnknown)
	case watch == nil || !watch.Enabled:
		r.AddCheck(id, systemguard.StatusPartial)
	case baseline == "":
		refs[id] = []systemguard.Reference{{Key: digest}}
		r.AddCheck(id, systemguard.StatusOK)
	case digest != baseline:
		r.AddCheck(id, systemguard.StatusFinding)
		severity := SevWarning
		if id == "binary_integrity" {
			severity = SevCritical
		}
		r.Findings = append(r.Findings, systemguard.Finding{Check: id, Code: id + "_changed", Subject: digest, Severity: severity})
	default:
		r.AddCheck(id, systemguard.StatusOK)
	}
}
