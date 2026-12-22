package server

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/credentials"
	"aurago/internal/inventory"
	"aurago/internal/remote"
	"aurago/internal/security"
)

func TestHandleCreateDeviceAcceptsSupportedProtocols(t *testing.T) {
	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatalf("InitDB: %v", err)
	}
	defer db.Close()

	s := &Server{InventoryDB: db, Logger: slog.Default()}
	for _, protocol := range []string{"none", "ssh", "vnc"} {
		body := map[string]interface{}{
			"name":     "device-" + protocol,
			"type":     "generic",
			"protocol": protocol,
			"tags":     []string{},
		}
		reqBody, _ := json.Marshal(body)
		req := httptest.NewRequest(http.MethodPost, "/api/devices", bytes.NewReader(reqBody))
		rec := httptest.NewRecorder()

		handleCreateDevice(s).ServeHTTP(rec, req)
		if rec.Code != http.StatusCreated {
			t.Fatalf("protocol %q status = %d, body = %s", protocol, rec.Code, rec.Body.String())
		}
		var resp map[string]string
		if err := json.NewDecoder(rec.Body).Decode(&resp); err != nil {
			t.Fatalf("decode create response: %v", err)
		}
		got, err := inventory.GetDeviceByID(db, resp["id"])
		if err != nil {
			t.Fatalf("GetDeviceByID: %v", err)
		}
		if got.Protocol != protocol {
			t.Fatalf("stored protocol = %q, want %q", got.Protocol, protocol)
		}
	}
}

func TestHandleCreateDeviceRejectsInvalidProtocolWithFlatJSONError(t *testing.T) {
	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatalf("InitDB: %v", err)
	}
	defer db.Close()

	s := &Server{InventoryDB: db, Logger: slog.Default()}
	req := httptest.NewRequest(http.MethodPost, "/api/devices", bytes.NewReader([]byte(`{"name":"bad","protocol":"telnet"}`)))
	rec := httptest.NewRecorder()

	handleCreateDevice(s).ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body = %s", rec.Code, rec.Body.String())
	}
	var resp map[string]string
	if err := json.NewDecoder(rec.Body).Decode(&resp); err != nil {
		t.Fatalf("decode error response: %v", err)
	}
	if resp["error"] != "protocol must be ssh, vnc, rdp, or none" {
		t.Fatalf("error = %q, want flat protocol error", resp["error"])
	}
}

func TestHandleUpdateDevicePreservesCredentialReferenceWhenLegacyFieldsOmitted(t *testing.T) {
	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatalf("InitDB: %v", err)
	}
	defer db.Close()
	if err := credentials.EnsureSchema(db); err != nil {
		t.Fatalf("EnsureSchema: %v", err)
	}
	credID, err := credentials.Create(db, credentials.Record{
		Name:     "SSH Root",
		Type:     "ssh",
		Host:     "10.0.0.5",
		Username: "root",
	})
	if err != nil {
		t.Fatalf("create credential: %v", err)
	}
	deviceID, err := inventory.CreateDevice(db, "server-1", "server", "ssh", "192.168.1.10", 22, "", "", credID, "desc", []string{"prod"}, "")
	if err != nil {
		t.Fatalf("CreateDevice: %v", err)
	}

	s := &Server{InventoryDB: db, Logger: slog.Default()}
	reqBody := []byte(`{"name":"server-1","type":"server","protocol":"ssh","ip_address":"192.168.1.11","port":22,"tags":["prod"]}`)
	req := httptest.NewRequest(http.MethodPut, "/api/devices/"+deviceID, bytes.NewReader(reqBody))
	rec := httptest.NewRecorder()

	handleUpdateDevice(s).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	got, err := inventory.GetDeviceByID(db, deviceID)
	if err != nil {
		t.Fatalf("GetDeviceByID: %v", err)
	}
	if got.CredentialID != credID {
		t.Fatalf("credential_id = %q, want %q", got.CredentialID, credID)
	}
	if got.Username != "" || got.VaultSecretID != "" {
		t.Fatalf("legacy auth fields should remain cleared for credential-linked device: %#v", got)
	}
}

func TestHandleRemoteDeviceDeleteMissingReturnsNotFound(t *testing.T) {
	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("remote InitDB: %v", err)
	}
	defer db.Close()
	vault, err := security.NewVault("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatalf("NewVault: %v", err)
	}
	s := &Server{
		Cfg:       &config.Config{},
		Logger:    slog.Default(),
		RemoteHub: remote.NewRemoteHub(db, nil, slog.Default()),
		Vault:     vault,
	}

	req := httptest.NewRequest(http.MethodDelete, "/api/remote/devices/missing", nil)
	rec := httptest.NewRecorder()
	handleRemoteDevice(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404; body = %s", rec.Code, rec.Body.String())
	}
}

func TestHandleRemoteDeviceRevokeMissingReturnsNotFound(t *testing.T) {
	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("remote InitDB: %v", err)
	}
	defer db.Close()
	s := &Server{
		Cfg:       &config.Config{},
		Logger:    slog.Default(),
		RemoteHub: remote.NewRemoteHub(db, nil, slog.Default()),
	}

	req := httptest.NewRequest(http.MethodPost, "/api/remote/devices/missing/revoke", nil)
	rec := httptest.NewRecorder()
	handleRemoteDeviceRevoke(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404; body = %s", rec.Code, rec.Body.String())
	}
}

func TestHandleDeleteDeviceRemovesOnlyAnUnusedCredential(t *testing.T) {
	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := credentials.EnsureSchema(db); err != nil {
		t.Fatal(err)
	}
	vault, err := security.NewVault(strings.Repeat("1", 64), filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	s := &Server{InventoryDB: db, Vault: vault, Cfg: cfg, Logger: slog.Default()}

	newDevice := func(name, credentialID string) string {
		t.Helper()
		id, err := inventory.CreateDevice(db, name, "server", "ssh", "192.168.1.20", 22, "", "", credentialID, "", nil, "")
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	for _, tc := range []struct {
		name    string
		rec     credentials.Record
		use     func(credentialID string)
		query   string
		desktop bool
		deleted bool
	}{
		{name: "unused", query: "?delete_credential=1", deleted: true},
		{name: "unused through the desktop route", query: "?delete_credential=1", desktop: true, deleted: true},
		{name: "without the parameter"},
		{name: "another device", query: "?delete_credential=1", use: func(id string) { newDevice("other", id) }},
		{name: "file access override", query: "?delete_credential=1", use: func(id string) {
			if err := inventory.SetDeviceFileAccess(db, newDevice("rdp-box", ""), inventory.FileAccess{Mode: "sftp", CredentialID: id}); err != nil {
				t.Fatal(err)
			}
		}},
		{name: "python grant", query: "?delete_credential=1", rec: credentials.Record{AllowPython: true}},
		{name: "virtual computer grant", query: "?delete_credential=1", rec: credentials.Record{AllowVirtualComputers: true}},
		{name: "configuration", query: "?delete_credential=1", use: func(id string) { cfg.VirtualComputers.ControlPlane.CredentialID = id }},
	} {
		rec := tc.rec
		rec.Name, rec.Type, rec.Username = tc.name, "login", "u"
		rec.PasswordVaultID = "secret/" + tc.name
		if err := vault.WriteSecret(rec.PasswordVaultID, "pw"); err != nil {
			t.Fatal(err)
		}
		credentialID, err := credentials.Create(db, rec)
		if err != nil {
			t.Fatal(err)
		}
		deviceID := newDevice(tc.name, credentialID)
		if tc.use != nil {
			tc.use(credentialID)
		}

		w := httptest.NewRecorder()
		if tc.desktop {
			desktopIntegrationHandler(s, handleDeleteDevice(s))(w, httptest.NewRequest(http.MethodDelete, "/api/desktop/integrations/devices/"+deviceID+tc.query, nil))
		} else {
			handleDeleteDevice(s)(w, httptest.NewRequest(http.MethodDelete, "/api/devices/"+deviceID+tc.query, nil))
		}
		var response map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &response); w.Code != http.StatusOK || err != nil || response["status"] != "ok" {
			t.Fatalf("%s: %d %s", tc.name, w.Code, w.Body.String())
		}
		if got, present := response["credential_deleted"]; present != (tc.query != "") || (present && got != tc.deleted) {
			t.Fatalf("%s: response %v", tc.name, response)
		}
		_, credErr := credentials.GetByID(db, credentialID)
		_, secretErr := vault.ReadSecret(rec.PasswordVaultID)
		if (credErr != nil) != tc.deleted || (secretErr != nil) != tc.deleted {
			t.Fatalf("%s: credential err %v, secret err %v, want deleted=%v", tc.name, credErr, secretErr, tc.deleted)
		}
		if _, err := inventory.GetDeviceByID(db, deviceID); err == nil {
			t.Fatalf("%s: device still exists", tc.name)
		}
	}
}
