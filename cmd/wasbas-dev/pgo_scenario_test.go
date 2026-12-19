package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestProfileFrameScenario(t *testing.T) {
	dir := t.TempDir()
	const src = `Function IncValue(i As Integer) As Integer
 Return i + 1
End Function
Screen 320, 200
Dim i As Integer
Do
 i = IncValue(i)
 Flip
Loop
`
	path := program(t, src)
	profile, scenario := filepath.Join(dir, "calls.json"), filepath.Join(dir, "input.json")
	writeFile(t, scenario, `{"frames":40,"key_events":[{"frame":1,"key":"SPACE","hold":2}],"max_steps":1}`)
	args := []string{"run", "--json", "--level", "0", "--pgo-out", profile, "--pgo-scenario", scenario}
	code, out, msg := runCLI(t, append(args, path)...)
	if code != 0 || !strings.Contains(out, "frame_limit") {
		t.Fatalf("frame goal: %d %q %s", code, out, msg)
	}
	data, err := os.ReadFile(profile)
	if err != nil {
		t.Fatal(err)
	}
	var counts callProfile
	if json.Unmarshal(data, &counts) != nil || counts.Calls["IncValue"] != 41 || strings.Contains(string(data), "SPACE") {
		t.Fatalf("unexpected call profile: %s", data)
	}
	if code, _, msg := runCLI(t, "build", "--profile", "release", "--pgo", profile, "-o", filepath.Join(dir, "game.wasm"), path); code != 0 {
		t.Fatal(msg)
	}
	for _, tc := range []struct {
		name, src, input string
		args             []string
	}{
		{"early exit", "Print 1\n", `{"frames":1}`, nil},
		{"step limit", src, `{"frames":40}`, []string{"--max-steps", "10"}},
		{"conflict", src, `{"frames":1}`, []string{"--keys", "a"}},
		{"negative", src, `{"frames":-1}`, nil},
		{"bad key", src, `{"frames":2,"key_events":[{"frame":1,"key":"not-a-key"}]}`, nil},
		{"no limit", src, `{"key_events":[{"frame":1,"key":"A"}]}`, nil},
		{"trailing", src, `{"frames":2}{}`, nil},
		{"unknown", src, `{"frame":2}`, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			writeFile(t, scenario, tc.input)
			a := append(append([]string{}, args...), tc.args...)
			if code, _, _ := runCLI(t, append(a, program(t, tc.src))...); code == 0 {
				t.Fatal("unexpected success")
			}
			got, err := os.ReadFile(profile)
			if err != nil || string(got) != string(data) {
				t.Fatal("failed run overwrote an earlier profile")
			}
		})
	}
}
