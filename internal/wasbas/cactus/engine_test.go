package cactus

import (
	"context"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"testing"
)

var vendorDir = filepath.Join("..", "..", "..", "ui", "js", "vendor", "wasbas")

func readVendor(t *testing.T, name string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(vendorDir, name))
	if err != nil {
		t.Fatalf("read %s: %v", name, err)
	}
	return b
}

// TestEngineGlueMapping ties the export letters and the import letters of this package to the pinned cactus.js.
func TestEngineGlueMapping(t *testing.T) {
	js := string(readVendor(t, "cactus.js"))
	got := map[string]string{}
	re := regexp.MustCompile(`(_cactus_\w+|_free|_malloc)=Module\["[^"]+"\]=wasmExports\["(\w+)"\]`)
	for _, m := range re.FindAllStringSubmatch(js, -1) {
		got[m[1]] = m[2]
	}
	want := map[string]string{
		"_cactus_last_error": xLastError, "_cactus_init": xInit, "_cactus_reset": xReset, "_cactus_transcribe": xTranscr,
		"_cactus_describe": xDescribe, "_cactus_load": xLoad, "_cactus_models": xModels, "_cactus_set_audio": xSetAudio,
		"_cactus_complete": xComplete, "_cactus_embed": xEmbed, "_free": xFree, "_malloc": xMalloc,
	}
	for name, letter := range want {
		if got[name] != letter {
			t.Errorf("%s: cactus.js has %q, the package uses %q", name, got[name], letter)
		}
	}
	if !regexp.MustCompile(`TTY\.init\(\);wasmExports\["` + xCtor + `"\]\(\)`).MatchString(js) {
		t.Errorf("the constructor of cactus.js is not export %q", xCtor)
	}
	// The import table: letter -> JS function, in the order of X10.
	imports := regexp.MustCompile(`wasmImports=\{([^}]*)\}`).FindStringSubmatch(js)
	if imports == nil {
		t.Fatal("wasmImports not found")
	}
	wantImports := map[string]string{
		"a": "___cxa_throw", "b": "_fd_close", "c": "_fd_write", "d": "___syscall_fcntl64", "e": "__abort_js",
		"f": "__munmap_js", "g": "_fd_seek", "h": "_fd_read", "i": "___syscall_ioctl", "j": "_environ_get",
		"k": "_environ_sizes_get", "l": "_clock_time_get", "m": "_emscripten_resize_heap", "n": "___syscall_rmdir",
		"o": "___syscall_unlinkat", "p": "___syscall_openat",
	}
	gotImports := map[string]string{}
	for _, m := range regexp.MustCompile(`(\w+):(\w+)`).FindAllStringSubmatch(imports[1], -1) {
		gotImports[m[1]] = m[2]
	}
	for l, fn := range wantImports {
		if gotImports[l] != fn {
			t.Errorf("import %s: cactus.js has %q, want %q", l, gotImports[l], fn)
		}
	}
	if len(gotImports) != len(wantImports) {
		t.Errorf("cactus.js imports %d functions, want %d", len(gotImports), len(wantImports))
	}
}

func TestCheckEngine(t *testing.T) {
	wasm := readVendor(t, "cactus.wasm")
	if err := CheckEngine(wasm); err != nil {
		t.Fatalf("pinned engine: %v", err)
	}
	flipped := append([]byte(nil), wasm...)
	flipped[len(flipped)/2] ^= 1
	if err := CheckEngine(flipped); err == nil || err.Error() != "cactus: engine checksum differs" {
		t.Errorf("one flipped byte: %v", err)
	}
	if err := CheckEngine(wasm[:len(wasm)-1]); err == nil || err.Error() != "cactus: engine size differs" {
		t.Errorf("one byte short: %v", err)
	}
	if err := CheckEngine(nil); err == nil {
		t.Error("nil engine passed")
	}
}

func TestEngineInstantiate(t *testing.T) {
	if !Supported() {
		t.Skip("engine needs amd64 or arm64")
	}
	wasm := readVendor(t, "cactus.wasm")
	if err := CheckEngine(wasm); err != nil {
		t.Fatal(err)
	}
	for _, noInterrupt := range []bool{false, true} {
		rt, cm, err := compiled(wasm, noInterrupt)
		if err != nil {
			t.Fatalf("noInterrupt=%v: compile: %v", noInterrupt, err)
		}
		var names []string
		for _, f := range cm.ImportedFunctions() {
			mod, name, _ := f.Import()
			if mod != "a" {
				t.Errorf("import from module %q", mod)
			}
			names = append(names, name)
		}
		sort.Strings(names)
		if len(names) != 16 || names[0] != "a" || names[15] != "p" {
			t.Errorf("imported functions: %v", names)
		}
		if again, _, _ := compiled(wasm, noInterrupt); again != rt {
			t.Error("the compiled module is built once per mode")
		}
		ctx := context.Background()
		in, err := newInstance(ctx, rt, cm)
		if err != nil {
			t.Fatalf("instantiate: %v", err)
		}
		p, err := in.malloc(ctx, 1024)
		if err != nil || p == 0 {
			t.Fatalf("malloc(1024) = %d, %v", p, err)
		}
		if err := in.release(ctx); err != nil {
			t.Errorf("free: %v", err)
		}
		// A string at the end of the memory has no terminator inside it: the read stays bounded.
		mem := in.memory()
		if s, err := in.cString(mem.Size()-3, 100); err != nil || len(s) > 3 {
			t.Errorf("cString at the end: %q, %v", s, err)
		}
		if _, err := in.cString(mem.Size(), 100); err == nil {
			t.Error("cString outside the memory gave no error")
		}
		if _, err := in.view(mem.Size()-1, 2); err == nil {
			t.Error("view over the end gave no error")
		}
		in.close()
	}
}
