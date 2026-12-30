package desktop

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"testing"
	"time"

	"golang.org/x/image/font/gofont/goregular"
)

func TestDesktopAppearanceLegacyAppIDs(t *testing.T) {
	ctx := t.Context()
	old := testService(t)
	cfg := old.Config()
	// A v5 registry could already contain both short names and our first fallback.
	tx, err := old.getDB().BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	for _, id := range []string{"icons", "fonts", "aurago-icons"} {
		app := AppManifest{ID: id, Name: "Project " + id, Entry: "index.html", Icon: "apps"}
		if err := registerApp(ctx, tx, &app, time.Now()); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.ExecContext(ctx, `DROP TABLE desktop_appearance; UPDATE desktop_meta SET value='5' WHERE key='schema_version'`); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if err := old.Close(); err != nil {
		t.Fatal(err)
	}

	svc := testServiceWithConfig(t, cfg)
	boot, err := svc.Bootstrap(ctx)
	if err != nil {
		t.Fatal(err)
	}
	files := map[string]string{"index.html": "<html><body>Project</body></html>"}
	aliases := map[string]string{"icons": "aurago-icons-2", "fonts": "aurago-fonts"}
	for id, alias := range aliases {
		if app := testFindApp(t, boot.BuiltinApps, alias); app.Entry != "builtin://"+id || !app.Builtin {
			t.Fatal(app)
		}
		user, ok, err := svc.findApp(ctx, id)
		if err != nil || !ok || user.Builtin || user.Name != "Project "+id {
			t.Fatal(user, err)
		}
		if err := svc.InstallApp(ctx, user, files, SourceUser); err != nil {
			t.Fatal(err)
		}
		root, err := svc.openAppProject(id)
		if err != nil {
			t.Fatal(err)
		}
		root.Close()
		user.ID = alias
		if err := svc.InstallApp(ctx, user, files, SourceUser); !errors.Is(err, ErrAppExists) {
			t.Fatalf("overwriting the launcher returned %v", err)
		}
		if err := svc.SetAppIcon(ctx, id, "papirus:folder", nil); err != nil {
			t.Fatal(err)
		}
		if err := svc.SetAppIcon(ctx, alias, "tela:calculator", nil); err != nil {
			t.Fatal(err)
		}
		if err := svc.AddDesktopAppShortcut(ctx, alias, SourceUser); err != nil {
			t.Fatal(err)
		}
		if err := svc.DeleteApp(ctx, alias, SourceUser); err == nil {
			t.Fatal("removed a built-in launcher")
		}
		if err := svc.DeleteApp(ctx, id, SourceUser); err != nil {
			t.Fatal(err)
		}
	}
	if err := svc.Close(); err != nil {
		t.Fatal(err)
	}
	boot, err = testServiceWithConfig(t, cfg).Bootstrap(ctx)
	if err != nil || boot.Appearance == nil {
		t.Fatal(err)
	}
	for id, alias := range aliases {
		testFindApp(t, boot.BuiltinApps, alias)
		if boot.Appearance.AppIcons[id] != "" || boot.Appearance.AppIcons[alias] != "tela:calculator" {
			t.Fatal(boot.Appearance.AppIcons)
		}
		pinned := false
		for _, shortcut := range boot.Shortcuts {
			if shortcut.TargetType == ShortcutTargetApp && shortcut.TargetID == alias {
				pinned = true
			}
		}
		if !pinned {
			t.Errorf("lost %q shortcut", alias)
		}
	}
}

func TestDesktopAppearanceCatalogMatchesLocalContent(t *testing.T) {
	// No network URL. Re-selecting the same bytes must work offline.
	saved := appearanceCatalog
	t.Cleanup(func() { appearanceCatalog = saved })
	source := AppearanceSource{ID: "goregular", Kind: "font", Name: "Go Regular", Bytes: len(goregular.TTF),
		hash: fmt.Sprintf("%x", sha256.Sum256(goregular.TTF))}
	appearanceCatalog = []AppearanceSource{source}
	svc := testService(t)
	ctx := t.Context()
	uploaded, err := svc.InstallAppearance(ctx, "font", "Renamed.ttf", "", goregular.TTF)
	if err != nil || uploaded.Catalog != source.ID || uploaded.ID != source.packID() {
		t.Fatal(uploaded, err)
	}
	// Existing v6 imports without a catalog field must be recognized as well.
	uploaded.Catalog = ""
	data, err := json.Marshal(uploaded)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.getDB().ExecContext(ctx, `UPDATE desktop_appearance SET data=? WHERE pack=? AND item='info'`, data, uploaded.ID); err != nil {
		t.Fatal(err)
	}
	again, err := svc.InstallAppearance(ctx, "", "", source.ID, nil)
	if err != nil || again.ID != uploaded.ID || again.Catalog != source.ID {
		t.Fatal(again, err)
	}
	lib, err := svc.appearanceLibrary(ctx)
	if err != nil || lib == nil || len(lib.Packs) != 1 || lib.Packs[0].Catalog != source.ID {
		t.Fatal(lib, err)
	}
}

func TestDesktopAppearanceLargeBitmapOrder(t *testing.T) {
	bitmap := func(size int) string {
		var buf bytes.Buffer
		if err := png.Encode(&buf, image.NewGray(image.Rect(0, 0, size, size))); err != nil {
			t.Fatal(err)
		}
		return buf.String()
	}
	for _, order := range []string{"tiny,large", "large,tiny"} {
		raw := appearanceZip(t, map[string]string{
			"index.theme": "[Icon Theme]\nName=HiDPI\nDirectories=" + order +
				"\n[tiny]\nType=Fixed\nSize=16\n[large]\nType=Scalable\nSize=512\nMinSize=32\nMaxSize=512\n",
			"tiny/folder.png": bitmap(16), "large/folder.png": bitmap(512),
			"large/folder.svg": `<svg xmlns="http://www.w3.org/2000/svg"/>`,
			"large/editor.png": "broken",
			"large/editor.svg": `<svg xmlns="http://www.w3.org/2000/svg"/>`,
		})
		files := make(map[string][]byte)
		var pack AppearancePack
		if err := parseIconPack(t.Context(), raw, "", &pack, files); err != nil {
			t.Fatal(err)
		}
		var index linuxIconIndex
		if err := json.Unmarshal(files["index"], &index); err != nil {
			t.Fatal(err)
		}
		icons := index.Icons["folder"]
		if len(icons) != 2 || icons[0].Directory != 0 || icons[1].Directory != 1 {
			t.Fatalf("%s lost a variant or changed directory priority: %+v", order, icons)
		}
		if got := index.Icons["editor"]; len(got) != 1 || !staticIconSVG(files[got[0].File]) {
			t.Fatalf("%s lost SVG fallback after corrupt PNG: %+v", order, got)
		}
		cfg, err := png.DecodeConfig(bytes.NewReader(files[pack.Preview]))
		if err != nil || cfg.Width != 512 {
			t.Fatalf("%s uses %dpx for a 48px preview: %v", order, cfg.Width, err)
		}
	}
}
