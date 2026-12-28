package server

import (
	"context"
	"fmt"
	"time"

	"aurago/internal/config"
	"aurago/internal/systemguard"
)

func (s *Server) checkSystemGuardRadar(ctx context.Context, r *systemguard.Report, cfg *config.Config, now time.Time) {
	const source = "radar"
	s.radarMu.RLock()
	rt := s.radar
	s.radarMu.RUnlock()
	if !cfg.VirtualDesktop.Radar.Enabled || rt == nil || rt.store == nil {
		r.AddCheck(source, systemguard.StatusUnknown)
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	summary, at, err := rt.store.LatestSecuritySummary(ctx)
	if err != nil || at.IsZero() || at.After(now.Add(time.Minute)) {
		r.AddCheck(source, systemguard.StatusUnknown)
		return
	}
	start := len(r.Findings)
	if now.Sub(at) >= 7*24*time.Hour {
		r.AddFinding(source, "radar_old", SevInfo)
		r.AddCheck(source, systemguard.StatusPartial)
	} else if summary.OnlineHosts == 0 && summary.SecurityWarnings == 0 {
		r.AddCheck(source, systemguard.StatusPartial)
	} else {
		if summary.SecurityWarnings > 0 {
			count := fmt.Sprint(summary.SecurityWarnings)
			r.Findings = append(r.Findings, systemguard.Finding{Check: source, Subject: count, Code: "radar_warnings", Severity: SevWarning, Detail: "× " + count})
		}
		r.Result(source, start)
	}
	r.Checks[len(r.Checks)-1].Detail = at.UTC().Format("2006-01-02 15:04 UTC")
}
