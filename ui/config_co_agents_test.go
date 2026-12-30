package ui

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestConfigCoAgentsWriterPromptTextareaIsRoomier(t *testing.T) {
	t.Parallel()

	coAgentsJS := readDesktopAssetText(t, "cfg/co_agents.js")
	for _, marker := range []string{
		"var promptRows = role.key === 'writer' ? 10 : 3;",
		`rows="' + promptRows + '" data-path="' + basePath + '.additional_prompt"`,
	} {
		if !strings.Contains(coAgentsJS, marker) {
			t.Fatalf("co-agents config module missing marker %q", marker)
		}
	}
}

func TestConfigCoAgentsCheatsheetLocalesComplete(t *testing.T) {
	locales := strings.Fields("cs da de el en es fr hi it ja nl no pl pt sv zh")
	var baseline map[string]string
	data, err := Content.ReadFile("lang/config/co_agents/en.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &baseline); err != nil {
		t.Fatal(err)
	}
	for _, locale := range locales {
		data, err := Content.ReadFile("lang/config/co_agents/" + locale + ".json")
		if err != nil {
			t.Fatal(err)
		}
		var words map[string]string
		if err := json.Unmarshal(data, &words); err != nil {
			t.Fatal(err)
		}
		for _, key := range []string{"config.co_agents.spec_cheatsheet_modal_title", "config.co_agents.spec_cheatsheet_remove_for"} {
			value := words[key]
			if !strings.Contains(value, "{{role}}") {
				t.Errorf("%s lacks role interpolation in %s", locale, key)
			}
			if locale != "en" && value == baseline[key] {
				t.Errorf("%s uses English text for %s", locale, key)
			}
		}
	}
}
