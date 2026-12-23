package desktop

import (
	"context"
	"errors"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func testAppProjectService(t *testing.T) *Service {
	t.Helper()
	dir := t.TempDir()
	return testServiceWithConfig(t, Config{Enabled: true, AllowGeneratedApps: true, MaxFileSizeMB: 1,
		WorkspaceDir: filepath.Join(dir, "desktop"), DBPath: filepath.Join(dir, "desktop.db")})
}

func TestPublishAppProject(t *testing.T) {
	svc := testAppProjectService(t)
	ctx := context.Background()
	folder := filepath.Join(svc.Config().WorkspaceDir, "Apps", "list")
	write := func(name, content string) {
		t.Helper()
		path := filepath.Join(folder, filepath.FromSlash(name))
		if err := errors.Join(os.MkdirAll(filepath.Dir(path), 0o755), os.WriteFile(path, []byte(content), 0o644)); err != nil {
			t.Fatal(err)
		}
	}
	const manifest = `{"id":"list","name":"List","entry":"index.html","icon":"check-square","permissions":["files:read"]}`
	files := []string{"index.html", "app.js", "img/a.png", "empty.css"}
	for _, name := range files {
		write(name, name)
	}
	write("empty.css", "")
	for _, name := range []string{"README.md", ".gitignore", ".git/config", "test/app.test.js", "node_modules/x/index.js", "package.json", "Makefile"} {
		write(name, "not part of the page")
	}
	write(appProjectManifest, manifest)
	if err := svc.CheckNewAppProject(ctx, "list"); !errors.Is(err, ErrAppExists) {
		t.Fatalf("a folder is in the way: %v", err)
	}

	health := func() string {
		t.Helper()
		svc.InvalidateApps()
		bootstrap, err := svc.Bootstrap(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return testFindApp(t, bootstrap.InstalledApps, "list").HealthReason
	}
	for range 2 { // new, then again
		published, err := svc.PublishAppProject(ctx, "list", SourceUser)
		if err != nil {
			t.Fatal(err)
		}
		if signed := slices.Sorted(maps.Keys(published.Integrity.Hashes)); !slices.Equal(signed, slices.Sorted(slices.Values(files))) {
			t.Fatalf("signed files = %q", signed)
		}
		if reason := health(); reason != "" {
			t.Fatalf("health = %s", reason)
		}
	}
	for name, want := range map[string]bool{"index.html": true, "empty.css": true, "README.md": false, ".git/config": false, appProjectManifest: false} {
		if ok, _, err := svc.VerifyGeneratedAssetIntegrity(ctx, "Apps/list/"+name); err != nil || ok != want {
			t.Errorf("the desktop serves %s: %v, %v", name, ok, err)
		}
	}
	write("app.js", "changed")
	if reason := health(); reason != "integrity_hash_mismatch" {
		t.Fatalf("health after a change = %s", reason)
	}

	refused := func(id, want string) {
		t.Helper()
		_, err := svc.PublishAppProject(ctx, id, SourceUser)
		var project *AppProjectError
		if !errors.As(err, &project) || !strings.Contains(project.Message, want) || !strings.HasSuffix(project.Message, ".") {
			t.Fatalf("%s: %v, want %q", id, err, want)
		}
		if reason := health(); reason != "integrity_hash_mismatch" {
			t.Fatalf("a refusal has changed the app: %s", reason)
		}
	}
	for content, want := range map[string]string{
		`{`:             "is not valid",
		`{"id":"list"}`: "name is required",
		`{"id":"other","name":"Other","entry":"index.html"}`:                                 "must be the name of the folder",
		`{"id":"list","name":"List"}`:                                                        "must be a relative file",
		`{"id":"list","name":"List","entry":"../x"}`:                                         "must be a relative file",
		`{"id":"list","name":"List","entry":"missing.html"}`:                                 "does not exist or is empty",
		`{"id":"list","name":"List","entry":"empty.css"}`:                                    "does not exist or is empty",
		`{"id":"list","name":"List","entry":"README.md"}`:                                    "does not exist or is empty",
		`{"id":"list","name":"List","entry":"index.html","permissions":["root"]}`:            "unsupported desktop permission",
		`{"id":"list","name":"List","entry":"index.html","runtime":"` + wasBasRuntime + `"}`: "must be " + AuraDesktopRuntime,
	} {
		write(appProjectManifest, content)
		refused("list", want)
	}
	// What only AuraGo may say about an app is not taken from the project.
	write(appProjectManifest, `{"id":"list","name":"List","entry":"index.html","builtin":true,"internal":true,"health":"ok",
		"metadata":{"store_app_id":"x"},"integrity":{"hashes":{"index.html":"sha256:0"}}}`)
	published, err := svc.PublishAppProject(ctx, "list", SourceUser)
	if err != nil || published.Builtin || published.Internal || published.Metadata != nil || len(published.Integrity.Hashes) != len(files) {
		t.Fatalf("published %+v, %v", published, err)
	}
	write("app.js", "changed again")
	if reason := health(); reason != "integrity_hash_mismatch" {
		t.Fatalf("health after a change = %s", reason)
	}
	write(appProjectManifest, manifest)
	write("big.bin", strings.Repeat("x", 1<<20+1))
	refused("list", "larger than 1 MB")
	if err := os.Remove(filepath.Join(folder, "big.bin")); err != nil {
		t.Fatal(err)
	}
	refused("nothing", "There is no folder")
	refused("List", "lowercase")
	refused("../list", "lowercase")
	for _, id := range []string{"calculator", "wbapp-" + strings.Repeat("0", 32)} {
		if _, err := svc.PublishAppProject(ctx, id, SourceUser); !errors.Is(err, ErrAppExists) {
			t.Fatalf("%s: %v", id, err)
		}
		if err := svc.CheckNewAppProject(ctx, id); !errors.Is(err, ErrAppExists) {
			t.Fatalf("%s: %v", id, err)
		}
	}
	if _, err := svc.PublishAppProject(WithReadOnly(ctx), "list", SourceUser); !errors.Is(err, ErrReadOnlyContext) {
		t.Fatalf("a reader published: %v", err)
	}
	if err := svc.CheckNewAppProject(ctx, "free"); err != nil {
		t.Fatal(err)
	}
}

func TestPublishAppProjectSignsNoLinks(t *testing.T) {
	svc := testAppProjectService(t)
	folder := filepath.Join(svc.Config().WorkspaceDir, "Apps", "list")
	outside := filepath.Join(t.TempDir(), "secret.txt")
	if err := errors.Join(os.MkdirAll(folder, 0o755), os.WriteFile(outside, []byte("secret"), 0o600),
		os.WriteFile(filepath.Join(folder, "index.html"), []byte("page"), 0o644),
		os.WriteFile(filepath.Join(folder, appProjectManifest), []byte(`{"id":"list","name":"List","entry":"index.html"}`), 0o644)); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(folder, "secret.txt")); err != nil {
		t.Skipf("NOT CHECKED: this system makes no links: %v", err)
	}
	published, err := svc.PublishAppProject(context.Background(), "list", SourceUser)
	if err != nil || len(published.Integrity.Hashes) != 1 {
		t.Fatalf("signed %v, %v", published.Integrity, err)
	}
	if err := errors.Join(os.Rename(folder, folder+"-real"), os.Symlink(folder+"-real", folder)); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublishAppProject(context.Background(), "list", SourceUser); err == nil {
		t.Fatal("a linked folder was published")
	}
}
