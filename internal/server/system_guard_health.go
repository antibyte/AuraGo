package server

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/security"
	"aurago/internal/systemguard"
)

// Keep only recent event times. An IP and account failure represent one attempt.
type systemGuardActivity struct {
	mu             sync.Mutex
	failures       [32]time.Time
	cursor         int
	lock, recovery time.Time
	consecutive    int
}

const loginWindow = 10 * time.Minute

func (a *systemGuardActivity) recent(now time.Time) int {
	n := 0
	for _, at := range a.failures {
		if !at.IsZero() && !at.After(now) && now.Sub(at) < loginWindow {
			n++
		}
	}
	return n
}

func (a *systemGuardActivity) login(now time.Time, success, locked bool) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if success {
		attempts := a.consecutive
		a.consecutive = 0
		if attempts < 3 || a.recent(now) < 3 {
			return false
		}
		a.recovery = now
		return true
	}
	a.consecutive++
	a.failures[a.cursor] = now
	a.cursor = (a.cursor + 1) % len(a.failures)
	if locked {
		a.lock = now
	}
	return locked || a.recent(now) == 3
}

func (s *Server) recordAdminFailure(attempts, minutes int, ip, account string) {
	RecordFailedLoginForKeys(attempts, minutes, ip, account)
	if s.systemGuard.activity.login(time.Now(), false, IsLockedOutAny(ip, account)) {
		s.systemGuard.signal()
	}
}

func (s *Server) recordAdminSuccess() {
	if s.systemGuard.activity.login(time.Now(), true, false) {
		s.systemGuard.signal()
	}
}

func (s *Server) checkSystemGuardHealth(r *systemguard.Report, cfg *config.Config, now time.Time) {
	var metrics *security.GuardianMetrics
	if guard := s.currentLLMGuardian(); guard != nil {
		metrics = guard.Metrics
	}
	a := &s.systemGuard.activity
	a.mu.Lock()
	defer a.mu.Unlock()
	start := len(r.Findings)
	if count := a.recent(now); count >= 3 {
		r.Findings = append(r.Findings, systemguard.Finding{Check: "logins", Code: "login_burst", Severity: SevWarning, Detail: fmt.Sprintf("× %d", count)})
	}
	if now.Sub(a.lock) < loginWindow {
		r.AddFinding("logins", "login_lock", SevWarning)
	}
	if now.Sub(a.recovery) < loginWindow {
		r.AddFinding("logins", "login_recovery", SevCritical)
	}
	r.Result("logins", start)
	start = len(r.Findings)
	if cfg.LLMGuardian.Enabled {
		if metrics == nil {
			r.AddFinding("guardian_health", "guard_unready", SevWarning)
		} else if recentGuardianEvent(metrics.LastErrorNanos.Load(), now) {
			r.AddFinding("guardian_health", "guard_errors", SevWarning)
		}
		if strings.EqualFold(strings.TrimSpace(cfg.LLMGuardian.FailSafe), "allow") {
			severity := SevWarning
			if len(r.Findings) > start {
				severity = SevCritical
			}
			r.AddFinding("guardian_health", "guard_allow", severity)
		}
	}
	if cfg.Guardian.InjectionGuard.Enabled {
		ready := false
		if s.InjectionGuard != nil {
			status := s.InjectionGuard.Status()
			ready = status.Enabled && status.Ready && status.State != "error"
		}
		if !ready {
			r.AddFinding("guardian_health", "injection_unready", SevWarning)
		}
	}
	if recentGuardianEvent(s.systemGuard.lastDropNanos.Load(), now) {
		r.AddFinding("guardian_health", "guard_lost", SevWarning)
	}
	r.Result("guardian_health", start)
}

func recentGuardianEvent(nanos int64, now time.Time) bool {
	age := now.Sub(time.Unix(0, nanos))
	return nanos != 0 && age >= 0 && age < loginWindow
}
