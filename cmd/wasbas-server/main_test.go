package main

import (
	"aurago/internal/wbserver"
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

func TestNativeFirstStart(t *testing.T) {
	want := os.Getenv("WASBAS_NATIVE_TARGET")
	if want == "" {
		t.Skip("set WASBAS_NATIVE_TARGET to the native OS/arch pair")
	}
	if want != runtime.GOOS+"/"+runtime.GOARCH {
		t.Fatalf("expected native %s", want)
	}
	dir := t.TempDir()
	name := "wasbas-server"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	exe := filepath.Join(dir, name)
	build := exec.Command("go", "build", "-buildvcs=false", "-trimpath", "-ldflags=-s -w", "-o", exe, ".")
	build.Env = append(os.Environ(), "CGO_ENABLED=0")
	if b, e := build.CombinedOutput(); e != nil {
		t.Fatalf("build: %v %s", e, b)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe)
	if b, e := cmd.CombinedOutput(); e != nil {
		t.Fatalf("start: %v %s", e, b)
	}
	if b, e := os.ReadFile(filepath.Join(dir, "wasbas.yaml")); e != nil || !bytes.Equal(b, wbserver.Template) {
		t.Fatal("first start", e)
	}
}

func TestFirstStart(t *testing.T) {
	dir := t.TempDir()
	if e := run([]string{"--dir", dir}); e != nil {
		t.Fatal(e)
	}
	files, e := os.ReadDir(dir)
	if e != nil || len(files) != 1 || files[0].Name() != "wasbas.yaml" {
		t.Fatal(e, files)
	}
	path := filepath.Join(dir, "wasbas.yaml")
	if b, _ := os.ReadFile(path); !bytes.Equal(b, wbserver.Template) {
		t.Fatal("template")
	}
	if e := os.WriteFile(path, []byte("setup_complete: false\n"), 0600); e != nil {
		t.Fatal(e)
	}
	if run([]string{"--dir", dir}) == nil {
		t.Fatal("incomplete setup")
	}
	if b, _ := os.ReadFile(path); string(b) != "setup_complete: false\n" {
		t.Fatal("overwritten configuration")
	}
}
