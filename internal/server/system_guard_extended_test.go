package server

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/dockerhost"
	"aurago/internal/radar"
	"aurago/internal/systemguard"
)

type interruptedExport struct{ *httptest.ResponseRecorder }

func (interruptedExport) Write([]byte) (int, error) { return 0, io.ErrClosedPipe }

func TestSystemGuardExportEvidence(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.WriteFile("unrelated.txt", []byte("out of scope"), 0600); err != nil {
		t.Fatal(err)
	}
	s := newBackupCreateTestServer(t)
	dir := s.Cfg.Directories.DataDir
	report := func(now time.Time) systemguard.Report {
		var r systemguard.Report
		s.systemGuard.checkBackup(&r, dir, now)
		return r
	}
	if got := report(time.Now()); got.Status("backup") != systemguard.StatusUnknown {
		t.Fatal("claimed a backup before first export")
	}
	export := handleBackupCreate(s)
	rec := httptest.NewRecorder()
	export(rec, httptest.NewRequest("POST", "/api/backup/create", strings.NewReader(`{"include_workdir":true,"include_vectordb":true}`)))
	z, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range z.File {
		if filepath.Base(entry.Name) == "unrelated.txt" {
			t.Fatal("empty directory setting included the process working directory")
		}
	}
	b, err := readBackupReceipt(dir)
	if err != nil || b.LastSuccess.IsZero() || b.Failed || b.Encrypted {
		t.Fatal(b, err)
	}
	codes := guardCodes(report(b.LastSuccess.Add(7 * 24 * time.Hour)))
	if codes["backup_plain"] == "" || codes["backup_old"] == "" {
		t.Fatal(codes)
	}
	export(interruptedExport{httptest.NewRecorder()}, httptest.NewRequest("POST", "/api/backup/create", nil))
	bad, err := readBackupReceipt(dir)
	if err != nil || !bad.Failed || !b.LastSuccess.Equal(bad.LastSuccess) || guardCodes(report(time.Now()))["backup_failed"] == "" {
		t.Fatal(bad, err)
	}
	export(httptest.NewRecorder(), httptest.NewRequest("POST", "/api/backup/create", strings.NewReader(`{"password":"local-fixture"}`)))
	good, err := readBackupReceipt(dir)
	if got := report(time.Now()); err != nil || good.Failed || !good.Encrypted || got.Status("backup") != systemguard.StatusOK {
		t.Fatal(good, err)
	}
	path := filepath.Join(dir, guardBackupName)
	data, err := os.ReadFile(path)
	if err != nil || strings.Contains(string(data), "fixture") || strings.Contains(string(data), ".ago") {
		t.Fatal("unsafe receipt")
	}
	s.recordBackupExport(dir, true, true, 2)
	if guardCodes(report(time.Now()))["backup_partial"] == "" {
		t.Fatal("missing skipped snapshots")
	}
	if err := os.WriteFile(path, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	if got := report(time.Now()); got.Status("backup") != systemguard.StatusUnknown {
		t.Fatal("corrupt receipt considered safe")
	}
}

func TestSystemGuardDockerAccessCoverage(t *testing.T) {
	id := strings.Repeat("a", 64)
	rows := []dockerhost.ContainerSummary{
		{FullID: id, State: "running", Names: []string{"private-name"}},
		{FullID: "unavailable", State: "paused", Ports: []dockerhost.Port{{IP: "0.0.0.0", PublicPort: 1234, PrivatePort: 1234, Type: "tcp"}}},
		{FullID: "ignored", State: "exited"},
	}
	var r systemguard.Report
	calls := 0
	checkContainerAccess(t.Context(), &r, rows, func(ctx context.Context, key string) (dockerhost.HostAccess, error) {
		calls++
		if key != id {
			return dockerhost.HostAccess{}, io.EOF
		}
		return dockerhost.HostAccess{Privileged: true, Socket: true, Writable: true}, nil
	})
	codes := guardCodes(r)
	data, _ := json.Marshal(r)
	if calls != 2 || r.Status("docker_access") != systemguard.StatusPartial || len(r.Published) != 1 || codes["docker_privileged"] != SevCritical || codes["docker_socket"] != SevCritical || codes["docker_host_write"] != SevCritical || strings.Contains(string(data), "private-name") || strings.Contains(string(data), id) {
		t.Fatal(r)
	}
}

func TestSystemGuardIncompleteMappingsCannotClearAlerts(t *testing.T) {
	var r systemguard.Report
	containers := []dockerhost.ContainerSummary{{State: "running", Ports: []dockerhost.Port{
		{PrivatePort: 80, Type: "tcp"},
		{PublicPort: 443, PrivatePort: 80, Type: "tcp"},
		{PublicPort: 8443, PrivatePort: 80, IP: "127.0.0.1", Type: "tcp"},
	}}}
	inspect := func(context.Context, string) (dockerhost.HostAccess, error) { return dockerhost.HostAccess{}, nil }
	checkContainerAccess(t.Context(), &r, containers, inspect)
	if r.Status("docker_ports") != systemguard.StatusPartial || len(r.Published) != 1 || r.Status("docker_access") != systemguard.StatusOK {
		t.Fatal(r)
	}
	containers[0].Ports = containers[0].Ports[:1]
	r = systemguard.Report{}
	checkContainerAccess(t.Context(), &r, containers, inspect)
	if r.Status("docker_ports") != systemguard.StatusOK || len(r.Published) != 0 {
		t.Fatal("unpublished port counted as a missing mapping")
	}
}

func TestSystemGuardRadarOptInAndStoredSummary(t *testing.T) {
	s, mux := systemGuardTestServer()
	dir := t.TempDir()
	s.Cfg.Directories.DataDir = dir
	s.systemGuard.load(dir)
	post := func(op string, want int) {
		t.Helper()
		rec := systemGuardTestRequest(mux, "POST", "/monitor/"+op, "127.0.0.1:1234", "http://localhost", nil)
		if rec.Code != want {
			t.Fatalf("%s: %d want %d", op, rec.Code, want)
		}
	}
	post("radar-on", 403)
	s.Cfg.VirtualDesktop.Radar.Enabled = true
	s.Cfg.VirtualDesktop.ReadOnly = true
	post("radar-on", 403)
	s.Cfg.VirtualDesktop.ReadOnly = false
	post("radar-on", 204)
	var restarted systemGuardRuntime
	restarted.load(dir)
	if !restarted.watch.Radar || restarted.watch.Enabled {
		t.Fatal("Radar opt-in coupled to automatic scans")
	}
	db, err := radar.Open(filepath.Join(dir, "radar.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s.radar = &radarRuntime{store: db}
	now := time.Now().UTC().Truncate(time.Second)
	check := func(at time.Time) systemguard.Report {
		var r systemguard.Report
		s.checkSystemGuardRadar(t.Context(), &r, s.Cfg, at)
		return r
	}
	if got := check(now); got.Status("radar") != systemguard.StatusUnknown {
		t.Fatal("missing scan passed")
	}
	run := &radar.ScanRun{ID: "private-id", Subnet: "private-subnet", Status: "completed", StartedAt: now.Add(-time.Minute), FinishedAt: &now, Summary: radar.ScanSummary{SecurityWarnings: 2}}
	if err := db.SaveScan(run); err != nil {
		t.Fatal(err)
	}
	run.Status = "cancelled"
	run.ID = "aborted"
	run.StartedAt = now
	run.Summary.SecurityWarnings = 0
	if err := db.SaveScan(run); err != nil {
		t.Fatal(err)
	}
	r := check(now)
	j, _ := json.Marshal(r)
	if guardCodes(r)["radar_warnings"] != SevWarning || strings.Contains(string(j), "private-") {
		t.Fatal(r)
	}
	if got := check(now.Add(8 * 24 * time.Hour)); got.Status("radar") != systemguard.StatusPartial {
		t.Fatal("stale scan passed")
	}
	later := now.Add(500 * time.Millisecond)
	run.ID, run.Status, run.FinishedAt = "empty", "completed", &later
	if err := db.SaveScan(run); err != nil {
		t.Fatal(err)
	}
	if got := check(later); got.Status("radar") != systemguard.StatusPartial || len(got.Findings) != 0 {
		t.Fatal("empty or outdated Radar scan reported as conclusive", got)
	}
	run.Summary.OnlineHosts = 1
	if err := db.SaveScan(run); err != nil {
		t.Fatal(err)
	}
	if got := check(later); got.Status("radar") != systemguard.StatusOK {
		t.Fatal(got)
	}
	s.Cfg.VirtualDesktop.Radar.Enabled = false
	if got := check(now); got.Status("radar") != systemguard.StatusUnknown {
		t.Fatal("read disabled Radar")
	}
	post("radar-off", 204)
	if s.systemGuard.watch.Radar {
		t.Fatal("opt-out lost")
	}
}

func TestSystemGuardFileBaseline(t *testing.T) {
	w := &systemguard.State{Monitor: systemguard.Monitor{Enabled: true, Checks: map[string]string{}}, Reference: map[string][]systemguard.Reference{}}
	observe := func(value string, err error) systemguard.Report {
		var r systemguard.Report
		refs := map[string][]systemguard.Reference{}
		compareGuardDigest(&r, w, refs, "binary_integrity", value, err)
		w.Apply(r, refs, time.Now())
		return r
	}
	if got := observe("first", nil); got.Status("binary_integrity") != systemguard.StatusOK {
		t.Fatal("missing baseline")
	}
	if guardCodes(observe("second", nil))["binary_integrity_changed"] != SevCritical {
		t.Fatal("missed binary replacement")
	}
	observe("", io.ErrUnexpectedEOF)
	if len(w.Alerts) != 1 || w.Alerts[0].Resolved != nil || w.Reference["binary_integrity"][0].Key != "first" {
		t.Fatal(w)
	}
	observe("first", nil)
	if w.Alerts[0].Resolved == nil {
		t.Fatal("reversion not recognized")
	}
}
