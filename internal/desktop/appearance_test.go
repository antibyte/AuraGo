package desktop

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/url"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/image/font/gofont/goregular"
)

const sampleIndex = `[Icon Theme]
Name=Indigo
Inherits=Base,hicolor
Directories=16x16/apps,scalable/apps
ScaledDirectories=16x16@2/apps
[16x16/apps]
Type=Fixed
Size=16
[16x16@2/apps]
Type=Threshold
Size=16
Scale=2
[scalable/apps]
Type=Scalable
Size=64
MinSize=24
MaxSize=512
`

const sampleArtwork = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#579"/></svg>`

func appearanceZip(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	for name, value := range files {
		part, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = io.WriteString(part, value); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestDesktopAppearanceLifecycle(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	cfg := Config{Enabled: true, WorkspaceDir: filepath.Join(root, "workspace"), DBPath: filepath.Join(root, "desktop.db")}
	svc := testServiceWithConfig(t, cfg)
	svg := sampleArtwork
	data := appearanceZip(t, map[string]string{
		"Indigo/index.theme": sampleIndex, "Indigo/scalable/apps/folder.svg": svg,
		"Indigo/16x16/apps/folder.svg": svg, "Indigo/16x16@2/apps/folder.svg": svg,
		"Indigo/16x16/apps/evil.svg": strings.Replace(svg, "rect", "script", 1),
		"Indigo/unlisted/hidden.svg": svg, "Indigo/setup.sh": "ignored",
	})
	pack, err := svc.InstallAppearance(ctx, "icons", "set.zip", "", data)
	if err != nil || pack.Name != "Indigo" || pack.Count != 1 || strings.Join(pack.Inherits, ",") != "Base,hicolor" {
		t.Fatalf("import %+v %v", pack, err)
	}
	raw, mime, err := svc.AppearanceAsset(ctx, pack.ID, "index")
	var index linuxIconIndex
	if err != nil || mime != "application/json" || json.Unmarshal(raw, &index) != nil || len(index.Icons["folder"]) != 3 ||
		index.Directories[1].Min != 24 || index.Directories[2].Scale != 2 {
		t.Fatalf("index %s %v", raw, err)
	}
	item := index.Icons["folder"][1].File
	if pack.Preview != item {
		t.Fatalf("preview = %q, want %q", pack.Preview, item)
	}
	b, mime, err := svc.AppearanceAsset(ctx, pack.ID, item)
	if err != nil || mime != "image/svg+xml" || string(b) != svg {
		t.Fatal(mime, err)
	}
	f, err := svc.InstallAppearance(ctx, "font", "Go.ttf", "", goregular.TTF)
	if err != nil || f.Format != "ttf" || f.Name == "" {
		t.Fatal(f, err)
	}
	again, err := svc.InstallAppearance(ctx, "font", "Again.ttf", "", goregular.TTF)
	if err != nil {
		t.Fatal(err)
	}
	if again.ID != f.ID {
		t.Fatal("duplicate font")
	}
	if err := svc.SetSettings(ctx, map[string]string{"appearance.font": f.ID, "appearance.icon_theme": pack.ID}, SourceUser); err != nil {
		t.Fatal(err)
	}
	if err := svc.SetAppIcon(ctx, "files", pack.ID+":"+item, nil); err != nil {
		t.Fatal(err)
	}
	if err := svc.SetAppIcon(ctx, "settings", "whitesur:folder", nil); err != nil {
		t.Fatal(err)
	}
	if err := svc.Close(); err != nil {
		t.Fatal(err)
	}
	svc = testServiceWithConfig(t, cfg)
	boot, err := svc.Bootstrap(ctx)
	if err != nil || boot.Appearance == nil || len(boot.Appearance.Packs) != 2 || boot.Settings["appearance.font"] != f.ID ||
		boot.Settings["appearance.icon_theme"] != pack.ID || boot.Appearance.AppIcons["files"] != pack.ID+":"+item {
		t.Fatal(boot.Appearance, err)
	}
	if err := svc.SetSetting(ctx, "appearance.icon_theme", "tela", SourceUser); err != nil {
		t.Fatal(err)
	}
	boot, _ = svc.Bootstrap(ctx)
	if boot.Appearance.AppIcons["files"] != pack.ID+":"+item {
		t.Fatal("theme cleared the app choice")
	}
	if err := svc.SetSetting(ctx, "appearance.icon_theme", pack.ID, SourceUser); err != nil {
		t.Fatal(err)
	}
	svc.SetReadOnly(true)
	if !errors.Is(svc.RemoveAppearance(ctx, pack.ID), ErrWorkspaceReadOnly) ||
		!errors.Is(svc.SetAppIcon(ctx, "files", "", nil), ErrWorkspaceReadOnly) {
		t.Fatal("read-only mutation")
	}
	if _, err := svc.InstallAppearance(ctx, "font", "", "", goregular.TTF); !errors.Is(err, ErrWorkspaceReadOnly) {
		t.Fatal(err)
	}
	svc.SetReadOnly(false)
	for _, id := range []string{pack.ID, f.ID} {
		if err := svc.RemoveAppearance(ctx, id); err != nil {
			t.Fatal(err)
		}
	}
	boot, err = svc.Bootstrap(ctx)
	if err != nil || boot.Appearance == nil || len(boot.Appearance.Packs) != 0 || boot.Settings["appearance.font"] != "theme" ||
		boot.Settings["appearance.icon_theme"] != "papirus" || boot.Appearance.AppIcons["files"] != "" || boot.Appearance.AppIcons["settings"] != "whitesur:folder" {
		t.Fatal(boot.Appearance, err)
	}
	if err := svc.SetSetting(ctx, "appearance.icon_theme", pack.ID, SourceUser); err == nil {
		t.Fatal("selected missing pack")
	}
	if _, _, err := svc.AppearanceAsset(ctx, pack.ID, item); !errors.Is(err, ErrAppearanceMissing) {
		t.Fatal(err)
	}
}

func TestDesktopAppearanceUserImage(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	img := image.NewRGBA(image.Rect(0, 0, 16, 16))
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	if err := svc.SetAppIcon(ctx, "files", "", buf.Bytes()); !errors.Is(err, ErrAppearanceInvalid) {
		t.Fatal("invisible icon accepted")
	}
	img.Set(2, 2, color.White)
	buf.Reset()
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	if err := svc.SetAppIcon(ctx, "files", "", buf.Bytes()); err != nil {
		t.Fatal(err)
	}
	boot, err := svc.Bootstrap(ctx)
	if err != nil || boot.Appearance == nil {
		t.Fatal(err)
	}
	item := boot.Appearance.AppIcons["files"]
	if _, mime, err := svc.AppearanceAsset(ctx, "app:files", item); err != nil || mime != "image/png" {
		t.Fatal(mime, err)
	}
	if err := svc.SetAppIcon(ctx, "files", "", []byte("broken")); err == nil {
		t.Fatal("accepted invalid replacement")
	}
	if err := svc.SetAppIcon(ctx, "files", "", nil); err != nil {
		t.Fatal(err)
	}
	if _, _, err := svc.AppearanceAsset(ctx, "app:files", item); !errors.Is(err, ErrAppearanceMissing) {
		t.Fatal(err)
	}
}

func TestDesktopAppearanceArchiveAliases(t *testing.T) {
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	if err := tw.WriteHeader(&tar.Header{Typeflag: tar.TypeXGlobalHeader, Name: "pax_global_header", PAXRecords: map[string]string{"comment": "revision"}}); err != nil {
		t.Fatal(err)
	}
	for _, f := range []struct{ name, data, target string }{
		{"Indigo/index.theme", sampleIndex, ""},
		{"Indigo/scalable/apps/icon.svg", sampleArtwork, ""},
		{"Indigo/scalable/apps/alias.svg", "", "icon.svg"},
		{"Indigo/scalable/apps/loop.svg", "", "loop.svg"},
		{"Indigo/scalable/apps/other.svg", "", "../../../Other/alien.svg"},
		{"Other/alien.svg", sampleArtwork, ""},
		{"Indigo/16x16@2", "", "scalable"},
	} {
		h := tar.Header{Name: f.name, Typeflag: tar.TypeReg, Size: int64(len(f.data)), Linkname: f.target}
		if f.target != "" {
			h.Typeflag = tar.TypeSymlink
		}
		if err := tw.WriteHeader(&h); err != nil {
			t.Fatal(err)
		}
		if _, err := io.WriteString(tw, f.data); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gz.Close(); err != nil {
		t.Fatal(err)
	}
	var pack AppearancePack
	files := map[string][]byte{}
	if err := parseIconPack(context.Background(), buf.Bytes(), "", &pack, files); err != nil {
		t.Fatal(err)
	}
	var index linuxIconIndex
	if err := json.Unmarshal(files["index"], &index); err != nil {
		t.Fatal(err)
	}
	if pack.Count != 2 || len(files) != 2 || len(index.Icons["alias"]) != 2 || index.Icons["icon"][0].File != index.Icons["alias"][0].File {
		t.Fatalf("aliases %s", files["index"])
	}
}

func TestDesktopAppearanceLegacyXPM(t *testing.T) {
	plain := "! XPM2\n2 1 2 1\n  c None\nA c #fc0\n A\n"
	literal := `/* XPM */
static const char *image[] = {
"2 1 2 2",
"__ c None",
"aa c #ffffcccc0000",
"__aa"
};`
	files := map[string][]byte{}
	var pack AppearancePack
	data := appearanceZip(t, map[string]string{
		"index.theme": sampleIndex, "16x16/apps/plain.xpm": plain, "16x16/apps/legacy.xpm": literal,
		"16x16/apps/invalid.xpm": strings.Replace(plain, "2 1 2 1", "2000000 1 2 1", 1),
	})
	if err := parseIconPack(context.Background(), data, "", &pack, files); err != nil || pack.Count != 2 {
		t.Fatal(err, pack)
	}
	for name, data := range files {
		if name == "index" {
			continue
		}
		img, err := png.Decode(bytes.NewReader(data))
		if err != nil || !strings.HasSuffix(name, ".png") {
			t.Fatal(name, err)
		}
		if _, _, _, a := img.At(0, 0).RGBA(); a != 0 {
			t.Fatal("bad transparency")
		}
		if col := color.RGBAModel.Convert(img.At(1, 0)); col != (color.RGBA{R: 255, G: 204, A: 255}) {
			t.Fatal(col)
		}
	}
}

func TestDesktopAppearanceRejectsInvalidInput(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	for _, item := range []string{"info", "../../index.theme", "setup.sh", "./1.svg", "https://invalid", "override"} {
		if _, _, err := svc.AppearanceAsset(ctx, "icons_"+strings.Repeat("a", 32), item); !errors.Is(err, ErrAppearanceMissing) {
			t.Fatal(item, err)
		}
	}
	for _, v := range []string{"logo:/secret", "tela:../unsafe", "icons_123:1.png", "unknown:a", "javascript:anything", "whitesur:icon/attr", "icons_" + strings.Repeat("a", 32) + ":1.png"} {
		if err := svc.SetAppIcon(ctx, "settings", v, nil); err == nil {
			t.Fatal(v)
		}
	}
	for _, name := range []string{"../bad.svg", "icons/scalable/apps/other.svg", "/absolute.svg", "a\\..\\bad.svg"} {
		b := appearanceZip(t, map[string]string{"index.theme": sampleIndex, name: sampleArtwork})
		if _, err := svc.InstallAppearance(ctx, "icons", "", "", b); err == nil {
			t.Fatal(name)
		}
	}
	for _, content := range []string{`<script/>`, `<foreignObject/>`, `<use href="https://invalid"/>`, `<rect onload="bad"/>`, `<style>@import "x";</style>`, `<circle fill="url(https://invalid)"/>`, `<animate/>`} {
		if staticIconSVG([]byte(strings.Replace(sampleArtwork, "</svg>", content+"</svg>", 1))) {
			t.Fatal(content)
		}
	}
	for _, font := range []string{"garbage", "wOF2" + strings.Repeat("\x00", 60), "OTTO" + strings.Repeat("X", 100)} {
		if _, err := svc.InstallAppearance(ctx, "font", "Name.ttf", "", []byte(font)); err == nil {
			t.Fatal("invalid font accepted")
		}
	}
	if _, err := svc.InstallAppearance(ctx, "", "", "https://invalid", nil); !errors.Is(err, ErrAppearanceInvalid) {
		t.Fatal(err)
	}
	if boot, err := svc.Bootstrap(ctx); err != nil || boot.Appearance != nil {
		t.Fatal(boot.Appearance, err)
	}
}

func TestDesktopAppearanceCatalog(t *testing.T) {
	seen := make(map[string]bool)
	for _, entry := range AppearanceCatalog() {
		u, err := url.Parse(entry.url)
		if err != nil || u.Scheme != "https" || (u.Host != "codeload.github.com" && u.Host != "raw.githubusercontent.com") ||
			len(entry.hash) != 64 || entry.Bytes <= 0 || entry.Bytes > IconPackLimit || entry.Kind == "font" && entry.Bytes > FontLimit ||
			seen[entry.ID] || entry.License == "" || entry.Name == "" {
			t.Fatal(entry.ID)
		}
		seen[entry.ID] = true
	}
	entry := AppearanceSource{Bytes: 3, hash: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"}
	if _, err := entry.verifiedBytes(strings.NewReader("abc")); err != nil {
		t.Fatal(err)
	}
	for _, body := range []string{"ab", "abd", "abcd"} {
		if _, err := entry.verifiedBytes(strings.NewReader(body)); !errors.Is(err, ErrAppearanceIntegrity) {
			t.Fatal(body, err)
		}
	}
}
