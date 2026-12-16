package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"aurago/internal/wasbas/examples"
	"aurago/internal/wasbas/service"
)

// Compare initial launch and unchanged restart through the same HTTP handler,
// including project validation, hashing and writing the complete JSON response.
func BenchmarkWasBasBuildHTTP(b *testing.B) {
	d, ok := examples.Get("pulse", "en")
	if !ok {
		b.Fatal("missing PULSE")
	}
	req := wasbasBuildRequest{Profile: "ide"}
	for _, f := range d.Files {
		req.Files = append(req.Files, service.File{Path: f.Path, Text: f.Text})
	}
	body, err := json.Marshal(req)
	if err != nil {
		b.Fatal(err)
	}
	for _, mode := range []string{"FirstBuild", "Restart"} {
		b.Run(mode, func(b *testing.B) {
			handler := handleWasBasBuild(newWasBasTestServer(false))
			send := func(id int) []byte {
				r := httptest.NewRequest(http.MethodPost, wasbasBuildPath, bytes.NewReader(body))
				r.Header.Set("X-WasBas-Client", fmt.Sprintf("%032x", id))
				w := httptest.NewRecorder()
				handler(w, r)
				if w.Code != http.StatusOK {
					b.Fatal(w.Code)
				}
				return w.Body.Bytes()
			}
			ref := send(0)
			var result service.BuildResponse
			if json.Unmarshal(ref, &result) != nil || !result.OK {
				b.Fatal("PULSE build failed")
			}
			id := 0
			for b.Loop() {
				if mode == "FirstBuild" {
					id++
				}
				if !bytes.Equal(ref, send(id)) {
					b.Fatal("build result changed")
				}
			}
		})
	}
}
