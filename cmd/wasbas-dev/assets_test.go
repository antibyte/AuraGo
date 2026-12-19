package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

// TestProjectAssetsRefusals checks what the CLI asset loader refuses. A reserved device name must be refused
// without opening it (opening CON or NUL can block the process), so each call runs under a timeout.
func TestProjectAssetsRefusals(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "assets", "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	write := func(name, body string) {
		if err := os.WriteFile(filepath.Join(dir, filepath.FromSlash(name)), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("assets/ok.txt", "fine")
	write("assets/sub/deep.txt", "deep")
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "secret.txt"), []byte("secret"), 0o644); err != nil {
		t.Fatal(err)
	}
	linked := os.Symlink(filepath.Join(outside, "secret.txt"), filepath.Join(dir, "assets", "link.txt")) == nil &&
		os.Symlink(outside, filepath.Join(dir, "assets", "linkdir")) == nil

	if !linked && runtime.GOOS == "windows" {
		// No symlink right: a junction needs none.
		linked = exec.Command("cmd", "/c", "mklink", "/J", filepath.Join(dir, "assets", "linkdir"), outside).Run() == nil
	}
	load := projectAssets(dir)
	if load == nil {
		t.Fatal("no loader for a project with an assets folder")
	}
	get := func(p string) (data []byte, ok bool) {
		done := make(chan struct{})
		go func() {
			defer close(done)
			data, ok = load(p)
		}()
		select {
		case <-done:
		case <-time.After(10 * time.Second):
			t.Fatalf("loader hangs on %q", p)
		}
		return data, ok
	}
	if data, ok := get("assets/ok.txt"); !ok || string(data) != "fine" {
		t.Fatalf("regular file: ok=%v data=%q", ok, data)
	}
	if data, ok := get("assets/sub/deep.txt"); !ok || string(data) != "deep" {
		t.Fatalf("nested file: ok=%v data=%q", ok, data)
	}
	for _, p := range []string{
		"assets/CON", "assets/con.txt", "assets/NUL", "assets/Aux.png", "assets/COM1", "assets/lpt9.wav",
		"assets/sub/PRN", "assets/CON.tar.gz", "assets/sub", "assets/missing.txt",
	} {
		if _, ok := get(p); ok {
			t.Errorf("%q must be refused", p)
		}
	}
	if linked {
		for _, p := range []string{"assets/linkdir/secret.txt"} {
			if _, ok := get(p); ok {
				t.Errorf("%q is reached through a link and must be refused", p)
			}
		}
	} else {
		t.Log("symlinks cannot be created here; link cases not run")
	}
	big := filepath.Join(dir, "assets", "big.bin")
	f, err := os.Create(big)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Truncate(maxProjectAsset + 1); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()
	if _, ok := get("assets/big.bin"); ok {
		t.Error("a file over the size limit must be refused")
	}
}
