package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCallProfileRoundTrip(t *testing.T) {
	src := "Function Mix(x As Integer) As Integer\n" + strings.Repeat(" x = (x + 1) Mod 97\n", 13) + " Return x\nEnd Function\nDim i, n As Integer\nFor i = 0 To 65\n n = Mix(i) + Mix(n)\nNext\nPrint n\n"
	path := program(t, src)
	dir := t.TempDir()
	profile := filepath.Join(dir, "calls.json")
	code, out, msg := runCLI(t, "run", "--level", "0", "--pgo-out", profile, path)
	if code != 0 || strings.TrimSpace(out) != "78" {
		t.Fatalf("profile run: %d %q %s", code, out, msg)
	}
	data, err := os.ReadFile(profile)
	if err != nil {
		t.Fatal(err)
	}
	var counts callProfile
	if err = json.Unmarshal(data, &counts); err != nil || counts.Calls["Mix"] != 132 || len(counts.Calls) != 1 || len(counts.Source) != 64 {
		t.Fatalf("call profile: %v %+v", err, counts)
	}
	build := func(name string, args ...string) []byte {
		t.Helper()
		file := filepath.Join(dir, name+".wasm")
		cmd := append([]string{"build", "--profile", "release", "-o", file}, args...)
		if code, _, msg := runCLI(t, append(cmd, path)...); code != 0 {
			t.Fatalf("profile build %s: %s", name, msg)
		}
		b, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	plain := build("plain")
	hot := build("hot", "--pgo", profile)
	if bytes.Equal(plain, hot) || !bytes.Equal(hot, build("again", "--pgo", profile)) {
		t.Fatal("expected a distinct, reproducible hot build")
	}
	for _, tc := range []struct {
		name string
		args []string
		want string
	}{
		{"optimized", []string{"run", "--level", "1", "--pgo-out", profile, path}, "--level 0"},
		{"debug", []string{"build", "--profile", "debug", "--pgo", profile, "-o", filepath.Join(dir, "debug.wasm"), path}, "--profile release"},
		{"disabled", []string{"build", "--profile", "release", "--passes", "-inline", "--pgo", profile, "-o", filepath.Join(dir, "disabled.wasm"), path}, "inline"},
		{"mismatch", []string{"build", "--profile", "release", "--pgo", profile, "-o", filepath.Join(dir, "wrong.wasm"), program(t, src+"Print 3\n")}, "does not match"},
	} {
		if code, _, msg := runCLI(t, tc.args...); code != exitUsage || !strings.Contains(msg, tc.want) {
			t.Errorf("%s: %d %s", tc.name, code, msg)
		}
	}
	failed := filepath.Join(dir, "partial.json")
	if code, _, _ := runCLI(t, "run", "--level", "0", "--max-steps", "5", "--pgo-out", failed, path); code == 0 {
		t.Fatal("partial run succeeded")
	}
	if _, err := os.Stat(failed); !os.IsNotExist(err) {
		t.Fatal("incomplete profile published")
	}
}
