package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"aurago/internal/inventory"
)

func TestDesktopRemoteAgentRoutes(t *testing.T) {
	s, _ := testDesktopRemoteGuardServer(t, inventory.DeviceRecord{
		ID: "ssh-a", Name: "ssh-a", Type: "server", Protocol: "ssh", IPAddress: "127.0.0.1",
		Username: "bob", VaultSecretID: "ssh-a-pw",
	}, nil)
	s.Cfg.Auth.MaxLoginAttempts = 100
	adminToken, _, err := s.TokenManager.Create("admin", []string{"admin", "desktop:admin"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	remoteOnly, _, err := s.TokenManager.Create("remote", []string{"desktop:remote"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	registerDesktopRemoteAgentRoutes(mux, s)

	do := func(method, path, token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path+"?device_id=ssh-a", nil)
		req.RemoteAddr = "203.0.113.50:1000"
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	for _, path := range []string{"/api/desktop/remote-agent/probe", "/api/desktop/remote-agent/install"} {
		if rec := do(http.MethodPost, path, remoteOnly); rec.Code != http.StatusForbidden {
			t.Errorf("%s with a non-admin token = %d, want 403", path, rec.Code)
		}
		if rec := do(http.MethodGet, path, adminToken); rec.Code != http.StatusMethodNotAllowed {
			t.Errorf("%s GET = %d, want 405", path, rec.Code)
		}
	}

	// Remote Control is off (no hub): the probe answers without any SSH.
	rec := do(http.MethodPost, "/api/desktop/remote-agent/probe", adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("probe = %d %s", rec.Code, rec.Body.String())
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body["remote_control_enabled"] != false {
		t.Fatalf("probe body = %s", rec.Body.String())
	}
	rec = do(http.MethodPost, "/api/desktop/remote-agent/install", adminToken)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("install with Remote Control off = %d %s", rec.Code, rec.Body.String())
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	if body["code"] != "remote_control_disabled" {
		t.Errorf("install code = %v", body["code"])
	}
}
