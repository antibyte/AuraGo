package desktop

import (
	"crypto/sha256"
	"image/color"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/image/webp"
)

// Exercise the actual shipped pixels, including every frame the runtime selects.
func TestBundledPersonaSprites(t *testing.T) {
	counts := []int{6, 8, 8, 4, 5, 8, 6, 6, 6}
	personas, mascots := 0, 0
	for _, pet := range bundledDefaultPets() {
		if !strings.HasPrefix(pet.Manifest.ID, "aurago-") {
			continue
		}
		wantCategory := "persona"
		switch pet.Manifest.ID {
		case "aurago-slime", "aurago-spider", "aurago-alien", "aurago-tentacle", "aurago-tentacle-3d", "aurago-indiana-jones", "aurago-manga-girl", "aurago-zombie", "aurago-zombie-3d", "aurago-chick", "aurago-peacock", "aurago-trex", "aurago-trex-3d", "aurago-puppy", "aurago-cat", "aurago-crocodile", "aurago-slime-3d", "aurago-alien-3d", "aurago-indiana-jones-3d", "aurago-manga-girl-3d", "aurago-chick-3d", "aurago-peacock-3d", "aurago-puppy-3d", "aurago-cat-3d", "aurago-crocodile-3d", "aurago-chess-king-white-3d", "aurago-chess-king-black-3d", "aurago-chess-queen-white-3d", "aurago-chess-queen-black-3d":
			wantCategory = "mascot"
		}
		if pet.Manifest.Category != wantCategory {
			t.Fatalf("category for %s = %q, want %q", pet.Manifest.ID, pet.Manifest.Category, wantCategory)
		}
		if wantCategory == "mascot" {
			mascots++
		} else {
			personas++
		}
		t.Run(pet.Manifest.ID, func(t *testing.T) {
			file, err := os.Open(filepath.Join("pets_assets", pet.Manifest.ID, "spritesheet.webp"))
			if err != nil {
				t.Fatal(err)
			}
			defer file.Close()
			sheet, err := webp.Decode(file)
			if err != nil {
				t.Fatal(err)
			}
			if sheet.Bounds().Dx() != 1536 || sheet.Bounds().Dy() != 1872 {
				t.Fatalf("wrong OpenPets dimensions: %v", sheet.Bounds())
			}
			for row, frames := range counts {
				unique := map[[32]byte]bool{}
				for col := 0; col < frames; col++ {
					pixels := make([]byte, 0, 192*208*4)
					opaque := 0
					for y := 0; y < 208; y++ {
						for x := 0; x < 192; x++ {
							p := color.NRGBAModel.Convert(sheet.At(col*192+x, row*208+y)).(color.NRGBA)
							pixels = append(pixels, p.R, p.G, p.B, p.A)
							if p.A > 240 {
								opaque++
							}
							if (x < 3 || x > 188 || y < 3 || y > 204) && p.A != 0 {
								t.Fatalf("nontransparent cell border at row %d frame %d", row, col)
							}
						}
					}
					if opaque < 800 {
						t.Fatalf("empty or translucent frame at row %d frame %d", row, col)
					}
					unique[sha256.Sum256(pixels)] = true
				}
				if len(unique) < 2 {
					t.Fatalf("row %d has no animated frame variation", row)
				}
			}
		})
	}
	if personas != 23 {
		t.Fatalf("got %d persona pets, want 23", personas)
	}
	if mascots != 29 {
		t.Fatalf("got %d mascot pets, want 29", mascots)
	}
}
