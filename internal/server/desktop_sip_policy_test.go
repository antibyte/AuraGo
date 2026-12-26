package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/sipphone"

	"github.com/gorilla/websocket"
)

func TestDesktopSIPPhonePolicyFollowsRunningManager(t *testing.T) {
	tokenServer, readToken, writeToken := testDesktopPermissionServer(t)
	s := newDesktopFilesystemTestServer(t)
	s.TokenManager = tokenServer.TokenManager
	if _, _, err := s.getDesktopService(context.Background()); err != nil {
		t.Fatal(err)
	}
	if s.desktopSerialPolicy(nil).SIPPhoneEnabled {
		t.Fatal("without a manager there is no phone account")
	}

	// The manager is never started, so it opens no network connection.
	var sipCfg config.SIPConfig
	config.ApplySIPDefaults(&sipCfg)
	sipCfg.Enabled = true
	sipCfg.Registrar, sipCfg.Domain, sipCfg.Username = "pbx.example", "pbx.example", "desk"
	manager, err := sipphone.NewManager(sipCfg, t.TempDir(), nil, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = manager.Close() })
	s.SIPPhone = manager

	host := httptest.NewServer(handleDesktopWS(s))
	defer host.Close()
	conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(host.URL, "http")+"/api/desktop/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_ = conn.SetReadDeadline(time.Now().Add(4 * time.Second))
	var event struct {
		Type    string          `json:"type"`
		Payload json.RawMessage `json:"payload"`
	}
	if err := conn.ReadJSON(&event); err != nil {
		t.Fatal(err)
	}
	var boot desktop.BootstrapPayload
	if err := json.Unmarshal(event.Payload, &boot); err != nil || event.Type != "welcome" || !boot.SIPPhoneEnabled {
		t.Fatalf("welcome lacks the phone account: %s (%v)", event.Payload, err)
	}
	for name, token := range map[string]string{"read": readToken, "write": writeToken} {
		r := httptest.NewRequest(http.MethodGet, "/api/desktop/bootstrap", nil)
		r.Header.Set("Authorization", "Bearer "+token)
		if s.desktopSerialPolicy(r).SIPPhoneEnabled || filterDesktopBootstrap(s, r, boot).SIPPhoneEnabled {
			t.Fatalf("%s token sees the phone account", name)
		}
	}

	sipCfg.Enabled = false
	if err := manager.Reconfigure(context.Background(), sipCfg); err != nil {
		t.Fatalf("Reconfigure: %v", err)
	}
	for event.Type != "desktop_policy" {
		if err := conn.ReadJSON(&event); err != nil {
			t.Fatal(err)
		}
	}
	var policy desktopLivePolicy
	if err := json.Unmarshal(event.Payload, &policy); err != nil || policy.SIPPhoneEnabled || !policy.Enabled {
		t.Fatalf("switching the phone off was not projected: %s (%v)", event.Payload, err)
	}
}
