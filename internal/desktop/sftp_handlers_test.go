package desktop

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestNormalizeSFTPRemotePathTreatsClientRootAsRemoteHome(t *testing.T) {
	t.Parallel()

	cases := map[string]string{
		"/":                    ".",
		`\\`:                   ".",
		"/Documents":           "Documents",
		"/Documents/file.md":   "Documents/file.md",
		"Documents/file.md":    "Documents/file.md",
		"Documents/x":          "Documents/x",
		"/home/user/Documents": "home/user/Documents",
		`Documents\notes\a.md`: "Documents/notes/a.md",
	}
	for raw, want := range cases {
		got, err := normalizeSFTPRemotePath(raw, false)
		if err != nil {
			t.Fatalf("normalizeSFTPRemotePath(%q): %v", raw, err)
		}
		if got != want {
			t.Fatalf("normalizeSFTPRemotePath(%q) = %q, want %q", raw, got, want)
		}
	}
}

func TestNormalizeSFTPRemotePathRejectsTraversal(t *testing.T) {
	t.Parallel()

	for _, raw := range []string{
		"../.ssh/authorized_keys",
		"/../etc/passwd",
		"~/.ssh/config",
		"Documents/\x00secret",
	} {
		for _, filesystem := range []bool{false, true} {
			if got, err := normalizeSFTPRemotePath(raw, filesystem); err == nil {
				t.Fatalf("normalizeSFTPRemotePath(%q, %v) = %q, want error", raw, filesystem, got)
			}
		}
	}
}

func TestNormalizeSFTPRemotePathRejectsWindowsDriveAndUNCPaths(t *testing.T) {
	t.Parallel()

	for _, raw := range []string{
		"C:/Windows/System32",
		`C:\Users\x`,
		"c:",
		"/C:/Windows",
		"./C:/Windows",
		"/./C:/x",
		`.\C:\Users`,
		"./c:",
		"//server/share",
		`\\server\share`,
		`\\server`,
	} {
		got, err := normalizeSFTPRemotePath(raw, false)
		if err == nil {
			t.Fatalf("normalizeSFTPRemotePath(%q) = %q, want error", raw, got)
		}
		if !strings.Contains(err.Error(), "Windows or UNC") {
			t.Fatalf("normalizeSFTPRemotePath(%q) error = %v, want the drive/UNC rejection", raw, err)
		}
	}
}

func TestSFTPJSONMutationsRequireAuthorizedDeviceID(t *testing.T) {
	cases := []struct {
		name    string
		handler http.HandlerFunc
		body    string
	}{
		{"mkdir", HandleSFTPMkdir(nil, nil, nil), `{"device_id":"other","path":"docs"}`},
		{"delete", HandleSFTPDelete(nil, nil, nil), `{"device_id":"other","path":"docs/file.txt"}`},
		{"rename", HandleSFTPRename(nil, nil, nil), `{"device_id":"other","old_path":"a","new_path":"b"}`},
		{"copy", HandleSFTPCopy(nil, nil, nil), `{"device_id":"other","src_path":"a","dst_path":"b"}`},
		{"move", HandleSFTPMove(nil, nil, nil), `{"device_id":"other","src_path":"a","dst_path":"b"}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/desktop/sftp/"+tc.name+"?device_id=authorized", strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			resp := httptest.NewRecorder()
			tc.handler.ServeHTTP(resp, req)
			if resp.Code != http.StatusBadRequest || !strings.Contains(resp.Body.String(), "device_id mismatch") {
				t.Fatalf("status = %d body = %s", resp.Code, resp.Body.String())
			}
		})
	}
}

func TestSFTPDeviceIDAllowsGuardedAndAdminMultipartCases(t *testing.T) {
	matched := httptest.NewRequest(http.MethodPost, "/?device_id=authorized", nil)
	if !validateSFTPDeviceID(httptest.NewRecorder(), matched, "authorized", true) {
		t.Fatal("matching guarded device rejected")
	}
	adminUpload := httptest.NewRequest(http.MethodPost, "/", nil)
	if !validateSFTPDeviceID(httptest.NewRecorder(), adminUpload, "authorized", false) {
		t.Fatal("multipart upload without query device was rejected")
	}
}

func TestSFTPUploadRejectsMultipartDeviceMismatch(t *testing.T) {
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	_ = form.WriteField("device_id", "other")
	_ = form.WriteField("remote_path", "docs/file.txt")
	file, err := form.CreateFormFile("file", "file.txt")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.Write([]byte("data"))
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/desktop/sftp/upload?device_id=authorized", &body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	resp := httptest.NewRecorder()
	HandleSFTPUpload(nil, nil, nil).ServeHTTP(resp, req)
	if resp.Code != http.StatusBadRequest || !strings.Contains(resp.Body.String(), "device_id mismatch") {
		t.Fatalf("status = %d body = %s", resp.Code, resp.Body.String())
	}
}

func TestSFTPUploadOversizedBodyReturns413(t *testing.T) {
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	_ = form.WriteField("device_id", "authorized")
	file, err := form.CreateFormFile("file", "big.bin")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.Write(make([]byte, maxSFTPUploadBytes+1024))
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/desktop/sftp/upload?device_id=authorized", &body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	resp := httptest.NewRecorder()
	HandleSFTPUpload(nil, nil, nil).ServeHTTP(resp, req)
	if resp.Code != http.StatusRequestEntityTooLarge || !strings.Contains(resp.Body.String(), "50 MiB") {
		t.Fatalf("status = %d body = %s", resp.Code, resp.Body.String())
	}
}
