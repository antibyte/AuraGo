package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/rtlsdr"
	"gopkg.in/yaml.v3"
)

func TestRTLSDRRuntimeErrors(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{errors.New("sdr_linux_required"), 503, "sdr_linux_required"},
		{errors.New("sdr_docker_disabled"), 503, "sdr_docker_disabled"},
		{errors.New("sdr_local_docker_required"), 503, "sdr_local_docker_required"},
		{rtlsdr.ErrInvalid, 400, "sdr_invalid_request"},
		{rtlsdr.ErrReadOnly, 403, "sdr_read_only"},
		{errors.New("cannot save receiver state"), 500, "sdr_request_failed"},
	} {
		w := httptest.NewRecorder()
		rtlSDRError(w, tc.err)
		var body map[string]string
		if json.Unmarshal(w.Body.Bytes(), &body) != nil || w.Code != tc.status || body["error"] != tc.code {
			t.Errorf("%v: %d %s", tc.err, w.Code, w.Body.String())
		}
	}
}

func TestRTLSDRConfigTransaction(t *testing.T) {
	s, _, writer := testDesktopPermissionServer(t)
	s.RTLSDR = rtlSDRServer(t).RTLSDR
	admin, _, err := s.TokenManager.Create("receiver admin", []string{"admin", desktopScopeAdmin, desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "config.yaml")
	old := "unrelated:\n  keep: true\nrtl_sdr:\n  device: 1-2\n  quota_gb: 34\n"
	if err = os.WriteFile(path, []byte(old), 0600); err != nil {
		t.Fatal(err)
	}
	s.Cfg.ConfigPath = path
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.RTLSDR = config.RTLSDRConfig{Device: "1-2", QuotaGB: 34}
	put := func(token, body string, want int) {
		t.Helper()
		w := httptest.NewRecorder()
		r := httptest.NewRequest(http.MethodPut, "/api/desktop/rtl-sdr/config", strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+token)
		s.handleRTLSDR(w, r)
		if w.Code != want {
			t.Fatalf("config %s: got %d want %d: %s", body, w.Code, want, w.Body.String())
		}
	}
	put(writer, `{"quota_gb":0}`, 403)
	put(admin, `{"device":"unknown"}`, 400)
	put(admin, `{"quota_gb":-1}`, 400)
	put(admin, `{"quota_gb":1001}`, 400)
	put(admin, `{"enabled":true}`, 503)
	if err = s.RTLSDR.Tune(context.Background(), "busy", rtlsdr.DefaultTuning()); err != nil {
		t.Fatal(err)
	}
	put(admin, `{"device":""}`, 409)
	if err = s.RTLSDR.Stop(context.Background(), "busy"); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil || string(data) != old || s.ConfigSnapshot().RTLSDR.QuotaGB != 34 {
		t.Fatal("failed requests changed disk or snapshot")
	}
	put(admin, `{"quota_gb":0}`, 200)
	var saved struct {
		Unrelated map[string]bool     `yaml:"unrelated"`
		Receiver  config.RTLSDRConfig `yaml:"rtl_sdr"`
	}
	data, err = os.ReadFile(path)
	if err != nil || yaml.Unmarshal(data, &saved) != nil || !saved.Unrelated["keep"] || saved.Receiver.Device != "1-2" || saved.Receiver.QuotaGB != 0 || saved.Receiver != s.ConfigSnapshot().RTLSDR {
		t.Fatalf("incorrect configuration: %+v", saved)
	}
	if err = os.WriteFile(path, []byte("broken: ["), 0600); err != nil {
		t.Fatal(err)
	}
	put(admin, `{"quota_gb":18}`, 500)
	if s.ConfigSnapshot().RTLSDR.QuotaGB != 0 {
		t.Fatal("published despite broken YAML")
	}
}
