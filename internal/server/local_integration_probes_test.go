package server

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"aurago/internal/config"
)

func TestObsidianProbeRecognizesOnlyLocalRESTAPI(t *testing.T) {
	for _, tt := range []struct {
		name       string
		status     int
		body, code string
	}{
		{"plugin", 200, `{"status":"OK","service":"Obsidian Local REST API","versions":{"self":"3.7.0","obsidian":"1"},"authenticated":false}`, ""},
		{"wrong service", 200, `{"status":"OK","service":"different server","versions":{"self":"3","obsidian":"1"}}`, "obsidian_response"},
		{"missing versions", 200, `{"status":"OK","service":"Obsidian Local REST API"}`, "obsidian_response"},
		{"non-OK", 200, `{"status":"failed","service":"Obsidian Local REST API","versions":{"self":"3","obsidian":"1"}}`, "obsidian_response"},
		{"login page", 200, "<html>private upstream response</html>", "obsidian_response"},
		{"not found", 404, "private upstream response", "obsidian_response"},
		{"missing key", 200, "", "obsidian_settings"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != "GET" || r.URL.Path != "/" || r.Header.Get("Authorization") != "" || tt.name == "missing key" {
					t.Error("unexpected request to Obsidian")
				}
				w.WriteHeader(tt.status)
				fmt.Fprint(w, tt.body)
			}))
			defer upstream.Close()
			addr := upstream.Listener.Addr().(*net.TCPAddr)
			cfg := &config.Config{}
			cfg.Obsidian.Enabled = true
			cfg.Obsidian.Host = addr.IP.String()
			cfg.Obsidian.Port = addr.Port
			if tt.name != "missing key" {
				cfg.Obsidian.APIKey = "obsidian-fixture-value"
			}
			s := &Server{Cfg: cfg, Logger: slog.Default()}
			for _, method := range []string{"GET", "POST"} {
				handle, path, success := handleObsidianStatus(s), "/api/obsidian/status", "online"
				if method == "POST" {
					handle, path, success = handleObsidianTest(s), "/api/obsidian/test", "ok"
				}
				rec := httptest.NewRecorder()
				handle(rec, httptest.NewRequest(method, path, nil))
				var body struct{ Status, Code string }
				if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
					t.Fatal(err)
				}
				if body.Code != tt.code || (body.Status == success) != (tt.code == "") || (rec.Code == 200) != (tt.code == "") {
					t.Errorf("%s unexpected result: %d %+v", method, rec.Code, body)
				}
				if strings.Contains(rec.Body.String(), "private upstream") || strings.Contains(rec.Body.String(), "obsidian-fixture-value") {
					t.Error("private details returned to browser")
				}
			}
		})
	}
}

func TestPrinterProbeDoesNotEchoPrivateErrors(t *testing.T) {
	for _, tt := range []struct {
		status int
		code   string
	}{{403, "printer_access"}, {503, "printer_response"}} {
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != "GET" || r.URL.Path != "/server/info" {
				t.Error("unexpected printer operation")
			}
			http.Error(w, "private printer response", tt.status)
		}))
		rec := httptest.NewRecorder()
		req := draftRequest(fmt.Sprintf(`{"operation":"test_connection","protocol":"klipper","url":%q}`, upstream.URL))
		handleThreeDPrinterTest(&Server{Cfg: &config.Config{}, Logger: slog.Default()})(rec, req)
		upstream.Close()
		var body struct{ Status, Code string }
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		if rec.Code != 200 || body.Status != "error" || body.Code != tt.code || strings.Contains(rec.Body.String(), "private printer") {
			t.Errorf("wrong or unfiltered failure: %d %+v", rec.Code, body)
		}
	}
}

func TestPrinterProbeNetworkFailure(t *testing.T) {
	for _, msg := range []string{"connect Elegoo Centauri Carbon websocket: dial tcp test.invalid: no route to host", "call Moonraker GET /server/info: connection refused"} {
		result := printerTestFailure(msg)
		if result.code != "printer_unreachable" || strings.Contains(result.message, "test.invalid") {
			t.Fatal("expected anonymized network error")
		}
	}
}

func TestObsidianProbeClassifiesCertificateFailure(t *testing.T) {
	tlsServer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Error("untrusted certificate was accepted") }))
	defer tlsServer.Close()
	addr := tlsServer.Listener.Addr().(*net.TCPAddr)
	cfg := config.ObsidianConfig{Enabled: true, Host: addr.IP.String(), Port: addr.Port, UseHTTPS: true, APIKey: "probe-tls-fixture"}
	_, failure := probeObsidian(t.Context(), cfg, nil)
	if failure == nil || failure.code != "obsidian_tls" {
		t.Errorf("certificate verification not distinguished: %v", failure)
	}
}
