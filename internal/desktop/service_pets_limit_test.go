package desktop

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// The limit of a pet.json is far above every pet that AuraGo brings, and exactly at what can
// be imported.
func TestPetManifestLimit(t *testing.T) {
	largest, name := 0, ""
	for _, pet := range bundledDefaultPets() {
		data, err := json.MarshalIndent(pet.Manifest, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if len(data) > largest {
			largest, name = len(data), pet.Manifest.ID
		}
	}
	t.Logf("the largest pet.json of the bundled pets has %d bytes: %s", largest, name)
	if largest*1000 > petFileBytes {
		t.Errorf("the pet.json of %s has %d bytes", name, largest)
	}

	svc := testService(t)
	ctx := context.Background()
	const manifest = `{"displayName":"Big"}`
	var packed bytes.Buffer
	archive := zip.NewWriter(&packed)
	for name, content := range map[string]string{"pet.json": manifest + strings.Repeat(" ", petFileBytes-len(manifest)), "spritesheet.webp": "sheet"} {
		file, err := archive.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := file.Write([]byte(content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	if err := svc.InstallPetFromZip(ctx, "big", &packed, int64(packed.Len())); err != nil {
		t.Fatalf("import of the largest possible pet.json: %v", err)
	}
	if pet, err := svc.GetPet(ctx, "big"); err != nil || pet.DisplayName != "Big" {
		t.Fatalf("GetPet = %+v, %v", pet, err)
	}

	// One more byte is refused without reading the file. A bundled pet is repaired then.
	for _, id := range []string{"big", "snoopy"} {
		if err := os.Truncate(filepath.Join(svc.Config().WorkspaceDir, petsDirName, id, "pet.json"), petFileBytes+1); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := svc.GetPet(ctx, "big"); err == nil || !strings.Contains(err.Error(), "larger than 50 MB") {
		t.Errorf("GetPet of a huge pet.json: %v", err)
	}
	var pets []PetManifest
	var err error
	memory := allocated(func() { pets, err = svc.ListPets(ctx) })
	has := func(id string) bool {
		return slices.ContainsFunc(pets, func(pet PetManifest) bool { return pet.ID == id })
	}
	if err != nil || has("big") || !has("snoopy") || memory > 16<<20 {
		t.Errorf("ListPets: %v, big %v, snoopy %v, %d MB of memory", err, has("big"), has("snoopy"), memory>>20)
	}
}
