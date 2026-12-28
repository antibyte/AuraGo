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

	"aurago/internal/credentials"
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

func TestUpdateDevicePartialPUTPreservesOmittedFieldsAndHonorsExplicitClears(t *testing.T) {
	s := fileAccessTestServer(t)
	id := createdID(t, postDevice(t, s, map[string]any{
		"name": "appliance", "type": "hypervisor-lab", "protocol": "rdp",
		"ip_address": "192.0.2.31", "port": 3391, "username": "legacy-user", "vault_secret_id": "vault-ref-test",
		"description": "retain this", "tags": []string{"keep", "network"}, "mac_address": "02:00:00:00:00:31",
		"file_access": map[string]any{"mode": "auto"},
	}))
	if rec := putDevice(t, s, id, map[string]any{"name": "appliance renamed"}); rec.Code != http.StatusOK {
		t.Fatalf("partial update: %d %s", rec.Code, rec.Body.String())
	}
	got, err := inventory.GetDeviceByID(s.InventoryDB, id)
	if err != nil {
		t.Fatal(err)
	}
	if got.Name != "appliance renamed" || got.Type != "hypervisor-lab" || got.Protocol != inventory.ProtocolRDP ||
		got.IPAddress != "192.0.2.31" || got.Port != 3391 || got.Username != "legacy-user" || got.VaultSecretID != "vault-ref-test" ||
		got.CredentialID != "" || got.Description != "retain this" || got.MACAddress != "02:00:00:00:00:31" ||
		len(got.Tags) != 2 || got.Tags[0] != "keep" || got.Tags[1] != "network" {
		t.Fatalf("partial update changed omitted device fields: %+v", got)
	}
	if fa, err := inventory.GetDeviceFileAccess(s.InventoryDB, id); err != nil || fa.Mode != inventory.FileAccessAuto {
		t.Fatalf("partial update changed omitted file access: %+v, %v", fa, err)
	}

	rec := putDevice(t, s, id, map[string]any{
		"name": "appliance cleared", "ip_address": "", "port": 0, "username": "", "vault_secret_id": "",
		"credential_id": "", "description": "", "tags": []string{}, "mac_address": "",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("explicit clear: %d %s", rec.Code, rec.Body.String())
	}
	got, err = inventory.GetDeviceByID(s.InventoryDB, id)
	if err != nil {
		t.Fatal(err)
	}
	if got.Type != "hypervisor-lab" || got.Protocol != inventory.ProtocolRDP || got.IPAddress != "" || got.Port != 0 ||
		got.Username != "" || got.VaultSecretID != "" || got.CredentialID != "" || got.Description != "" || got.MACAddress != "" || len(got.Tags) != 0 {
		t.Fatalf("explicitly cleared fields were not cleared or stored choices changed: %+v", got)
	}
	if fa, err := inventory.GetDeviceFileAccess(s.InventoryDB, id); err != nil || fa.Mode != inventory.FileAccessAuto {
		t.Fatalf("explicit device field clears changed file access: %+v, %v", fa, err)
	}

	emptyProtocolID := createdID(t, postDevice(t, s, map[string]any{"name": "empty protocol", "type": "legacy-kind", "protocol": "ssh"}))
	if _, err := s.InventoryDB.Exec(`UPDATE devices SET protocol='' WHERE id=?`, emptyProtocolID); err != nil {
		t.Fatal(err)
	}
	if rec := putDevice(t, s, emptyProtocolID, map[string]any{"name": "empty protocol renamed"}); rec.Code != http.StatusOK {
		t.Fatalf("preserve empty protocol: %d %s", rec.Code, rec.Body.String())
	}
	var storedProtocol string
	if err := s.InventoryDB.QueryRow(`SELECT protocol FROM devices WHERE id=?`, emptyProtocolID).Scan(&storedProtocol); err != nil || storedProtocol != "" {
		t.Fatalf("omitted protocol changed the stored empty protocol to %q: %v", storedProtocol, err)
	}
}

func TestUpdateDevicePartialPUTPreservesAndCanClearCredentialReference(t *testing.T) {
	s := fileAccessTestServer(t)
	if err := credentials.EnsureSchema(s.InventoryDB); err != nil {
		t.Fatal(err)
	}
	credID, err := credentials.Create(s.InventoryDB, credentials.Record{Name: "test SSH", Type: "ssh", Host: "192.0.2.41", Username: "root"})
	if err != nil {
		t.Fatal(err)
	}
	id := createdID(t, postDevice(t, s, map[string]any{
		"name": "linked", "type": "server", "protocol": "ssh", "ip_address": "192.0.2.40", "port": 22,
		"credential_id": credID, "description": "keep", "tags": []string{"linked"}, "mac_address": "02:00:00:00:00:40",
	}))
	if rec := putDevice(t, s, id, map[string]any{"name": "linked renamed"}); rec.Code != http.StatusOK {
		t.Fatalf("partial linked-device update: %d %s", rec.Code, rec.Body.String())
	}
	got, err := inventory.GetDeviceByID(s.InventoryDB, id)
	if err != nil || got.CredentialID != credID || got.Username != "" || got.VaultSecretID != "" ||
		got.IPAddress != "192.0.2.40" || got.Port != 22 || got.Description != "keep" || got.MACAddress != "02:00:00:00:00:40" || len(got.Tags) != 1 || got.Tags[0] != "linked" {
		t.Fatalf("partial update changed omitted credential/device fields: %+v, %v", got, err)
	}
	if rec := putDevice(t, s, id, map[string]any{"name": "unlinked", "credential_id": ""}); rec.Code != http.StatusOK {
		t.Fatalf("explicit credential unlink: %d %s", rec.Code, rec.Body.String())
	}
	got, err = inventory.GetDeviceByID(s.InventoryDB, id)
	if err != nil || got.CredentialID != "" || got.Name != "unlinked" {
		t.Fatalf("explicit credential unlink was not applied: %+v, %v", got, err)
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

func TestUpdateDeviceFileAccessWriteFailureRollsBackProfile(t *testing.T) {
	s := fileAccessTestServer(t)
	id := createdID(t, postDevice(t, s, map[string]any{
		"name": "rdp host", "type": "lab-hypervisor", "protocol": "rdp", "ip_address": "192.0.2.50", "port": 3389,
		"description": "before", "file_access": map[string]any{"mode": "auto"},
	}))
	if _, err := s.InventoryDB.Exec(`CREATE TRIGGER reject_device_file_access_update BEFORE UPDATE ON device_file_access BEGIN SELECT RAISE(FAIL, 'blocked'); END`); err != nil {
		t.Fatal(err)
	}
	rec := putDevice(t, s, id, map[string]any{
		"name": "should roll back", "ip_address": "192.0.2.51", "file_access": map[string]any{"mode": "sftp", "sftp_port": 2222},
	})
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("failed file access write: %d %s", rec.Code, rec.Body.String())
	}
	got, err := inventory.GetDeviceByID(s.InventoryDB, id)
	if err != nil || got.Name != "rdp host" || got.IPAddress != "192.0.2.50" || got.Type != "lab-hypervisor" || got.Protocol != inventory.ProtocolRDP || got.Port != 3389 || got.Description != "before" {
		t.Fatalf("failed file access write partially updated device: %+v, %v", got, err)
	}
	if fa, err := inventory.GetDeviceFileAccess(s.InventoryDB, id); err != nil || fa.Mode != inventory.FileAccessAuto {
		t.Fatalf("failed file access write changed stored rule: %+v, %v", fa, err)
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
