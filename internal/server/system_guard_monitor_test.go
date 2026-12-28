package server

import (
	"context"
	"encoding/json"
	"encoding/pem"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/invasion"
	"aurago/internal/security"
	"aurago/internal/systemguard"
)

func guardCodes(r systemguard.Report) map[string]string {
	codes := map[string]string{}
	for _, f := range r.Findings {
		codes[f.Code] = f.Severity
	}
	return codes
}

func TestSystemGuardActiveExposureOnly(t *testing.T) {
	cfg := &config.Config{}
	cfg.Server.Host = "::1"
	cfg.Server.Port = 8080
	cfg.A2A.Server.Port = 9000
	cfg.CloudflareTunnel.AuthMethod = "named"
	cfg.CloudflareTunnel.CustomIngress = []config.CloudflareIngressRule{{Hostname: "app.example", Service: "http://localhost:8080"}}
	if isInternetFacing(cfg) {
		t.Fatal("disabled tunnel marked public")
	}
	cfg.CloudflareTunnel.Enabled = true
	for _, service := range []string{"http://localhost:80800", "http://localhost.example:8080", "http://other.example/localhost:8080", "https://localhost:8080"} {
		cfg.CloudflareTunnel.CustomIngress[0].Service = service
		if isInternetFacing(cfg) {
			t.Errorf("unrelated destination marked public: %s", service)
		}
	}
	cfg.CloudflareTunnel.CustomIngress[0] = config.CloudflareIngressRule{Path: "/api", Service: "http://[::1]:8080"}
	hints := func() map[string]string {
		var report systemguard.Report
		(&Server{}).checkSystemGuardConfig(t.Context(), &report, cfg)
		return guardCodes(report)
	}
	if codes := hints(); codes["cf_tunnel_expose_webui_no_auth"] != SevCritical || codes["a2a_no_auth"] != "" || codes["no_https"] != "" {
		t.Fatal(codes)
	}
	cfg.A2A.Server.Enabled = true
	cfg.Auth.Enabled, cfg.Auth.PasswordHash, cfg.Auth.TOTPEnabled = true, "set", true
	if codes := hints(); codes["a2a_no_auth"] == "" || codes["totp_disabled"] == "" {
		t.Fatal(codes)
	}
	cfg.Auth.TOTPSecret = "fixture"
	if passwordOnlyLogin(cfg) || hints()["totp_disabled"] != "" {
		t.Fatal("configured second factor ignored")
	}
}

func TestSystemGuardEffectiveAccess(t *testing.T) {
	cfg := &config.Config{}
	cfg.CloudflareTunnel.Enabled = true
	cfg.CloudflareTunnel.ExposeWebUI = true
	cfg.Auth.Enabled = true
	cfg.Auth.PasswordHash = "set"
	cfg.Auth.WebAuthn.Enabled = true
	for _, mode := range []string{"passkey", "second_factor"} {
		cfg.Auth.WebAuthn.LoginMode = mode
		warns := false
		for _, h := range CheckSecurity(cfg) {
			if h.ID == "totp_disabled" {
				warns = true
			}
			if h.ID == "auth_no_lockout" {
				t.Fatal("the runtime applies a default threshold")
			}
		}
		if warns != (mode == "passkey") {
			t.Errorf("%s password fallback warning=%v", mode, warns)
		}
	}
	db := setupInvasionTestDB(t)
	if _, err := invasion.CreateNest(db, invasion.NestRecord{Name: "private-fixture", Active: true, DeployMethod: "docker_remote", Host: "192.0.2.1"}); err != nil {
		t.Fatal(err)
	}
	s := &Server{Cfg: cfg, InvasionDB: db}
	report := systemguard.Report{}
	s.checkSystemGuardConfig(t.Context(), &report, cfg)
	b, _ := json.Marshal(report)
	if guardCodes(report)["invasion_docker_remote_plaintext"] != SevWarning || strings.Contains(string(b), "private-fixture") {
		t.Fatal("missing or unredacted nest observation")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := activeNestSecurityHints(ctx, db); err == nil {
		t.Fatal("cancelled nest check reported success")
	}
	db.Close()
	report = systemguard.Report{}
	s.checkSystemGuardConfig(t.Context(), &report, cfg)
	if report.Status("invasion") != systemguard.StatusUnknown {
		t.Fatal(report)
	}
}

func TestSystemGuardTokenAndCertificateEvidence(t *testing.T) {
	dir := t.TempDir()
	vault, err := security.NewVault(strings.Repeat("12", 32), filepath.Join(dir, "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	tm, err := security.NewTokenManager(vault, filepath.Join(dir, "tokens.json"))
	if err != nil {
		t.Fatal(err)
	}
	raw, meta, err := tm.Create("private-label", []string{"admin"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	then := time.Now().Add(-time.Hour)
	if _, _, err = tm.Create("expired", []string{"admin"}, &then); err != nil {
		t.Fatal(err)
	}
	r := systemguard.Report{}
	checkSystemGuardTokens(&r, tm, time.Now().Add(91*24*time.Hour))
	data, _ := json.Marshal(r)
	codes := guardCodes(r)
	if len(codes) != 3 || codes["token_idle"] == "" || codes["token_privileged"] == "" || codes["token_unlimited"] == "" {
		t.Fatal(codes)
	}
	for _, secret := range []string{raw, meta.ID, meta.Prefix, meta.Name, "× 2"} {
		if strings.Contains(string(data), secret) {
			t.Fatal("token evidence not aggregated or not redacted")
		}
	}
	tm.Retire()
	r = systemguard.Report{}
	checkSystemGuardTokens(&r, tm, time.Now())
	if r.Status("api_tokens") != systemguard.StatusUnknown {
		t.Fatal("unreadable store reported clean")
	}
	srv := httptest.NewTLSServer(nil)
	defer srv.Close()
	cert := srv.Certificate()
	tls := &TLSConfig{Mode: TLSModeCustom, CertFile: filepath.Join(dir, "leaf.crt")}
	if err = os.WriteFile(tls.CertFile, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: cert.Raw}), 0600); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		at   time.Time
		code string
	}{
		{cert.NotBefore.Add(-time.Hour), "cert_invalid"},
		{cert.NotAfter.Add(-31 * 24 * time.Hour), ""},
		{cert.NotAfter.Add(-30 * 24 * time.Hour), "cert_due"},
		{cert.NotAfter, "cert_invalid"},
	} {
		r = systemguard.Report{}
		refs := checkSystemGuardTLS(&r, tls, tc.at)
		if len(refs) != 1 || tc.code != "" && guardCodes(r)[tc.code] == "" || tc.code == "" && r.Status("certificate") != systemguard.StatusOK {
			t.Fatal(tc, r)
		}
	}
}

func TestSystemGuardLocalACMECache(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	cfg.Server.HTTPS.Enabled = true
	cfg.Server.HTTPS.CertMode = "auto"
	cfg.Server.HTTPS.Domain = "Example.test"
	dir := filepath.Join(cfg.Directories.DataDir, "certs")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"example.test+rsa", "example.test"} {
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, nil, 0600); err != nil {
			t.Fatal(err)
		}
		tls := systemGuardTLSFiles(cfg)
		if tls.CertFile != path || systemGuardFiles(cfg, tls)["key_permissions"] != path {
			t.Fatal("certificate and access checks diverged")
		}
	}
	cfg.Server.HTTPS.Domain = "../outside"
	if tls := systemGuardTLSFiles(cfg); tls.KeyFile != "" || tls.CertFile != "" {
		t.Fatal("accepted a non-local ACME cache key")
	}
}

func TestSystemGuardLoginAndGuardianHealth(t *testing.T) {
	s, _ := systemGuardTestServer()
	s.Cfg.LLMGuardian.Enabled = true
	s.Cfg.LLMGuardian.FailSafe = "allow"
	s.Cfg.Guardian.InjectionGuard.Enabled = true
	now := time.Now()
	for i := 0; i < 3; i++ {
		s.systemGuard.activity.login(now, false, i == 2)
	}
	s.systemGuard.activity.login(now, true, false)
	s.systemGuard.recordDrop()
	now = time.Now()
	if s.systemGuard.activity.login(now.Add(time.Minute), true, false) {
		t.Fatal("an unrelated success extended the login alert")
	}
	r := systemguard.Report{}
	s.checkSystemGuardHealth(&r, s.Cfg, now)
	codes := guardCodes(r)
	for _, key := range []string{"login_lock", "login_burst", "login_recovery", "guard_lost", "guard_allow", "guard_unready", "injection_unready"} {
		if codes[key] == "" {
			t.Fatal(key, codes)
		}
	}
	if codes["guard_allow"] != SevCritical {
		t.Fatal("error plus fail-open did not escalate")
	}
	guard := &security.LLMGuardian{Metrics: &security.GuardianMetrics{}}
	guard.Metrics.RecordError()
	s.replaceLLMGuardian(guard)
	r = systemguard.Report{}
	guard.Metrics.LastErrorNanos.Store(now.Add(time.Second).UnixNano())
	s.checkSystemGuardHealth(&r, s.Cfg, now.Add(loginWindow))
	if guardCodes(r)["guard_errors"] == "" || r.Status("logins") != systemguard.StatusOK || guardCodes(r)["guard_lost"] != "" {
		t.Fatal(r)
	}
}

func TestSystemGuardOldErrorsDoNotBecomeNewOnFirstScan(t *testing.T) {
	s, _ := systemGuardTestServer()
	s.Cfg.LLMGuardian.Enabled = true
	s.Cfg.LLMGuardian.FailSafe = "allow"
	guard := &security.LLMGuardian{Metrics: &security.GuardianMetrics{}}
	s.replaceLLMGuardian(guard)
	guard.Metrics.RecordError()
	s.systemGuard.recordDrop()
	var r systemguard.Report
	s.checkSystemGuardHealth(&r, s.Cfg, time.Now().Add(loginWindow))
	codes := guardCodes(r)
	if codes["guard_errors"] != "" || codes["guard_lost"] != "" || codes["guard_allow"] != SevWarning {
		t.Fatal(codes)
	}
	guard.Metrics.Reset()
	if guard.Metrics.LastErrorNanos.Load() != 0 {
		t.Fatal("reset retained an old error")
	}
}

func TestSystemGuardSchedule(t *testing.T) {
	now := time.Now().UTC()
	w := systemguard.Monitor{Enabled: true, LastHealth: now, LastFull: now, LastNetwork: now}
	for _, tc := range []struct {
		elapsed          time.Duration
		startup, changed bool
		want             string
	}{
		{0, true, true, "startup"}, {0, false, true, "health"}, {time.Minute, false, false, ""},
		{5 * time.Minute, false, false, "health"}, {30 * time.Minute, false, false, "network"}, {24 * time.Hour, false, false, "full"},
	} {
		if got := systemGuardDue(w, now.Add(tc.elapsed), tc.startup, tc.changed); got != tc.want {
			t.Fatal(tc, got)
		}
	}
}

func TestSystemGuardStopAndRestart(t *testing.T) {
	s, mux := systemGuardTestServer()
	dir := t.TempDir()
	s.Cfg.Directories.DataDir = dir
	r := &s.systemGuard
	r.load(dir)
	// Hold the only connection so the scheduler cannot finish before Stop.
	db := setupInvasionTestDB(t)
	db.SetMaxOpenConns(1)
	conn, err := db.Conn(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	s.InvasionDB = db
	stop := s.monitorSystemGuard(t.Context())
	defer stop()
	post := func(op string) {
		t.Helper()
		if rec := systemGuardTestRequest(mux, "POST", "/monitor/"+op, "127.0.0.1:1234", "http://localhost", nil); rec.Code != 204 {
			t.Fatalf("%s returned %d", op, rec.Code)
		}
	}
	post("enable")
	for deadline := time.Now().Add(5 * time.Second); ; {
		r.mu.Lock()
		running := r.active != nil && r.active.Automatic && r.active.Kind == "full"
		r.mu.Unlock()
		if running {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("no initial scheduled scan")
		}
		time.Sleep(10 * time.Millisecond)
	}
	post("disable")
	stop()
	var restarted systemGuardRuntime
	restarted.load(dir)
	w := restarted.watch
	if w == nil || w.Enabled || w.FullAttempt.IsZero() || !w.LastFull.IsZero() || r.last != nil || r.active != nil || r.outcome == nil || r.outcome.Phase != "cancelled" {
		t.Fatal("stop lost the reservation or published an incomplete scan")
	}
	if systemGuardDue(w.Monitor, w.FullAttempt.Add(23*time.Hour), true, false) != "startup" || systemGuardDue(w.Monitor, w.FullAttempt.Add(24*time.Hour), false, false) != "full" {
		t.Fatal("restart did not respect the daily attempt")
	}
}

func TestSystemGuardStateRejectsOversizeAndExpiredAcceptance(t *testing.T) {
	s, mux := systemGuardTestServer()
	dir := t.TempDir()
	s.Cfg.Directories.DataDir = dir
	path := filepath.Join(dir, "systemguard.json")
	if err := os.WriteFile(path, []byte(`{"version":1,"reference":{}}`), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := readGuardFile(path, 8); err == nil {
		t.Fatal("oversized state accepted")
	}
	r := &s.systemGuard
	r.load(dir)
	if r.watch == nil {
		t.Fatal("valid state unavailable")
	}
	expired := time.Now().Add(-time.Minute)
	r.watch.Alerts = []systemguard.Alert{{Accepted: true, Until: &expired}}
	rec := systemGuardTestRequest(mux, "GET", "/state", "127.0.0.1:1234", "", nil)
	var reply struct{ Monitor systemguard.Monitor }
	if json.Unmarshal(rec.Body.Bytes(), &reply) != nil || len(reply.Monitor.Alerts) != 1 || reply.Monitor.Alerts[0].Accepted || reply.Monitor.Alerts[0].Until != nil {
		t.Fatal("expired acceptance still shown as active")
	}
	if !r.watch.Alerts[0].Accepted || r.watch.Alerts[0].Until == nil {
		t.Fatal("reading state consumed the next notification")
	}
}

func TestSystemGuardMonitorPersistenceAndGrants(t *testing.T) {
	s, mux := systemGuardTestServer()
	dir := t.TempDir()
	s.Cfg.Directories.DataDir = dir
	r := &s.systemGuard
	r.load(dir)
	post := func(path, origin string, want int) {
		t.Helper()
		rec := systemGuardTestRequest(mux, "POST", "/monitor/"+path, "127.0.0.1:1234", origin, nil)
		if rec.Code != want {
			t.Fatalf("%s: %d want %d", path, rec.Code, want)
		}
	}
	const origin = "http://localhost"
	post("enable", "http://elsewhere.test", 403)
	post("enable", origin, 204)
	if !r.watch.Enabled {
		t.Fatal("enable not saved")
	}
	prior := &systemGuardScan{ID: "last-complete"}
	r.last = prior
	if !s.runScheduledSystemGuard(context.Background(), r.watch, "health") || r.last != prior || r.watch.LastHealth.IsZero() {
		t.Fatal("short check replaced a complete report or did not publish")
	}
	s.Cfg.Agent.AllowShell = true
	s.Cfg.Docker.Enabled = true
	s.runScheduledSystemGuard(context.Background(), r.watch, "health")
	var id string
	var docker bool
	for _, alert := range r.watch.Alerts {
		if alert.Code == "config_changed" && alert.Detail == "docker.readonly = false" {
			docker = true
		}
		if alert.Code == "config_changed" && strings.Contains(alert.Detail, "allow_shell") {
			id = alert.ID
		}
	}
	if id == "" || !docker {
		t.Fatal("new permission not detected")
	}
	post("accept/unknown", origin, 404)
	post("week/"+id, origin, 204)
	var restarted systemGuardRuntime
	restarted.load(dir)
	if restarted.watch == nil || !restarted.watch.Enabled {
		t.Fatal("monitor disabled after restart")
	}
	found := false
	for _, a := range restarted.watch.Alerts {
		if a.ID == id && a.Accepted && a.Until != nil {
			found = true
		}
	}
	if !found {
		t.Fatal("acceptance missing")
	}
	post("reopen/"+id, origin, 204)
	post("accept/"+id, origin, 204)
	for _, alert := range r.watch.Alerts {
		if alert.ID == id && (!alert.Accepted || alert.Until != nil) {
			t.Fatal("permanent acceptance lost or still has an expiry")
		}
	}
	s.Cfg.VirtualDesktop.ReadOnly = true
	post("disable", origin, 403)
	if s.runScheduledSystemGuard(context.Background(), r.watch, "health") {
		t.Fatal("scheduled work admitted in read-only")
	}
	s.Cfg.VirtualDesktop.ReadOnly = false
	post("disable", origin, 204)
	if s.runScheduledSystemGuard(context.Background(), r.watch, "health") {
		t.Fatal("disabled monitor ran")
	}
	badDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(badDir, "systemguard.json"), []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	var damaged systemGuardRuntime
	damaged.load(badDir)
	if damaged.watch != nil {
		t.Fatal("unreadable state replaced")
	}
}
