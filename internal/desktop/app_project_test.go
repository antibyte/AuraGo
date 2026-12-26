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
		published, err := svc.PublishAppProject(ctx, "list", AppConsent{Permissions: []string{"files:read"}}, SourceUser)
		if err != nil {
			t.Fatal(err)
		}
		if signed := slices.Sorted(maps.Keys(published.Manifest.Integrity.Hashes)); !slices.Equal(signed, slices.Sorted(slices.Values(files))) {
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

	refused := func(id, reason, want string) {
		t.Helper()
		_, err := svc.PublishAppProject(ctx, id, AppConsent{Permissions: []string{"files:read"}}, SourceUser)
		var project *AppProjectError
		if !errors.As(err, &project) || !strings.Contains(project.Message, want) || !strings.HasSuffix(project.Message, ".") {
			t.Fatalf("%s: %v, want %q", id, err, want)
		}
		if got := strings.TrimSpace(project.Reason + " " + project.Name); got != reason {
			t.Fatalf("%s: reason %q, want %q", id, got, reason)
		}
		if reason := health(); reason != "integrity_hash_mismatch" {
			t.Fatalf("a refusal has changed the app: %s", reason)
		}
	}
	for content, want := range map[string][2]string{
		`{`:             {"manifest_json", "is not valid"},
		`{"id":"list"}`: {"name_missing", "name is required"},
		`{"id":"other","name":"Other","entry":"index.html"}`:                                 {"id_differs list", "must be the name of the folder"},
		`{"id":"l","name":"List"}`:                                                           {"id_invalid", "invalid desktop app id"},
		`{"id":"list","name":"List","entry":"index.html","icon":"no such icon"}`:             {"icon_unknown", "is not valid"},
		`{"id":"list","name":"List"}`:                                                        {"entry_outside", "must be a relative file"},
		`{"id":"list","name":"List","entry":"../x"}`:                                         {"entry_outside", "must be a relative file"},
		`{"id":"list","name":"List","entry":"missing.html"}`:                                 {"entry_missing missing.html", "does not exist or is empty"},
		`{"id":"list","name":"List","entry":"empty.css"}`:                                    {"entry_missing empty.css", "does not exist or is empty"},
		`{"id":"list","name":"List","entry":"README.md"}`:                                    {"entry_missing README.md", "does not exist or is empty"},
		`{"id":"list","name":"List","entry":"index.html","permissions":["root"]}`:            {"permission_unknown root", "unsupported desktop permission"},
		`{"id":"list","name":"List","entry":"index.html","runtime":"` + wasBasRuntime + `"}`: {"runtime_unknown " + AuraDesktopRuntime, "must be " + AuraDesktopRuntime},
	} {
		write(appProjectManifest, content)
		refused("list", want[0], want[1])
	}
	// What only AuraGo may say about an app is not taken from the project.
	write(appProjectManifest, `{"id":"list","name":"List","entry":"index.html","builtin":true,"internal":true,"health":"ok",
		"metadata":{"store_app_id":"x"},"integrity":{"hashes":{"index.html":"sha256:0"}}}`)
	review, err := svc.PublishAppProject(ctx, "list", AppConsent{}, SourceUser)
	published := review.Manifest
	if err != nil || published.Builtin || published.Internal || published.Metadata != nil || len(published.Integrity.Hashes) != len(files) {
		t.Fatalf("published %+v, %v", published, err)
	}
	write("app.js", "changed again")
	if reason := health(); reason != "integrity_hash_mismatch" {
		t.Fatalf("health after a change = %s", reason)
	}
	write(appProjectManifest, manifest)
	write("big.bin", strings.Repeat("x", 1<<20+1))
	refused("list", "file_large big.bin", "larger than 1 MB")
	if err := os.Remove(filepath.Join(folder, "big.bin")); err != nil {
		t.Fatal(err)
	}
	refused("nothing", "folder_missing nothing", "There is no folder")
	refused("List", "id_invalid", "lowercase")
	refused("../list", "id_invalid", "lowercase")
	for _, id := range []string{"calculator", "wbapp-" + strings.Repeat("0", 32)} {
		if _, err := svc.PublishAppProject(ctx, id, AppConsent{}, SourceUser); !errors.Is(err, ErrAppExists) {
			t.Fatalf("%s: %v", id, err)
		}
		if err := svc.CheckNewAppProject(ctx, id); !errors.Is(err, ErrAppExists) {
			t.Fatalf("%s: %v", id, err)
		}
	}
	if _, err := svc.PublishAppProject(WithReadOnly(ctx), "list", AppConsent{}, SourceUser); !errors.Is(err, ErrReadOnlyContext) {
		t.Fatalf("a reader published: %v", err)
	}
	if err := svc.CheckNewAppProject(ctx, "free"); err != nil {
		t.Fatal(err)
	}
}

// Programs in the workspace can change the manifest. That must not give an app more than its
// user has agreed to.
func TestPublishAppProjectPermissions(t *testing.T) {
	svc := testAppProjectService(t)
	ctx := context.Background()
	folder := filepath.Join(svc.Config().WorkspaceDir, "Apps", "list")
	manifest := func(permissions string) {
		t.Helper()
		if err := errors.Join(os.MkdirAll(folder, 0o755), os.WriteFile(filepath.Join(folder, "index.html"), []byte("page"), 0o644),
			os.WriteFile(filepath.Join(folder, appProjectManifest), []byte(`{"id":"list","name":"List","entry":"index.html","permissions":[`+permissions+`]}`), 0o644)); err != nil {
			t.Fatal(err)
		}
	}
	for _, step := range []struct {
		manifest  string
		agreed    []string
		added     []string
		published bool // is there a version before this step
		refused   bool
	}{
		{`"files:read"`, nil, []string{"files:read"}, false, true},
		{`"files:read"`, []string{"files:write"}, []string{"files:read"}, false, true},
		{`"files:read"`, []string{"files:read"}, []string{"files:read"}, false, false},
		{`"files:read"`, nil, []string{}, true, false},
		{`"Files:Read ", "files:write", "notifications"`, []string{"files:read", "files:write"}, []string{"files:write", "notifications"}, true, true},
		{`"files:read", "files:write", "notifications"`, []string{"notifications", "files:write"}, []string{"files:write", "notifications"}, true, false},
		{``, nil, []string{}, true, false}, // fewer need no consent
		{`"files:write"`, nil, []string{"files:write"}, true, true},
	} {
		manifest(step.manifest)
		before, _, err := svc.findApp(ctx, "list")
		if err != nil {
			t.Fatal(err)
		}
		check := func(what string, review AppProjectReview) {
			t.Helper()
			if review.Published != step.published || !slices.Equal(review.PublishedPermissions, before.Permissions) || !slices.Equal(review.NewPermissions(), step.added) {
				t.Fatalf("%+v: %s = %+v, new %q", step, what, review, review.NewPermissions())
			}
		}
		review, err := svc.ReviewAppProject(ctx, "list")
		if err != nil {
			t.Fatal(err)
		}
		check("review", review)
		published, err := svc.PublishAppProject(ctx, "list", AppConsent{Permissions: step.agreed}, SourceUser)
		after, _, findErr := svc.findApp(ctx, "list")
		if findErr != nil {
			t.Fatal(findErr)
		}
		if step.refused {
			if !errors.Is(err, ErrAppPermissions) || !slices.Equal(after.Permissions, before.Permissions) || !after.UpdatedAt.Equal(before.UpdatedAt) {
				t.Fatalf("%+v: %v, the app may %q", step, err, after.Permissions)
			}
			continue
		}
		if err != nil || !slices.Equal(after.Permissions, review.Manifest.Permissions) {
			t.Fatalf("%+v: %v, the app may %q", step, err, after.Permissions)
		}
		check("publication", published)
	}
	if _, err := svc.ReviewAppProject(ctx, "calculator"); !errors.Is(err, ErrAppExists) {
		t.Fatalf("a built-in app: %v", err)
	}
}

// The question shows a name, and another program writes the manifest before the answer.
func TestPublishAppProjectSignsTheManifestThatWasSeen(t *testing.T) {
	svc := testAppProjectService(t)
	ctx := context.Background()
	folder := filepath.Join(svc.Config().WorkspaceDir, "Apps", "list")
	write := func(name, content string) {
		t.Helper()
		if err := errors.Join(os.MkdirAll(folder, 0o755), os.WriteFile(filepath.Join(folder, name), []byte(content), 0o644)); err != nil {
			t.Fatal(err)
		}
	}
	const manifest = `{"id":"list","name":"List","version":"1.0.0","entry":"index.html","permissions":["files:read"]}`
	write(appProjectManifest, manifest)
	write("index.html", "the page")
	write("other.html", "another page")
	review, err := svc.ReviewAppProject(ctx, "list")
	if err != nil {
		t.Fatal(err)
	}
	agreed := AppConsent{Permissions: review.NewPermissions(), Revision: review.Revision()}
	for _, change := range []string{`"name":"List"`, `"version":"1.0.0"`, `"entry":"index.html"`} {
		name, _, _ := strings.Cut(change, ":")
		write(appProjectManifest, strings.Replace(manifest, change, name+`:"other.html"`, 1))
		if _, err := svc.PublishAppProject(ctx, "list", agreed, SourceUser); !errors.Is(err, ErrAppManifest) {
			t.Errorf("another %s was signed: %v", name, err)
		}
	}
	if _, found, err := svc.findApp(ctx, "list"); found || err != nil {
		t.Errorf("the desktop has the app: %t, %v", found, err)
	}
	// What the page says and how the manifest is laid out may change: nobody has asked about that.
	write(appProjectManifest, strings.ReplaceAll(manifest, ",", ",\n  "))
	write("index.html", "the page, saved once more")
	if _, err := svc.PublishAppProject(ctx, "list", agreed, SourceUser); err != nil {
		t.Errorf("the manifest that was seen: %v", err)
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
	published, err := svc.PublishAppProject(context.Background(), "list", AppConsent{}, SourceUser)
	if err != nil || len(published.Manifest.Integrity.Hashes) != 1 {
		t.Fatalf("signed %v, %v", published.Manifest.Integrity, err)
	}
	if err := errors.Join(os.Rename(folder, folder+"-real"), os.Symlink(folder+"-real", folder)); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PublishAppProject(context.Background(), "list", AppConsent{}, SourceUser); err == nil {
		t.Fatal("a linked folder was published")
	}
}
