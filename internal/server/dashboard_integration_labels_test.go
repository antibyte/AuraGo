package server

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	"aurago/internal/config"
)

func TestDashboardIntegrationLabels(t *testing.T) {
	src, err := os.ReadFile("../../ui/js/dashboard/sections/system.js")
	if err != nil {
		t.Fatal(err)
	}
	_, names, ok := strings.Cut(string(src), "const names = {")
	if !ok {
		t.Fatal("missing integration labels")
	}
	names, _, _ = strings.Cut(names, "};")
	for key := range dashboardIntegrationFlags(&config.Config{}) {
		if !strings.Contains(names, " "+key+":") {
			t.Errorf("unlabelled dashboard flag %s", key)
		}
	}
	for _, locale := range strings.Fields("cs da de el en es fr hi it ja nl no pl pt sv zh") {
		data, err := os.ReadFile("../../ui/lang/dashboard/" + locale + ".json")
		if err != nil {
			t.Fatal(err)
		}
		var labels map[string]string
		if err := json.Unmarshal(data, &labels); err != nil {
			t.Fatal(err)
		}
		for _, flag := range strings.Fields("cyd grafana ollama_managed uptime_kuma video_generation") {
			key := "dashboard.integration_" + flag
			if !strings.Contains(names, flag+": t('"+key+"')") || strings.TrimSpace(labels[key]) == "" {
				t.Errorf("%s missing %s", locale, key)
			}
		}
	}
}
