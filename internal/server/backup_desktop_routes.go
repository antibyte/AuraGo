package server

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/desktopbackup"
)

const (
	backupReportsKept = 4
	backupEstimateTTL = time.Minute
)

// backupEstimateLimit bounds the walk of one estimate; tests shorten it.
var backupEstimateLimit = 5 * time.Second

// agoBackupReport says what one backup took and what is missing from it.
type agoBackupReport struct {
	ID        string `json:"id"`
	CreatedAt string `json:"created_at"`
	desktopbackup.Report
}

type agoBackupEstimate struct {
	Available     bool           `json:"available"`
	Files         int            `json:"files"`
	Bytes         int64          `json:"bytes"`
	FitsBytes     int64          `json:"fits_bytes"`
	Truncated     bool           `json:"truncated"`
	Skipped       int            `json:"skipped"`
	SkippedCounts map[string]int `json:"skipped_counts"`
}

// keepBackupReport stores the report in memory and returns its id.
func (s *Server) keepBackupReport(report desktopbackup.Report) string {
	var raw [16]byte
	_, _ = rand.Read(raw[:])
	entry := agoBackupReport{ID: hex.EncodeToString(raw[:]), CreatedAt: time.Now().UTC().Format(time.RFC3339), Report: report}
	s.backup.reportMu.Lock()
	defer s.backup.reportMu.Unlock()
	s.backup.reports = append(s.backup.reports, entry)
	if extra := len(s.backup.reports) - backupReportsKept; extra > 0 {
		s.backup.reports = slices.Delete(s.backup.reports, 0, extra)
	}
	return entry.ID
}

func handleBackupReport(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		id := r.URL.Query().Get("id")
		s.backup.reportMu.Lock()
		i := slices.IndexFunc(s.backup.reports, func(e agoBackupReport) bool { return e.ID == id })
		var found agoBackupReport
		if i >= 0 {
			found = s.backup.reports[i]
		}
		s.backup.reportMu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if i < 0 {
			w.WriteHeader(http.StatusNotFound)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "not_found"})
			return
		}
		_ = json.NewEncoder(w).Encode(found)
	}
}

// handleBackupEstimate says how large the desktop part would be. One estimate runs at a time; a waiting request gets
// the result of the running one.
func handleBackupEstimate(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		s.backup.estimateMu.Lock()
		if s.backup.estimate == nil || time.Since(s.backup.estimateAt) >= backupEstimateTTL {
			// A caller that leaves must not leave a cut-off result for the next one.
			ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), backupEstimateLimit)
			estimate := s.estimateDesktop(ctx)
			cancel()
			s.backup.estimate, s.backup.estimateAt = &estimate, time.Now()
		}
		estimate := *s.backup.estimate
		s.backup.estimateMu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(estimate)
	}
}

// estimateDesktop walks and stats only. It assumes a backup with a password, so possible secrets count.
func (s *Server) estimateDesktop(ctx context.Context) agoBackupEstimate {
	out := agoBackupEstimate{SkippedCounts: map[string]int{}}
	src := s.desktopSources()
	if info, err := os.Stat(src.roots.Workspace); src.roots.Workspace == "" || err != nil || !info.IsDir() {
		return out
	}
	out.Available = true
	o, _ := src.options(ctx, s.Logger, nil, nil, func(name string) (string, error) {
		database := src.sqlite[name]
		if database == "" {
			return "", nil
		}
		if _, err := os.Stat(database); err != nil {
			if errors.Is(err, fs.ErrNotExist) {
				return "", nil
			}
			return "", err
		}
		abs, err := filepath.Abs(database)
		if err != nil {
			return "", err
		}
		return agoSQLiteURI(abs, "mode=ro&_pragma=busy_timeout%281000%29"), nil
	})
	var used int64
	for _, database := range src.databases {
		if info, err := os.Stat(database); err == nil {
			used += info.Size()
		}
	}
	o.Budget, o.BudgetReason = backupDesktopBudget(used, src.dataDir)
	o.Bundled = desktop.UnchangedBundledQuick(src.roots.Workspace)
	selection, report, err := desktopbackup.Plan(ctx, o)
	out.Files, out.Bytes = selection.Totals()
	out.FitsBytes = report.Bytes
	if err != nil {
		// The budget was not applied to everything that was counted.
		out.Truncated, out.FitsBytes = true, out.Bytes
	}
	out.Skipped = agoSkippedTotal(report)
	for reason, n := range report.SkippedCounts {
		out.SkippedCounts[reason] = n
	}
	return out
}
