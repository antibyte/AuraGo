package systemguard

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestSystemGuardMonitorLifecycle(t *testing.T) {
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	state := State{Monitor: Monitor{Checks: map[string]string{}}, Reference: map[string][]Reference{}}
	read := func(status string, want int, sockets ...Socket) {
		t.Helper()
		r := Report{}
		r.AddCheck("listeners", status)
		refs := SocketReferences(sockets)
		state.Compare(&r, "listeners", "new_listener", refs)
		count, _ := state.Apply(r, map[string][]Reference{"listeners": refs}, now)
		if count != want {
			t.Fatalf("notifications %d want %d: %+v", count, want, state.Alerts)
		}
	}
	first, _ := NewSocket("tcp", "127.0.0.1", 5432, 10, "private-service")
	wide, _ := NewSocket("tcp", "0.0.0.0", 5432, 11, "private-service")
	read(StatusOK, 0, first)
	first.PID++
	read(StatusOK, 0, first)
	missing := first
	missing.Service = ""
	read(StatusOK, 0, missing)
	read(StatusOK, 0, first)
	read(StatusPartial, 0, wide)
	if len(state.Alerts) != 0 {
		t.Fatal("PID or incomplete observation caused a change")
	}
	read(StatusOK, 1, wide, wide)
	missing = wide
	missing.Service = ""
	read(StatusOK, 0, missing)
	if len(state.Alerts) != 1 || state.Alerts[0].Before != "loopback" || state.Alerts[0].After != "all" || state.Checks["listeners"] != StatusFinding {
		t.Fatal(state)
	}
	expires := now.Add(time.Hour)
	state.Alerts[0].Until = &expires
	state.Alerts[0].Accepted = true
	b, err := json.Marshal(state)
	if err != nil || strings.Contains(string(b), "private-service") || strings.Contains(string(b), "0.0.0.0") {
		t.Fatal("unexpected persistent evidence", err)
	}
	var restored State
	if err = json.Unmarshal(b, &restored); err != nil {
		t.Fatal(err)
	}
	state = restored
	read(StatusUnknown, 0)
	read(StatusPartial, 0)
	read(StatusOK, 0, wide)
	if !state.Alerts[0].Accepted || state.Alerts[0].Before != "loopback" {
		t.Fatal(state)
	}
	now = expires
	read(StatusOK, 1, wide)
	read(StatusOK, 0, wide)
	if state.Alerts[0].Accepted {
		t.Fatal("expired acceptance retained")
	}
	read(StatusOK, 0)
	if state.Alerts[0].Resolved == nil {
		t.Fatal("missing resolution")
	}
	read(StatusOK, 1, wide)
	if len(state.Alerts) != 2 || state.Alerts[0].Resolved != nil {
		t.Fatal("recurrence suppressed")
	}
}

func TestSystemGuardListenerAttribution(t *testing.T) {
	state := State{Monitor: Monitor{Checks: map[string]string{}}, Reference: map[string][]Reference{}}
	row, _ := NewSocket("tcp", "0.0.0.0", 443, 1, "")
	for _, step := range []struct {
		service  string
		findings int
	}{{"", 0}, {"one", 0}, {"", 0}, {"two", 1}} {
		row.Service = step.service
		refs := SocketReferences([]Socket{row, row})
		r := Report{}
		r.AddCheck("listeners", StatusOK)
		state.Compare(&r, "listeners", "new_listener", refs)
		state.Apply(r, map[string][]Reference{"listeners": refs}, time.Now())
		if len(r.Findings) != step.findings {
			t.Fatalf("owner %q: %+v", step.service, r.Findings)
		}
	}
}

func TestSystemGuardPublishedCheckSeverityAndCoverage(t *testing.T) {
	s, _ := NewSocket("tcp", "::", 9443, 0, "fixture")
	r := Report{}
	r.AddPublished([]Socket{s}, false)
	if r.Status("docker_ports") != StatusFinding || len(r.Findings) != 1 {
		t.Fatal(r)
	}
	r = Report{}
	rows := make([]Socket, MaxSockets+1)
	for i := range rows {
		rows[i] = s
		rows[i].Port = i + 1
	}
	r.AddPublished(rows, false)
	if r.Status("docker_ports") != StatusPartial || len(r.Findings) != 1 {
		t.Fatal("partial Docker coverage hidden")
	}
}

func TestSystemGuardMonitorEscalation(t *testing.T) {
	s := State{Monitor: Monitor{Checks: map[string]string{}}}
	r := Report{}
	r.AddCheck("guardian_health", StatusFinding)
	r.AddFinding("guardian_health", "guard_allow", "warning")
	s.Apply(r, nil, time.Now())
	s.Alerts[0].Accepted = true
	r.Findings[0].Severity = "critical"
	if n, critical := s.Apply(r, nil, time.Now()); n != 1 || !critical || s.Alerts[0].Accepted {
		t.Fatal(s)
	}
	r = Report{}
	r.AddCheck("logins", StatusOK)
	s.Apply(r, nil, time.Now())
	if s.Alerts[0].Resolved != nil {
		t.Fatal("unobserved check marked resolved")
	}
}
