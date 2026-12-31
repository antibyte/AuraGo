package tools

import (
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHomepageStatusDistinguishesSuccessfulQueryFromRunningServer(t *testing.T) {
	docker := httptest.NewServer(http.NotFoundHandler())
	defer docker.Close()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	cfg := HomepageConfig{DockerHost: strings.Replace(docker.URL, "http://", "tcp://", 1), WebServerPort: listener.Addr().(*net.TCPAddr).Port}
	for _, running := range []bool{true, false} {
		if !running {
			_ = listener.Close()
		}
		var result struct {
			Status string `json:"status"`
			Docker bool   `json:"docker_available"`
			Python struct {
				Running bool `json:"running"`
			} `json:"python_server"`
		}
		raw := HomepageStatus(cfg, slogDiscard())
		if err := json.Unmarshal([]byte(raw), &result); err != nil {
			t.Fatal(err)
		}
		if result.Status != "ok" || result.Docker || result.Python.Running != running {
			t.Fatalf("query status and runtime conflated: %s", raw)
		}
		var web struct{ Success, Running bool }
		raw = HomepageWebServerStatus(cfg, slogDiscard())
		if err := json.Unmarshal([]byte(raw), &web); err != nil || !web.Success || web.Running != running {
			t.Fatalf("web server status: %s, %v", raw, err)
		}
	}
}

func TestHomepageContainerStatusDistinguishesAbsenceFromFailure(t *testing.T) {
	configureDockerSecurityTestPermissions(t, true)
	for _, tt := range []struct {
		code            int
		body            string
		success, exists bool
	}{
		{200, `{"State":{"Running":false,"Status":"exited"}}`, true, true},
		{404, `{}`, true, false},
		{403, `{}`, false, false},
		{200, `{}`, false, false},
	} {
		host := fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(tt.code)
			w.Write([]byte(tt.body))
		})
		raw := containerStatus(DockerConfig{Host: host}, homepageWebContainer)
		var got struct {
			Success, Exists bool
			Status          string
		}
		if err := json.Unmarshal([]byte(raw), &got); err != nil || got.Success != tt.success || got.Exists != tt.exists ||
			!tt.success && got.Status != "error" || tt.exists && got.Status != "exited" {
			t.Errorf("inspection HTTP %d returned %s, %v", tt.code, raw, err)
		}
	}
}
