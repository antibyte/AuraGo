package ui

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

// The round controls of the Retro Games app are drawn by two generated sprite sheets.
func TestDesktopRetroGamesControlSprites(t *testing.T) {
	// Each sheet is a lossless-alpha WebP (VP8X) with a known canvas.
	for _, sheet := range []struct {
		file string
		w, h int
	}{
		{"img/retro-games/keys.webp", 1408, 384},
		{"img/retro-games/stick.webp", 800, 160},
	} {
		data, err := os.ReadFile(sheet.file)
		if err != nil {
			t.Fatal(err)
		}
		if len(data) < 30 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WEBP" || string(data[12:16]) != "VP8X" {
			t.Fatalf("%s is not a VP8X WebP", sheet.file)
		}
		// Canvas width-1 and height-1 are 24-bit little-endian values at byte 24 and 27.
		w := (int(data[24]) | int(data[25])<<8 | int(data[26])<<16) + 1
		h := (int(data[27]) | int(data[28])<<8 | int(data[29])<<16) + 1
		if w != sheet.w || h != sheet.h {
			t.Fatalf("%s canvas = %dx%d, want %dx%d", sheet.file, w, h, sheet.w, sheet.h)
		}
		if len(data) >= 200*1024 {
			t.Fatalf("%s is %d bytes, want under 200 KB", sheet.file, len(data))
		}
	}

	read := func(name string) string {
		data, err := os.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	hall := read("css/desktop-app-retro-games.css")
	cabinet := read("css/desktop-app-retro-games-cabinet.css")

	for _, want := range []string{
		`--rg-keys-img: url("/img/retro-games/keys.webp");`,
		`--rg-stick-img: url("/img/retro-games/stick.webp");`,
		`.rg-app [data-platform="msdos"] { --rg-hue: #ffb000; --rg-spr: 1; }`,
		`.rg-app [data-platform="arcade"] { --rg-hue: #ff2bd6; --rg-spr: 0; }`,
		`.rg-app [data-platform="console"] { --rg-hue: #ff4f6d; --rg-spr: 6; }`,
		`.rg-app [data-platform="c64"] { --rg-hue: #8f8cff; --rg-spr: 9; }`,
		`.rg-app [data-platform="amiga"] { --rg-hue: #ff7a2f; --rg-spr: 7; }`,
		`.rg-app [data-platform="apple2"] { --rg-hue: #52ff7a; --rg-spr: 4; }`,
		`.rg-app [data-platform="zx"] { --rg-hue: #19e3ff; --rg-spr: 2; }`,
		`.rg-app [data-platform="win3"] { --rg-hue: #bcd0ee; --rg-spr: 10; }`,
		`.rg-app .rg-systems .rg-chip { --rg-hue: #ff4f6d; --rg-spr: 6; }`,
		`--rg-spr: 8;`,
	} {
		if !strings.Contains(hall, want) {
			t.Errorf("hall sheet lacks %q", want)
		}
	}

	for _, want := range []string{"var(--rg-keys-img)", "var(--rg-stick-img)"} {
		if !strings.Contains(cabinet, want) {
			t.Errorf("cabinet sheet lacks %q", want)
		}
	}
	for i, class := range []string{"is-fav", "is-broken", "is-mute", "is-restart", "is-full", "is-external"} {
		re := regexp.MustCompile(`\.rg-key\.` + class + `\s*\{[^}]*--rg-spr:\s*` + string(rune('0'+i)) + `;`)
		if !re.MatchString(cabinet) {
			t.Errorf("cabinet sheet: .rg-key.%s does not set --rg-spr %d", class, i)
		}
	}
	if strings.Contains(cabinet, "--rg-cap") {
		t.Error("cabinet sheet still uses --rg-cap")
	}

	// The hand-drawn red joystick ball must not come back.
	for name, css := range map[string]string{"hall": hall, "cabinet": cabinet} {
		if strings.Contains(css, "#e3122b") {
			t.Errorf("%s sheet still draws the joystick ball with a gradient", name)
		}
	}

	// The build script exists and lists the 11 colours of the sheet.
	script := read("../scripts/build_retro_games_sprites.py")
	start := strings.Index(script, "COLOURS = [")
	if start < 0 {
		t.Fatal("build script has no COLOURS block")
	}
	block := script[start:]
	block = block[:strings.Index(block, "\n]")]
	if n := strings.Count(block, "('"); n != 11 {
		t.Errorf("build script lists %d colours, want 11", n)
	}
}
