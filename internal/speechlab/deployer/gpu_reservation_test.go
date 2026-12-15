package deployer

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGPUReservationDeviceScopeAndWire(t *testing.T) {
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer fixture" || r.URL.Path != GPUControlPath || r.Method != "POST" {
			t.Error("wrong private request")
		}
		var body map[string]string
		if json.NewDecoder(r.Body).Decode(&body) != nil || body["lease"] != "test" || body["action"] != "hold" {
			t.Error("missing reservation identity")
		}
		w.Write([]byte(`{"state":"held","devices":{"asr":"Arc","tts":"other"}}`))
	}))
	defer api.Close()
	lease := GPUReservation{base: api.URL, key: "fixture", id: "test", backend: "vulkan"}
	match := func(name string) bool { return name == "Arc" }
	got, err := lease.command(context.Background(), "hold", "")
	if got != "held" || err != nil {
		t.Fatal(err)
	}
	if !lease.Matches("asr", "vulkan", false, match) || lease.Matches("tts", "vulkan", true, match) || lease.Matches("llm", "vulkan", false, match) || lease.Matches("llm", "cuda", true, match) {
		t.Fatal("unrelated device eligible")
	}
	if !lease.Matches("llm", "vulkan", true, match) {
		t.Fatal("unambiguous adapter ignored")
	}
}
