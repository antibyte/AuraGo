package desktop

import (
	"os"
	"path/filepath"
	"testing"
)

func TestUnchangedBundled(t *testing.T) {
	ws := t.TempDir()
	if err := InstallBundledDefaultPets(ws); err != nil {
		t.Fatal(err)
	}
	write := func(rel string, data []byte) {
		full := filepath.Join(ws, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, data, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range nasscadRuntimeAssets {
		data, err := bundledAppAssets.ReadFile("bundled_apps/nasscad/" + name)
		if err != nil {
			t.Fatal(err)
		}
		write(nasscadDefaultDir+"/"+name, data)
	}
	index, err := bundledAppAssets.ReadFile("bundled_apps/nasscad/index.html")
	if err != nil {
		t.Fatal(err)
	}
	monolith, err := buildMonolithicNasscadHTML(index, bundledAppAssets, "bundled_apps/nasscad")
	if err != nil {
		t.Fatal(err)
	}
	write(nasscadDefaultDir+"/index.html", monolith)

	check := func(rel string, want bool) {
		t.Helper()
		got, err := UnchangedBundled(ws)(rel)
		if err != nil || got != want {
			t.Errorf("unchanged(%q) = %v, %v; want %v", rel, got, err, want)
		}
	}
	check("Pets/openpets-default/pet.json", true)
	check("Pets/openpets-default/spritesheet.webp", true)
	check("Pets/openpets-default/notes.txt", false)
	check("Pets/mine/spritesheet.webp", false)
	check("Documents/a.txt", false)
	check(nasscadDefaultDir+"/index.html", true)

	write("Pets/openpets-default/spritesheet.webp", []byte("mine"))
	check("Pets/openpets-default/spritesheet.webp", false)
	check("Pets/openpets-default/pet.json", true)

	write(nasscadDefaultDir+"/model.step", []byte("mine"))
	check(nasscadDefaultDir+"/index.html", false)
}

func TestUnchangedBundledQuickAgreesOnPetFile(t *testing.T) {
	useFullAssets(t) // the quick check takes sizes from the files themselves
	ws := t.TempDir()
	const rel = "Pets/openpets-default/spritesheet.webp"
	full := filepath.Join(ws, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
		t.Fatal(err)
	}
	data, err := petAssets.ReadFile("pets_assets/openpets-default/spritesheet.webp")
	if err != nil {
		t.Fatal(err)
	}
	check := func(content []byte, want bool) {
		t.Helper()
		if err := os.WriteFile(full, content, 0o600); err != nil {
			t.Fatal(err)
		}
		exact, err := UnchangedBundled(ws)(rel)
		quick, quickErr := UnchangedBundledQuick(ws)(rel)
		if err != nil || quickErr != nil || exact != want || quick != want {
			t.Errorf("size %d: exact %v %v, quick %v %v; want %v", len(content), exact, err, quick, quickErr, want)
		}
	}
	check(data, true)
	check(append(data, 0), false)
}
