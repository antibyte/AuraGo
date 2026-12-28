package server

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"aurago/internal/inventory"
)

func fileAccessTestServer(t *testing.T) *Server {
	t.Helper()
	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return &Server{InventoryDB: db, Logger: slog.Default()}
}

func postDevice(t *testing.T, s *Server, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	raw, _ := json.Marshal(body)
	rec := httptest.NewRecorder()
	handleCreateDevice(s).ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/devices", bytes.NewReader(raw)))
	return rec
}

func putDevice(t *testing.T, s *Server, id string, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	raw, _ := json.Marshal(body)
	rec := httptest.NewRecorder()
	handleUpdateDevice(s).ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/devices/"+id, bytes.NewReader(raw)))
	return rec
}

func createdID(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	if rec.Code != http.StatusCreated {
		t.Fatalf("create status %d %s", rec.Code, rec.Body.String())
	}
	var resp map[string]string
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	return resp["id"]
}

func TestCreateRDPDeviceStoresFileAccess(t *testing.T) {
	s := fileAccessTestServer(t)
	id := createdID(t, postDevice(t, s, map[string]any{
		"name": "win", "protocol": "rdp", "ip_address": "10.0.0.5",
		"file_access": map[string]any{"mode": "smb", "smb_share": " Data ", "sftp_port": 2222},
	}))
	fa, err := inventory.GetDeviceFileAccess(s.InventoryDB, id)
	if err != nil || fa.Mode != "smb" || fa.SMBShare != "Data" || fa.SFTPPort != 2222 {
		t.Fatalf("stored %+v %v", fa, err)
	}
}

func TestCreateDeviceRejectsInvalidFileAccessWithoutCreatingIt(t *testing.T) {
	s := fileAccessTestServer(t)
	for _, fa := range []map[string]any{
		{"mode": "weird"},
		{"mode": "sftp", "sftp_port": 70000},
		{"mode": "smb", "smb_share": "IPC$"},
		{"mode": "smb", "smb_share": "a/b"},
		{"mode": "auto", "credential_id": "does-not-exist"},
	} {
		rec := postDevice(t, s, map[string]any{"name": "bad", "protocol": "rdp", "ip_address": "10.0.0.6", "file_access": fa})
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%v: status %d %s", fa, rec.Code, rec.Body.String())
		}
	}
	devices, _ := inventory.ListAllDevices(s.InventoryDB)
	if len(devices) != 0 {
		t.Fatalf("bad input created %d device(s)", len(devices))
	}
}

func TestUpdateDeviceFileAccessLifecycle(t *testing.T) {
	s := fileAccessTestServer(t)
	id := createdID(t, postDevice(t, s, map[string]any{
		"name": "win", "type": "hypervisor-lab", "protocol": "rdp", "ip_address": "10.0.0.5",
		"file_access": map[string]any{"mode": "auto"},
	}))
	// An incomplete update keeps the stored type, RDP protocol, and file access.
	if rec := putDevice(t, s, id, map[string]any{"name": "win2", "ip_address": "10.0.0.5"}); rec.Code != http.StatusOK {
		t.Fatalf("update: %d %s", rec.Code, rec.Body.String())
	}
	if d, _ := inventory.GetDeviceByID(s.InventoryDB, id); d.Type != "hypervisor-lab" || d.Protocol != inventory.ProtocolRDP {
		t.Fatalf("incomplete update changed type or protocol: %+v", d)
	}
	if fa, _ := inventory.GetDeviceFileAccess(s.InventoryDB, id); fa.Mode != "auto" {
		t.Fatalf("row lost on update without file_access: %+v", fa)
	}
	// Invalid input is a 400 and changes nothing.
	if rec := putDevice(t, s, id, map[string]any{"name": "renamed", "protocol": "rdp", "ip_address": "10.0.0.5", "file_access": map[string]any{"mode": "x"}}); rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid update: %d", rec.Code)
	}
	if d, _ := inventory.GetDeviceByID(s.InventoryDB, id); d.Name != "win2" {
		t.Fatalf("invalid update changed the device: %+v", d)
	}
	// Explicit update.
	if rec := putDevice(t, s, id, map[string]any{"name": "win2", "protocol": "rdp", "ip_address": "10.0.0.5", "file_access": map[string]any{"mode": "off"}}); rec.Code != http.StatusOK {
		t.Fatalf("update: %d", rec.Code)
	}
	if fa, _ := inventory.GetDeviceFileAccess(s.InventoryDB, id); fa.Mode != "off" {
		t.Fatalf("explicit update: %+v", fa)
	}
	// Switching to ssh drops the row.
	if err := inventory.SetDeviceFileAccess(s.InventoryDB, id, inventory.FileAccess{Mode: "sftp"}); err != nil {
		t.Fatal(err)
	}
	if rec := putDevice(t, s, id, map[string]any{"name": "win2", "protocol": "ssh", "ip_address": "10.0.0.5"}); rec.Code != http.StatusOK {
		t.Fatalf("protocol change: %d %s", rec.Code, rec.Body.String())
	}
	if d, _ := inventory.GetDeviceByID(s.InventoryDB, id); d.Type != "hypervisor-lab" || d.Protocol != inventory.ProtocolSSH {
		t.Fatalf("intentional protocol switch changed type or failed: %+v", d)
	}
	all, _ := inventory.ListDeviceFileAccess(s.InventoryDB)
	if _, ok := all[id]; ok {
		t.Fatal("row survived the switch to ssh")
	}
}

func TestUpdateDeviceRetainsStoredProtocolAndRejectsUnsupportedChange(t *testing.T) {
	s := fileAccessTestServer(t)
	id, err := inventory.CreateDevice(s.InventoryDB, "legacy", "unknown-hardware", "telnet", "192.0.2.20", 23, "", "", "", "", nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if rec := putDevice(t, s, id, map[string]any{"name": "legacy renamed"}); rec.Code != http.StatusOK {
		t.Fatalf("incomplete update: %d %s", rec.Code, rec.Body.String())
	}
	if got, err := inventory.GetDeviceByID(s.InventoryDB, id); err != nil || got.Type != "unknown-hardware" || got.Protocol != "telnet" {
		t.Fatalf("incomplete update changed stored choices: %+v, %v", got, err)
	}

	sshID := createdID(t, postDevice(t, s, map[string]any{"name": "ssh host", "protocol": "ssh"}))
	if rec := putDevice(t, s, sshID, map[string]any{"name": "ssh host changed", "protocol": "telnet"}); rec.Code != http.StatusBadRequest {
		t.Fatalf("unsupported protocol change: %d %s", rec.Code, rec.Body.String())
	}
	if got, err := inventory.GetDeviceByID(s.InventoryDB, sshID); err != nil || got.Name != "ssh host" || got.Protocol != inventory.ProtocolSSH {
		t.Fatalf("rejected protocol change modified device: %+v, %v", got, err)
	}
}

func TestUpdateDeviceRejectsFileAccessForNonRDP(t *testing.T) {
	s := fileAccessTestServer(t)
	id := createdID(t, postDevice(t, s, map[string]any{"name": "ssh host", "protocol": "ssh"}))
	rec := putDevice(t, s, id, map[string]any{
		"name": "ssh host changed", "protocol": "ssh",
		"file_access": map[string]any{"mode": "sftp", "sftp_port": 2222},
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("file access on SSH: %d %s", rec.Code, rec.Body.String())
	}
	if got, err := inventory.GetDeviceByID(s.InventoryDB, id); err != nil || got.Name != "ssh host" || got.Protocol != inventory.ProtocolSSH {
		t.Fatalf("rejected file access update modified device: %+v, %v", got, err)
	}
	if all, _ := inventory.ListDeviceFileAccess(s.InventoryDB); len(all) != 0 {
		t.Fatalf("SSH device acquired file access: %v", all)
	}

	rdpID := createdID(t, postDevice(t, s, map[string]any{
		"name": "rdp host", "protocol": "rdp", "file_access": map[string]any{"mode": "auto"},
	}))
	rec = putDevice(t, s, rdpID, map[string]any{
		"name": "rdp host changed", "protocol": "ssh",
		"file_access": map[string]any{"mode": "sftp", "sftp_port": 2222},
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("file access supplied while switching away from RDP: %d %s", rec.Code, rec.Body.String())
	}
	if got, err := inventory.GetDeviceByID(s.InventoryDB, rdpID); err != nil || got.Name != "rdp host" || got.Protocol != inventory.ProtocolRDP {
		t.Fatalf("rejected file access update modified the RDP device: %+v, %v", got, err)
	}
	if fa, err := inventory.GetDeviceFileAccess(s.InventoryDB, rdpID); err != nil || fa.Mode != "auto" {
		t.Fatalf("rejected file access update changed the stored rule: %+v, %v", fa, err)
	}
}

func TestUpdateDeviceProtocolSwitchDeleteFailureRollsBack(t *testing.T) {
	s := fileAccessTestServer(t)
	id := createdID(t, postDevice(t, s, map[string]any{
		"name": "win", "type": "hypervisor-lab", "protocol": "rdp",
		"file_access": map[string]any{"mode": "auto"},
	}))
	if _, err := s.InventoryDB.Exec(`CREATE TRIGGER reject_device_file_access_delete BEFORE DELETE ON device_file_access BEGIN SELECT RAISE(FAIL, 'blocked'); END`); err != nil {
		t.Fatal(err)
	}
	if rec := putDevice(t, s, id, map[string]any{"name": "win2", "protocol": "ssh"}); rec.Code != http.StatusInternalServerError {
		t.Fatalf("failed file access delete: %d %s", rec.Code, rec.Body.String())
	}
	if got, err := inventory.GetDeviceByID(s.InventoryDB, id); err != nil || got.Name != "win" || got.Type != "hypervisor-lab" || got.Protocol != inventory.ProtocolRDP {
		t.Fatalf("failed switch partially updated device: %+v, %v", got, err)
	}
	if fa, err := inventory.GetDeviceFileAccess(s.InventoryDB, id); err != nil || fa.Mode != "auto" {
		t.Fatalf("failed switch lost file access: %+v, %v", fa, err)
	}
}

func TestQuickConnectListCarriesFileAccessOnlyForRDP(t *testing.T) {
	s := fileAccessTestServer(t)
	rdpID := createdID(t, postDevice(t, s, map[string]any{"name": "w", "protocol": "rdp", "file_access": map[string]any{"mode": "sftp", "sftp_port": 2200}}))
	rdpOffID := createdID(t, postDevice(t, s, map[string]any{"name": "w2", "protocol": "rdp"}))
	sshID := createdID(t, postDevice(t, s, map[string]any{"name": "l", "protocol": "ssh"}))
	devices, _ := inventory.ListAllDevices(s.InventoryDB)
	list := quickConnectDevices(context.Background(), devices)
	fillQuickConnectFileAccess(s, list)
	raw, _ := json.Marshal(list)
	var out []map[string]any
	_ = json.Unmarshal(raw, &out)
	byID := map[string]map[string]any{}
	for _, d := range out {
		byID[d["id"].(string)] = d
	}
	fa, _ := byID[rdpID]["file_access"].(map[string]any)
	if fa["mode"] != "sftp" || fa["sftp_port"] != float64(2200) {
		t.Fatalf("rdp file_access: %v", byID[rdpID])
	}
	off, _ := byID[rdpOffID]["file_access"].(map[string]any)
	if off["mode"] != "off" || off["smb_share"] != "C$" || off["credential_id"] != "" {
		t.Fatalf("default file_access: %v", byID[rdpOffID])
	}
	if _, has := byID[sshID]["file_access"]; has {
		t.Fatalf("ssh device must not carry file_access: %v", byID[sshID])
	}
}
