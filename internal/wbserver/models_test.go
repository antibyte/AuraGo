package wbserver

import (
	"bytes"
	"io"
	"net/http"
	"strconv"
	"testing"

	"aurago/internal/wasbas/models"
	"aurago/internal/wbapp"
)

// Swaps wbapp.ModelLookup, so this test must not run in parallel.
func TestModelsRoute(t *testing.T) {
	needle := make([]byte, 64)
	for i := range needle {
		needle[i] = byte(i*7 + 1)
	}
	sum := wbapp.Digest(needle)
	old := wbapp.ModelLookup
	wbapp.ModelLookup = func(name string) (models.Model, bool) {
		switch name {
		case "needle3", "whistle":
			return models.Model{Name: name, Size: int64(len(needle)), SHA256: sum}, true
		}
		return models.Model{}, false
	}
	t.Cleanup(func() { wbapp.ModelLookup = old })

	c, p := testPackage(t)
	p.Models = map[string][]byte{"needle3": needle}
	h, base := testHandler(t, c, p)
	client, _ := loginClient(t, h, base, "alice")

	do := func(c *http.Client, method, path, rng string) (*http.Response, []byte) {
		t.Helper()
		req, _ := http.NewRequest(method, base+path, nil)
		if rng != "" {
			req.Header.Set("Range", rng)
		}
		resp, e := c.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)
		return resp, body
	}

	resp, body := do(client, "GET", "/wb/models/needle3", "")
	if resp.StatusCode != 200 || !bytes.Equal(body, needle) {
		t.Fatalf("GET: %d, %d bytes", resp.StatusCode, len(body))
	}
	if resp.Header.Get("ETag") != `"`+sum+`"` || resp.Header.Get("Cache-Control") != "no-store" ||
		resp.Header.Get("Content-Type") != "application/octet-stream" || resp.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("headers: %v", resp.Header)
	}
	resp, body = do(client, "HEAD", "/wb/models/needle3", "")
	if resp.StatusCode != 200 || len(body) != 0 || resp.Header.Get("Content-Length") != strconv.Itoa(len(needle)) {
		t.Errorf("HEAD: %d, %d bytes, length %q", resp.StatusCode, len(body), resp.Header.Get("Content-Length"))
	}
	resp, body = do(client, "GET", "/wb/models/needle3", "bytes=0-9")
	if resp.StatusCode != 206 || !bytes.Equal(body, needle[:10]) {
		t.Errorf("range: %d, %d bytes", resp.StatusCode, len(body))
	}
	for _, path := range []string{"/wb/models/whistle", "/wb/models/../x", "/wb/models/", "/wb/models/needle3/", "/wb/models/mirage"} {
		if resp, _ = do(client, "GET", path, ""); resp.StatusCode != 404 {
			t.Errorf("%s: %d", path, resp.StatusCode)
		}
	}
	req, _ := http.NewRequest("POST", base+"/wb/models/needle3", nil)
	req.Header.Set("Origin", base)
	if resp, e := client.Do(req); e != nil || resp.StatusCode == 200 {
		t.Errorf("POST served the model")
	}
	if resp, _ = do(&http.Client{}, "GET", "/wb/models/needle3", ""); resp.StatusCode != 401 {
		t.Errorf("no session: %d", resp.StatusCode)
	}
}
