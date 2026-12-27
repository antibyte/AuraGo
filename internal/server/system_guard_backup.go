package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"aurago/internal/config"
	"aurago/internal/systemguard"
)

// The server can attest to the response write, not to client storage or recovery.
type backupReceipt struct {
	LastAttempt time.Time `json:"last_attempt"`
	LastSuccess time.Time `json:"last_success,omitzero"`
	Failed      bool      `json:"failed"`
	Encrypted   bool      `json:"encrypted"`
	Skipped     int       `json:"skipped"`
}

const guardBackupName = "systemguard-backup.json"

func readBackupReceipt(dir string) (backupReceipt, error) {
	var b backupReceipt
	if dir == "" {
		return b, os.ErrInvalid
	}
	filename := filepath.Join(dir, guardBackupName)
	info, err := os.Lstat(filename)
	if err != nil {
		return b, err
	}
	if !info.Mode().IsRegular() || info.Size() > 4096 {
		return b, os.ErrInvalid
	}
	f, err := os.Open(filename)
	if err != nil {
		return b, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, 4097))
	if err != nil {
		return b, err
	}
	if len(data) > 4096 || json.Unmarshal(data, &b) != nil || b.LastAttempt.IsZero() || b.LastSuccess.After(b.LastAttempt) || (!b.Failed && !b.LastSuccess.Equal(b.LastAttempt)) || b.Skipped < 0 {
		return backupReceipt{}, os.ErrInvalid
	}
	return b, nil
}

func (s *Server) recordBackupExport(dir string, success, encrypted bool, skipped int) {
	if dir == "" {
		return
	}
	g := &s.systemGuard
	g.backupMu.Lock()
	defer g.backupMu.Unlock()
	b, err := readBackupReceipt(dir)
	if errors.Is(err, os.ErrNotExist) {
		err = nil
	}
	if err == nil {
		b.LastAttempt = time.Now().UTC()
		b.Failed = !success
		if success {
			b.LastSuccess = b.LastAttempt
			b.Encrypted = encrypted
			b.Skipped = skipped
		}
		var data []byte
		data, err = json.Marshal(b)
		if err == nil {
			err = config.WriteFileAtomic(filepath.Join(dir, guardBackupName), data, 0600)
		}
	}
	g.backupWriteFailed = err != nil
	if err != nil && s.Logger != nil {
		s.Logger.Warn("[SystemGuard] Backup export status could not be saved")
	}
}

func (g *systemGuardRuntime) checkBackup(r *systemguard.Report, dir string, now time.Time) {
	const source = "backup"
	g.backupMu.Lock()
	b, err := readBackupReceipt(dir)
	lost := g.backupWriteFailed
	g.backupMu.Unlock()
	if err != nil || lost || b.LastAttempt.After(now.Add(time.Minute)) {
		r.AddCheck(source, systemguard.StatusUnknown)
		return
	}
	start := len(r.Findings)
	if b.Failed {
		r.AddFinding(source, "backup_failed", SevWarning)
	}
	if !b.LastSuccess.IsZero() {
		if !b.Encrypted {
			r.AddFinding(source, "backup_plain", SevWarning)
		}
		if b.Skipped > 0 {
			r.Findings = append(r.Findings, systemguard.Finding{Check: source, Code: "backup_partial", Severity: SevWarning, Detail: fmt.Sprintf("× %d", b.Skipped)})
		}
		if now.Sub(b.LastSuccess) >= 7*24*time.Hour {
			r.AddFinding(source, "backup_old", SevWarning)
		}
	}
	r.Result(source, start)
	if !b.LastSuccess.IsZero() {
		r.Checks[len(r.Checks)-1].Detail = b.LastSuccess.UTC().Format("2006-01-02 15:04 UTC")
	}
}
