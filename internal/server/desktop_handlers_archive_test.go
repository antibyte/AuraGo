package server

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"aurago/internal/desktop"
)

func writeDesktopTestZip(t *testing.T, svc *desktop.Service, dest string, files map[string][]byte) {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, data := range files {
		writer, err := zw.Create(name)
		if err != nil {
			t.Fatalf("create zip entry %s: %v", name, err)
		}
		if _, err := writer.Write(data); err != nil {
			t.Fatalf("write zip entry %s: %v", name, err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("close zip: %v", err)
	}
	if err := svc.WriteFileBytes(context.Background(), dest, buf.Bytes(), desktop.SourceUser); err != nil {
		t.Fatalf("WriteFileBytes %s: %v", dest, err)
	}
}

func TestDesktopArchiveWritesRequireObservedReplacements(t *testing.T) {
	s := newDesktopFilesystemTestServer(t)
	svc, _, err := s.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	post := func(route, body, match string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/api/desktop/"+route, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		if match == "*" {
			req.Header.Set("If-None-Match", "*")
		} else if match != "" {
			req.Header.Set("If-Match", match)
		}
		resp := httptest.NewRecorder()
		if route == "archive" {
			handleDesktopArchive(s).ServeHTTP(resp, req)
		} else {
			handleDesktopExtract(s).ServeHTTP(resp, req)
		}
		return resp
	}
	const input, dest = "Documents/a.txt", "Documents/copy.zip"
	const pack = `{"paths":["Documents/a.txt"],"dest":"Documents/copy.zip"}`
	for _, path := range []string{input, dest} {
		if err := svc.WriteFileBytes(t.Context(), path, []byte(path), desktop.SourceUser); err != nil {
			t.Fatal(err)
		}
	}
	if err := svc.CreateDirectory(t.Context(), "Documents/folder.zip", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	directory := post("archive", `{"paths":["Documents/a.txt"],"dest":"Documents/folder.zip"}`, "*")
	if directory.Code != http.StatusConflict || !bytes.Contains(directory.Body.Bytes(), []byte("directory_conflict")) || bytes.Contains(directory.Body.Bytes(), []byte(`"version"`)) {
		t.Fatalf("folder conflict must not offer replacement: %d %s", directory.Code, directory.Body)
	}
	version := desktop.NoteVersion([]byte(dest))
	for _, match := range []string{"", "*", desktop.NoteVersion([]byte("stale"))} {
		resp := post("archive", pack, match)
		if resp.Code != http.StatusPreconditionFailed || !bytes.Contains(resp.Body.Bytes(), []byte("file_conflict")) {
			t.Errorf("unsafe write returned %d: %s", resp.Code, resp.Body)
		}
		if data, _, err := svc.ReadFileBytes(t.Context(), dest); err != nil || string(data) != dest {
			t.Fatalf("destination changed before approval: %v", err)
		}
	}
	if resp := post("archive", pack, version); resp.Code != http.StatusOK || !bytes.Contains(resp.Body.Bytes(), []byte(dest)) {
		t.Fatalf("confirmed archive replacement: %d %s", resp.Code, resp.Body)
	}
	data, _, err := svc.ReadFileBytes(t.Context(), dest)
	if err != nil || !bytes.HasPrefix(data, []byte("PK")) {
		t.Fatalf("expected a ZIP after confirmation: %v", err)
	}
	self := post("archive", `{"paths":["Documents/copy.zip"],"dest":"Documents/copy.zip"}`, desktop.NoteVersion(data))
	if self.Code != http.StatusPreconditionFailed || bytes.Contains(self.Body.Bytes(), []byte(`"version"`)) {
		t.Fatalf("archive must not replace its own input: %d %s", self.Code, self.Body)
	}
	if err := svc.WriteFileBytes(t.Context(), input, []byte("new text"), desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	extract := post("extract", `{"path":"Documents/copy.zip","dest":"Documents"}`, "")
	if extract.Code != http.StatusConflict || !bytes.Contains(extract.Body.Bytes(), []byte("archive_destination_exists")) {
		t.Fatalf("missing extraction conflict: %d %s", extract.Code, extract.Body)
	}
	if content, _, err := svc.ReadFileBytes(t.Context(), input); err != nil || string(content) != "new text" {
		t.Fatalf("extraction replaced a newer file: %v", err)
	}
}

func TestDesktopArchiveEntryStreamsPreviewableFile(t *testing.T) {
	s := newDesktopFilesystemTestServer(t)
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatalf("getDesktopService: %v", err)
	}
	writeDesktopTestZip(t, svc, "Documents/preview.zip", map[string][]byte{
		"notes/hello.txt": []byte("inside zip"),
	})

	req := httptest.NewRequest(http.MethodGet, "/api/desktop/archive/entry?path="+url.QueryEscape("Documents/preview.zip")+"&entry="+url.QueryEscape("notes/hello.txt"), nil)
	resp := httptest.NewRecorder()
	handleDesktopArchiveEntry(s).ServeHTTP(resp, req)
	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", resp.Code, resp.Body.String())
	}
	if got := resp.Body.String(); got != "inside zip" {
		t.Fatalf("body = %q", got)
	}
	if ct := resp.Header().Get("Content-Type"); ct == "" {
		t.Fatal("missing Content-Type")
	}
	if got := resp.Header().Get("Last-Modified"); got != "" {
		t.Errorf("undated entry acquired a date: %q", got)
	}
	list := httptest.NewRecorder()
	handleDesktopArchiveList(s).ServeHTTP(list, httptest.NewRequest(http.MethodGet, "/api/desktop/archive/list?path=Documents/preview.zip", nil))
	if list.Code != http.StatusOK || !bytes.Contains(list.Body.Bytes(), []byte(`"mod_time":""`)) {
		t.Errorf("undated entry in listing: %d %s", list.Code, list.Body)
	}
}

func TestDesktopArchiveEntryRejectsTraversalAndExecutables(t *testing.T) {
	s := newDesktopFilesystemTestServer(t)
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatalf("getDesktopService: %v", err)
	}
	writeDesktopTestZip(t, svc, "Documents/preview.zip", map[string][]byte{
		"notes/hello.txt": []byte("inside zip"),
		"notes/run.exe":   []byte("MZ"),
	})

	slip := httptest.NewRequest(http.MethodGet, "/api/desktop/archive/entry?path="+url.QueryEscape("Documents/preview.zip")+"&entry="+url.QueryEscape("../hello.txt"), nil)
	slipResp := httptest.NewRecorder()
	handleDesktopArchiveEntry(s).ServeHTTP(slipResp, slip)
	if slipResp.Code != http.StatusBadRequest {
		t.Fatalf("traversal status = %d body = %s", slipResp.Code, slipResp.Body.String())
	}

	exe := httptest.NewRequest(http.MethodGet, "/api/desktop/archive/entry?path="+url.QueryEscape("Documents/preview.zip")+"&entry="+url.QueryEscape("notes/run.exe"), nil)
	exeResp := httptest.NewRecorder()
	handleDesktopArchiveEntry(s).ServeHTTP(exeResp, exe)
	if exeResp.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("exe status = %d body = %s", exeResp.Code, exeResp.Body.String())
	}
}

func TestDesktopArchiveListCapsEntriesBeforeBuildingResponse(t *testing.T) {
	s := newDesktopFilesystemTestServer(t)
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatalf("getDesktopService: %v", err)
	}
	var data bytes.Buffer
	zw := zip.NewWriter(&data)
	for i := 0; i <= desktop.ArchiveEntryLimit; i++ {
		entry, err := zw.Create(fmt.Sprintf("entry-%05d.txt", i))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write([]byte("x")); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := svc.WriteFileBytes(context.Background(), "many.zip", data.Bytes(), desktop.SourceUser); err != nil {
		t.Fatal(err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/desktop/archive/list?path=many.zip", nil)
	resp := httptest.NewRecorder()
	handleDesktopArchiveList(s).ServeHTTP(resp, req)
	if resp.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d body = %s", resp.Code, resp.Body.String())
	}
}

func TestDesktopViewerContentReadsArchiveMarkdown(t *testing.T) {
	s := newDesktopFilesystemTestServer(t)
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatalf("getDesktopService: %v", err)
	}
	writeDesktopTestZip(t, svc, "Documents/docs.zip", map[string][]byte{
		"guide.md": []byte("# Hello"),
	})

	req := httptest.NewRequest(http.MethodGet, "/api/desktop/viewer/content?path="+url.QueryEscape("Documents/docs.zip")+"&entry="+url.QueryEscape("guide.md"), nil)
	resp := httptest.NewRecorder()
	handleDesktopViewerContent(s).ServeHTTP(resp, req)
	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", resp.Code, resp.Body.String())
	}
	body := resp.Body.String()
	if !bytes.Contains(resp.Body.Bytes(), []byte(`"type":"markdown"`)) && !bytes.Contains(resp.Body.Bytes(), []byte(`"type": "markdown"`)) {
		t.Fatalf("expected markdown viewer payload, got %s", body)
	}
	if !bytes.Contains(resp.Body.Bytes(), []byte("# Hello")) {
		t.Fatalf("missing markdown content: %s", body)
	}
}
