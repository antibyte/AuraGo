package radar

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/dbutil"
)

func testRadarMonitor(t *testing.T) Monitor {
	t.Helper()
	actions := MonitorActions{Agent: true, Instruction: "Assess availability", Channels: []string{"ntfy", "telegram"}, Flow: &MonitorFlow{Kind: "radar", FlowID: "flow", NodeID: "start"}}
	m, err := NewMonitor(HostRecord{IP: "192.168.10.11", MAC: "00:11:22:33:44:55", CustomLabel: "NAS"}, MonitorSettings{DelaySeconds: 60, ReminderMinutes: 5, Down: actions, Recovery: MonitorActions{Agent: true}}, time.Unix(1000, 0))
	if err != nil || m.MAC == "" || !m.Valid() {
		t.Fatalf("monitor %+v %v", m, err)
	}
	return m
}

func TestRadarMonitorTransitions(t *testing.T) {
	m := testRadarMonitor(t)
	at := func(s int64) time.Time { return time.Unix(1000+s, 0).UTC() }
	quiet := func(s int64, sig MonitorSignal, want string) {
		t.Helper()
		if e := m.Observe(at(s), sig); e != nil || m.Status != want {
			t.Fatalf("at %d: %+v %s, want silent %s", s, e, m.Status, want)
		}
	}
	quiet(0, ProbeOffline, "waiting")
	quiet(90, ProbeOffline, "waiting")
	quiet(91, ProbeOnline, "online")
	quiet(100, ProbeOffline, "pending")
	quiet(159, ProbeOnline, "online")
	quiet(200, ProbeOffline, "pending")
	quiet(260, ProbeUnknown, "unknown")
	quiet(280, ProbeOffline, "pending")
	quiet(335, ProbeOffline, "pending")
	if !m.NextCheck().Equal(at(340)) {
		t.Fatal(m.NextCheck())
	}
	down := m.Observe(at(340), ProbeOffline)
	if down == nil || down.Duration != 60 || down.Kind != "down" || len(down.Actions) != 4 || m.OutageID == "" {
		t.Fatal(down)
	}
	quiet(341, ProbeOffline, "offline")
	quiet(639, ProbeOffline, "offline")
	quiet(640, ProbeUnknown, "unknown")
	reminder := m.Observe(at(2000), ProbeOffline)
	if reminder == nil || reminder.Kind != "reminder" || len(reminder.Actions) != 2 || reminder.OutageID != down.OutageID {
		t.Fatal(reminder)
	}
	quiet(2001, ProbeOffline, "offline")
	up := m.Observe(at(2002), ProbeOnline)
	if up == nil || up.Kind != "recovered" || up.OutageID != down.OutageID || up.Duration != 1722 || len(up.Actions) != 1 || !m.NextReminder.IsZero() {
		t.Fatal(up)
	}
	quiet(2500, ProbeOnline, "online")
	m.DelaySeconds = 4
	quiet(2501, ProbeOffline, "pending")
	if !m.NextCheck().Equal(at(2505)) {
		t.Fatal(m.NextCheck())
	}
	m.Configure(MonitorSettings{DelaySeconds: 4, Paused: true, Recovery: m.Recovery}, at(2502))
	quiet(2600, ProbeOffline, "paused")
	m.Configure(MonitorSettings{DelaySeconds: 4, Recovery: m.Recovery}, at(2601))
	quiet(2602, ProbeOffline, "pending")
	if next := m.Observe(at(2606), ProbeOffline); next == nil || len(next.Actions) != 0 || next.OutageID == down.OutageID {
		t.Fatal(next)
	}
	if up := m.Observe(at(2607), ProbeOnline); up == nil || len(up.Actions) != 1 {
		t.Fatal(up)
	}
}

func TestRadarMonitorIdentity(t *testing.T) {
	m := testRadarMonitor(t)
	other := "00:11:22:33:44:56"
	next := "192.168.10.91"
	entries := []NeighborEntry{{IP: m.IP, MAC: other}, {IP: next, MAC: m.MAC}, {IP: "8.8.8.8", MAC: m.MAC}}
	ctx := context.Background()
	ips := MonitorCandidates(m, entries, next)
	if len(ips) != 2 || ips[1] != next {
		t.Fatal(ips)
	}
	answer := func(context.Context, string) MonitorSignal { return ProbeOnline }
	read := func(context.Context) []NeighborEntry { return entries }
	if ip, sig := checkCandidates(ctx, m, ips, answer, read); sig != ProbeOnline || ip != next {
		t.Fatal(ip, sig)
	}
	if _, sig := checkCandidates(ctx, m, ips[:1], answer, read); sig == ProbeOnline {
		t.Fatal("the old address now belongs to another device")
	}
	entries[0].MAC = m.MAC
	if _, sig := checkCandidates(ctx, m, ips, answer, read); sig != ProbeUnknown {
		t.Fatal("ambiguous response")
	}
	entries = nil
	if _, sig := checkCandidates(ctx, m, ips, answer, read); sig != ProbeUnknown {
		t.Fatal("absent neighbor table")
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	if _, sig := checkCandidates(canceled, m, ips, answer, read); sig != ProbeUnknown {
		t.Fatal("cancel")
	}
	fixed, err := NewMonitor(HostRecord{IP: m.IP, MAC: "02:11:22:33:44:55"}, m.MonitorSettings, time.Now())
	if err != nil || fixed.MAC != "" || len(MonitorCandidates(fixed, nil, next)) != 1 {
		t.Fatal(fixed, err)
	}
	if _, err := NewMonitor(HostRecord{IP: "8.8.8.8"}, m.MonitorSettings, time.Now()); err == nil {
		t.Fatal("public target")
	}
}

func TestRadarMonitorStoreUpgradeRestartAndPruning(t *testing.T) {
	file := filepath.Join(t.TempDir(), "radar.db")
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	s, err := Open(file)
	must(err)
	defer func() { _ = s.Close() }()
	m := testRadarMonitor(t)
	now := time.Now().UTC()
	must(s.SaveScan(&ScanRun{ID: "first", StartedAt: now}))
	_, err = s.UpsertHostMeta(m.HostKey, m.MAC, m.IP, "NAS", "", true)
	must(err)
	_, err = s.db.Exec("DROP TABLE radar_actions; DROP TABLE radar_monitors; DROP TABLE radar_flow_intervals; DROP TABLE radar_events; PRAGMA user_version=1")
	must(err)
	// A regular file in place of the parent prevents a private backup, even as root.
	bad := filepath.Join(t.TempDir(), "not-a-dir")
	must(os.WriteFile(bad, []byte("file"), 0600))
	if err := migrateStore(s.db, filepath.Join(bad, "db")); err == nil {
		t.Fatal("migration without a backup")
	}
	if v, err := dbutil.GetUserVersion(s.db); err != nil || v != 1 {
		t.Fatal(v, err)
	}
	must(s.Close())
	s, err = Open(file)
	must(err)
	if _, err := os.Stat(file + ".pre-migrate.bak"); err != nil {
		t.Fatal(err)
	}
	if scan, err := s.GetScan("first"); err != nil || scan == nil {
		t.Fatal(scan, err)
	}
	if meta, err := s.GetAllHostMeta(); err != nil || meta[m.HostKey].CustomLabel != "NAS" {
		t.Fatal(meta, err)
	}
	must(s.SaveMonitor(m, 0, nil))
	if !errors.Is(s.SaveMonitor(m, 0, nil), ErrMonitorConflict) {
		t.Fatal("duplicate device")
	}
	m.Observe(now, ProbeOnline)
	m.Observe(now.Add(time.Second), ProbeOffline)
	down := m.Observe(now.Add(61*time.Second), ProbeOffline)
	must(s.SaveMonitor(m, 1, down))
	_, claimed, err := s.ClaimMonitorAction(true)
	must(err)
	if claimed != "agent" {
		t.Fatal(claimed)
	}
	e, c, err := s.ClaimMonitorAction(false)
	must(err)
	if c != "ntfy" {
		t.Fatal(c)
	}
	must(s.CompleteMonitorAction(e.ID, MonitorResult{Target: c, State: "success"}))
	if ok, err := s.ReserveMonitorFlow("f", "n", now, time.Minute); !ok || err != nil {
		t.Fatal(ok, err)
	}
	must(s.Close())
	s, err = Open(file)
	must(err)
	if ok, err := s.ReserveMonitorFlow("f", "n", now.Add(59*time.Second), time.Minute); ok || err != nil {
		t.Fatal(ok, err)
	}
	must(s.RecoverMonitorActions())
	list, err := s.Monitors()
	must(err)
	if len(list) != 1 || list[0].OutageID != down.OutageID || !list[0].NextReminder.Equal(m.NextReminder) {
		t.Fatal(list)
	}
	if _, target, err := s.ClaimMonitorAction(true); err != nil || target != "" {
		t.Fatal("uncertain agent replayed")
	}
	if _, target, err := s.ClaimMonitorAction(false); err != nil || target != "telegram" {
		t.Fatal("pending channel not preserved", target)
	}
	for i := 1; i <= 51; i++ {
		must(s.SaveScan(&ScanRun{ID: fmt.Sprint(i), StartedAt: now.Add(time.Duration(i) * time.Minute)}))
	}
	_, err = s.DeleteScan("50")
	must(err)
	if scan, err := s.GetScan("first"); err != nil || scan != nil {
		t.Fatal(scan, err)
	}
	for i := 1; i <= 25; i++ {
		e := m.Observe(now.Add(time.Duration(2+5*i)*time.Minute), ProbeOffline)
		must(s.SaveMonitor(m, 1, e))
	}
	history, err := s.MonitorHistory(m.ID, 0)
	must(err)
	if len(history) != 25 || history[0].Kind != "reminder" {
		t.Fatal(len(history))
	}
	history, err = s.MonitorHistory(m.ID, history[24].Seq)
	must(err)
	if len(history) != 1 || history[0].Actions[2].State != "unknown" || history[0].Actions[0].State != "success" {
		t.Fatal(history)
	}
	must(s.DeleteMonitor(m.ID, 1))
	history, err = s.MonitorHistory(m.ID, 0)
	must(err)
	if len(history) != 0 {
		t.Fatal("events not deleted")
	}
}
