package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"aurago/internal/credentials"
	"aurago/internal/security"
)

func TestDeviceDialogErrorCodes(t *testing.T) {
	s := fileAccessTestServer(t)
	vault, err := security.NewVault(strings.Repeat("a", 64), t.TempDir()+"/vault.bin")
	if err != nil {
		t.Fatal(err)
	}
	s.Vault = vault
	if err := credentials.EnsureSchema(s.InventoryDB); err != nil {
		t.Fatal(err)
	}
	call := func(handler http.HandlerFunc, method, path, body string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		handler(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
		return rec
	}
	create, createCredential := handleCreateDevice(s), handleCreateCredential(s)
	for _, tc := range []struct {
		handler            http.HandlerFunc
		method, path, body string
		status             int
		code               string
	}{
		{create, http.MethodPost, "/api/devices", `{}`, 400, "name_required"},
		{create, http.MethodPost, "/api/devices", `{"name":"a","protocol":"ftp"}`, 400, "protocol_invalid"},
		{create, http.MethodPost, "/api/devices", `{"name":"a","credential_id":"none"}`, 400, "credential_not_found"},
		{create, http.MethodPost, "/api/devices", `{"name":"a","protocol":"rdp","file_access":{"mode":"weird"}}`, 400, "file_access_invalid"},
		{create, http.MethodPost, "/api/devices", `{"name":"a","protocol":"rdp","file_access":{"mode":"auto","credential_id":"none"}}`, 400, "file_access_credential_not_found"},
		{handleUpdateDevice(s), http.MethodPut, "/api/devices/none", `{"name":"a"}`, 404, "device_not_found"},
		{createCredential, http.MethodPost, "/api/credentials", `{}`, 400, "name_required"},
		{createCredential, http.MethodPost, "/api/credentials", `{"name":"a","type":"ssh"}`, 400, "host_required"},
		{createCredential, http.MethodPost, "/api/credentials", `{"name":"a","type":"ssh","host":"h"}`, 400, "username_required"},
		{createCredential, http.MethodPost, "/api/credentials", `{"name":"a","type":"nope"}`, 400, "credential_type_invalid"},
		{handleUpdateCredential(s), http.MethodPut, "/api/credentials/none", `{}`, 404, "credential_not_found"},
	} {
		rec := call(tc.handler, tc.method, tc.path, tc.body)
		var got map[string]string
		if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || rec.Code != tc.status || got["code"] != tc.code || got["error"] == "" {
			t.Errorf("%s %s %s = %d %s, want %d %s", tc.method, tc.path, tc.body, rec.Code, rec.Body.String(), tc.status, tc.code)
		}
	}
}
