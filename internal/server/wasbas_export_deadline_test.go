package server

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// TestWasBasExportReadDeadline: a body that stops arriving must not hold the single export slot for ever.
func TestWasBasExportReadDeadline(t *testing.T) {
	old := wasbasExportReadTimeout
	wasbasExportReadTimeout = 300 * time.Millisecond
	t.Cleanup(func() { wasbasExportReadTimeout = old })

	s := wasbasInstallServer(t)
	mux := http.NewServeMux()
	registerWasBasRoutes(mux, s)
	srv := httptest.NewServer(mux)
	defer srv.Close()

	pr, pw := io.Pipe()
	defer pw.Close()
	req, err := http.NewRequest("POST", srv.URL+"/api/wasbas/export?target=windows_amd64", pr)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "multipart/form-data; boundary=x")
	req.Header.Set("Origin", srv.URL)
	go pw.Write([]byte("--x\r\nContent-Disposition: form-data; name=\"files\"\r\n\r\n[")) // then silence

	done := make(chan struct{})
	go func() {
		defer close(done)
		if resp, err := http.DefaultClient.Do(req); err == nil {
			resp.Body.Close()
			if resp.StatusCode == 429 {
				t.Error("the export slot was busy before the test request")
			}
		}
	}()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("a stalled export body still holds the request after the read deadline")
	}
	select {
	case wbExportSlot <- struct{}{}:
		<-wbExportSlot
	case <-time.After(2 * time.Second):
		t.Fatal("the export slot was not released")
	}
}
