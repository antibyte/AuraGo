package native

import (
	"archive/zip"
	"bytes"
	"compress/zlib"
	"debug/elf"
	"debug/macho"
	"debug/pe"
	"errors"
	"io"
	"strings"
	"testing"
)

const sample = `<!doctype html><script type="application/json" id="package">{"native":true,"assets":{"assets/hello.txt":"QQ=="},"scalar":{"wasm_b64":"AGFzbQEAAAA=","imports":[]}}</script>`

func unzip(t *testing.T, data []byte, count int) map[string][]byte {
	t.Helper()
	r, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(r.File) != count {
		t.Fatalf("want %d entries: %v", count, err)
	}
	out := make(map[string][]byte)
	for _, f := range r.File {
		in, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		content, err := io.ReadAll(in)
		in.Close()
		if err != nil {
			t.Fatal(err)
		}
		if (count == 1 || strings.HasSuffix(f.Name, "/Player")) && f.Mode().Perm() != 0755 {
			t.Fatalf("missing executable mode on %s", f.Name)
		}
		out[f.Name] = content
	}
	return out
}

func TestBuildDesktop(t *testing.T) {
	// Exercise the WebView2 string-navigation boundary with a compressible page.
	page := []byte(sample + strings.Repeat("x", 3<<20))
	const name = "Licht & Meer"
	for _, platform := range []string{"windows", "linux", "darwin"} {
		for _, arch := range []string{"amd64", "arm64"} {
			t.Run(platform+"_"+arch, func(t *testing.T) {
				data, err := Build(platform+"_"+arch, name, page)
				if err != nil || len(data) >= len(page)/2 {
					t.Fatalf("build: %d bytes, %v", len(data), err)
				}
				switch platform {
				case "windows":
					exe, err := pe.NewFile(bytes.NewReader(data))
					want := map[string]uint16{"amd64": pe.IMAGE_FILE_MACHINE_AMD64, "arm64": pe.IMAGE_FILE_MACHINE_ARM64}
					if err != nil || exe.Machine != want[arch] || exe.OptionalHeader.(*pe.OptionalHeader64).Subsystem != 2 {
						t.Fatalf("expected a Windows GUI executable: %v", err)
					}
				case "linux":
					data = unzip(t, data, 1)[name]
					exe, err := elf.NewFile(bytes.NewReader(data))
					want := map[string]elf.Machine{"amd64": elf.EM_X86_64, "arm64": elf.EM_AARCH64}
					if err != nil || exe.Machine != want[arch] {
						t.Fatalf("expected ELF: %v", err)
					}
				case "darwin":
					const root = name + ".app/Contents/"
					files := unzip(t, data, 3)
					if !bytes.Contains(files[root+"Info.plist"], []byte("Licht &amp; Meer")) {
						t.Fatal("invalid macOS display name")
					}
					exe, err := macho.NewFile(bytes.NewReader(files[root+"MacOS/Player"]))
					want := map[string]macho.Cpu{"amd64": macho.CpuAmd64, "arm64": macho.CpuArm64}
					if err != nil || exe.Cpu != want[arch] || exe.Type != macho.TypeExec {
						t.Fatalf("expected a Mach-O executable: %v", err)
					}
					libs, err := exe.ImportedLibraries()
					if err != nil || !strings.Contains(strings.Join(libs, "\n"), "/WebKit.framework/") {
						t.Fatal("missing system WebKit linkage", libs, err)
					}
					if arch == "arm64" {
						signed := false
						for _, load := range exe.Loads {
							if le.Uint32(load.Raw()) == 0x1d { // LC_CODE_SIGNATURE
								signed = true
							}
						}
						if !signed {
							t.Fatal("unsigned Apple silicon launcher")
						}
					}
					data = files[root+"Resources/app.wb"]
				}
				if len(data) < 28 || !bytes.HasSuffix(data, []byte("WBN1")) {
					t.Fatal("missing payload footer")
				}
				end := len(data) - 28
				start := end - int(le.Uint32(data[end+16:]))
				if start < 0 || le.Uint32(data[end+20:]) != uint32(len(page)) {
					t.Fatal("bad payload bounds")
				}
				z, err := zlib.NewReader(bytes.NewReader(data[start:end]))
				if err != nil {
					t.Fatal(err)
				}
				got, err := io.ReadAll(z)
				z.Close()
				if err != nil || !bytes.Equal(got, page) {
					t.Fatal("page did not round-trip", err)
				}
			})
		}
	}
}

func TestBuildRejectsInvalidInputs(t *testing.T) {
	for _, name := range []string{"", ".", "..", "a/b", "a\\b", "a\nb", "x\u202e", strings.Repeat("a", 101), "x:"} {
		if _, err := Build("linux_arm64", name, []byte(sample)); !errors.Is(err, ErrInvalid) {
			t.Errorf("accepted name %q", name)
		}
	}
	for _, data := range []string{"", strings.Replace(sample, "native", "backend", 1),
		strings.Replace(sample, "hello.txt", "secret.bas", 1), strings.Replace(sample, "AGFzbQEAAAA=", "YQ==", 1)} {
		if _, err := Build("android", "App", []byte(data)); !errors.Is(err, ErrInvalid) {
			t.Error("accepted invalid page")
		}
	}
	if _, err := Build("../android", "App", []byte(sample)); !errors.Is(err, ErrInvalid) {
		t.Error("accepted unknown platform")
	}
}
