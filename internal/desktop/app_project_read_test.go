package desktop

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// testAppProject has a project "list" with the files of the map in its folder.
func testAppProject(t *testing.T, files map[string]string) (*Service, string) {
	t.Helper()
	svc := testAppProjectService(t)
	folder := filepath.Join(svc.Config().WorkspaceDir, "Apps", "list")
	writeAppFiles(t, folder, map[string]string{"index.html": "page", appProjectManifest: `{"id":"list","name":"List","entry":"index.html"}`})
	writeAppFiles(t, folder, files)
	return svc, folder
}

func writeAppFiles(t *testing.T, folder string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		path := filepath.Join(folder, filepath.FromSlash(name))
		if err := errors.Join(os.MkdirAll(filepath.Dir(path), 0o755), os.WriteFile(path, []byte(content), 0o644)); err != nil {
			t.Fatal(err)
		}
	}
}

// allocated returns how much memory fn asks for.
func allocated(fn func()) uint64 {
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	fn()
	runtime.ReadMemStats(&after)
	return after.TotalAlloc - before.TotalAlloc
}

func wantAppProjectError(t *testing.T, err error, want string) {
	t.Helper()
	var project *AppProjectError
	if !errors.As(err, &project) || !strings.Contains(project.Message, want) || !strings.HasSuffix(project.Message, ".") {
		t.Fatalf("got %v, want %q", err, want)
	}
}

func TestAppProjectManifestSize(t *testing.T) {
	svc, folder := testAppProject(t, nil)
	ctx := context.Background()
	manifest := `{"id":"list","name":"List","entry":"index.html"}`
	full := manifest + strings.Repeat(" ", appProjectManifestBytes-len(manifest))
	writeAppFiles(t, folder, map[string]string{appProjectManifest: full})
	if _, err := svc.ReviewAppProject(ctx, "list"); err != nil {
		t.Fatalf("a manifest at the limit: %v", err)
	}
	writeAppFiles(t, folder, map[string]string{appProjectManifest: full + " "})
	_, err := svc.ReviewAppProject(ctx, "list")
	wantAppProjectError(t, err, "manifest.json is larger than 64 KB")

	if err := os.Truncate(filepath.Join(folder, appProjectManifest), 64<<20); err != nil {
		t.Fatal(err)
	}
	memory := allocated(func() {
		if _, err := svc.ReviewAppProject(ctx, "list"); err == nil {
			t.Error("a huge manifest was accepted")
		}
		if _, err := svc.PublishAppProject(ctx, "list", AppConsent{}, SourceUser); err == nil {
			t.Error("a huge manifest was published")
		}
	})
	if memory > 8<<20 {
		t.Errorf("a manifest of 64 MB took %d MB of memory", memory>>20)
	}
}

func TestAppProjectLimits(t *testing.T) {
	svc, _ := testAppProject(t, map[string]string{"img/a.png": "12345", "README.md": "not part of the page", "node_modules/x/y/z.js": "x"})
	root, err := svc.openAppProject("list")
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	ctx := context.Background()
	// index.html has 4 bytes, img/a.png 5; the folder has five entries, and img one more.
	fits := appProjectLimits{fileBytes: 5, bytes: 9, files: 2, entries: 6}
	if hashes, err := hashAppPage(ctx, root, fits); err != nil || len(hashes) != 2 {
		t.Fatalf("at the limits: %v, %v", hashes, err)
	}
	for want, change := range map[string]func(*appProjectLimits){
		"img/a.png is larger than":  func(l *appProjectLimits) { l.fileBytes-- },
		"more than 2 files or 0 MB": func(l *appProjectLimits) { l.bytes-- },
		"more than 1 files":         func(l *appProjectLimits) { l.files-- },
		"more than 5 entries":       func(l *appProjectLimits) { l.entries-- },
	} {
		limits := fits
		change(&limits)
		_, err := hashAppPage(ctx, root, limits)
		wantAppProjectError(t, err, want)
	}
	stopped, stop := context.WithCancel(ctx)
	stop()
	if _, err := hashAppPage(stopped, root, fits); !errors.Is(err, context.Canceled) {
		t.Fatalf("a stopped request: %v", err)
	}
}

// Programs decide how long it takes to read a project, so nobody else may wait for that.
func TestPublishAppProjectReadsWithoutTheLock(t *testing.T) {
	svc, folder := testAppProject(t, map[string]string{"big.bin": strings.Repeat("x", 1<<20+1)})
	publish := func(want string) {
		t.Helper()
		done := make(chan error, 1)
		go func() {
			_, err := svc.PublishAppProject(context.Background(), "list", AppConsent{}, SourceUser)
			done <- err
		}()
		select {
		case err := <-done:
			wantAppProjectError(t, err, want)
		case <-time.After(time.Minute):
			t.Fatal("the files are read under the lock of the desktop")
		}
	}
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	publish("big.bin is larger than 1 MB")
	writeAppFiles(t, folder, map[string]string{appProjectManifest: "{"})
	publish("manifest.json is not valid")
}

// What is signed is what was read, and only for the version that the consent was compared with.
func TestPublishAppProjectKeepsNewerVersion(t *testing.T) {
	svc, folder := testAppProject(t, nil)
	ctx := context.Background()
	registered := func() (AppManifest, bool) {
		t.Helper()
		app, found, err := svc.findApp(ctx, "list")
		if err != nil {
			t.Fatal(err)
		}
		return app, found
	}
	read := func() appProject {
		t.Helper()
		project, err := svc.readAppProject(ctx, "list", AppConsent{Permissions: []string{"files:read"}})
		if err != nil {
			t.Fatal(err)
		}
		return project
	}

	first := read()
	writeAppFiles(t, folder, map[string]string{"index.html": "changed after reading"})
	if _, err := svc.registerAppProject(ctx, first, SourceUser); err != nil {
		t.Fatal(err)
	}
	if app, _ := registered(); app.Integrity.Hashes["index.html"] != first.hashes["index.html"] {
		t.Fatal("the signature is not for the file that was read")
	}
	if ok, reason, err := svc.VerifyGeneratedAssetIntegrity(ctx, "Apps/list/index.html"); ok || err != nil {
		t.Fatalf("the desktop serves a page that was not read: %q, %v", reason, err)
	}

	old := read()
	writeAppFiles(t, folder, map[string]string{appProjectManifest: `{"id":"list","name":"List","entry":"index.html","permissions":["files:read"]}`})
	if _, err := svc.PublishAppProject(ctx, "list", AppConsent{Permissions: []string{"files:read"}}, SourceUser); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.registerAppProject(ctx, old, SourceUser); !errors.Is(err, errAppRegistered) {
		t.Fatalf("an older publication came last: %v", err)
	}
	if app, _ := registered(); len(app.Permissions) != 1 {
		t.Fatalf("permissions = %q", app.Permissions)
	}

	old = read()
	if err := svc.DeleteApp(ctx, "list", SourceUser); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.registerAppProject(ctx, old, SourceUser); !errors.Is(err, errAppRegistered) {
		t.Fatalf("a deleted app came back: %v", err)
	}
	if _, found := registered(); found {
		t.Fatal("a deleted app is registered")
	}
}

func TestAppProjectStaysInItsFolder(t *testing.T) {
	svc, folder := testAppProject(t, map[string]string{"img/a.png": "image"})
	outside := t.TempDir()
	writeAppFiles(t, outside, map[string]string{"a.png": "secret", "list/index.html": "secret", "list/" + appProjectManifest: `{"id":"list","name":"Other","entry":"index.html"}`})
	if err := os.Symlink(outside, filepath.Join(folder, "link")); err != nil {
		t.Skipf("NOT CHECKED: this system makes no links: %v", err)
	}
	ctx := context.Background()
	want, err := svc.readAppProject(ctx, "list", AppConsent{})
	if err != nil || len(want.hashes) != 2 {
		t.Fatalf("signs %v, %v", want.hashes, err)
	}

	root, err := svc.openAppProject("list")
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	apps := filepath.Dir(folder)
	if err := errors.Join(os.Rename(apps, apps+"-old"), os.Symlink(outside, apps)); err != nil {
		t.Fatal(err)
	}
	manifest, err := readAppManifest(root, "list")
	if err != nil || manifest.Name != "List" {
		t.Fatalf("manifest of a swapped folder: %q, %v", manifest.Name, err)
	}
	hashes, err := hashAppPage(ctx, root, appProjectMax)
	if err != nil || hashes["index.html"] != want.hashes["index.html"] {
		t.Fatalf("hashes of a swapped folder: %v, %v", hashes, err)
	}
	if _, err := svc.openAppProject("list"); err == nil {
		t.Fatal("a link was opened as the folder of the app")
	}

	// The same inside the folder, after its list was read.
	inside := filepath.Join(apps+"-old", "list")
	if err := errors.Join(os.RemoveAll(filepath.Join(inside, "img")), os.Symlink(outside, filepath.Join(inside, "img")),
		os.Symlink("index.html", filepath.Join(inside, "same.html"))); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"img/a.png", "same.html"} {
		if file, err := openInRoot(root, name, false); err == nil {
			file.Close()
			t.Errorf("%s was opened through a link", name)
		}
	}
	if file, err := openInRoot(root, "img", true); err == nil {
		file.Close()
		t.Error("a link was opened as a folder")
	}
}

// A published app whose file was replaced by a huge one costs neither memory nor much time.
func TestIntegrityOfHugeFiles(t *testing.T) {
	svc, folder := testAppProject(t, map[string]string{"app.js": "script"})
	ctx := context.Background()
	if _, err := svc.PublishAppProject(ctx, "list", AppConsent{}, SourceUser); err != nil {
		t.Fatal(err)
	}
	verify := func(file, want string) {
		t.Helper()
		var reason string
		var err error
		memory := allocated(func() { _, reason, err = svc.VerifyGeneratedAssetIntegrity(ctx, "Apps/list/"+file) })
		if err != nil || reason != want || memory > 8<<20 {
			t.Errorf("%s: %q, %v with %d MB of memory, want %q", file, reason, err, memory>>20, want)
		}
	}
	verify("app.js", "")
	for _, size := range []int64{32 << 20, appProjectMax.bytes + 1} {
		if err := os.Truncate(filepath.Join(folder, "app.js"), size); err != nil {
			t.Fatal(err)
		}
		verify("app.js", "integrity_hash_mismatch")
		verify("index.html", "") // only the requested file counts
	}
}

// A file too big to be read at once is served whole while it is the signed one, and not after a change.
func TestSignedBigFile(t *testing.T) {
	dir := t.TempDir()
	svc := testServiceWithConfig(t, Config{Enabled: true, AllowGeneratedApps: true, MaxFileSizeMB: 50,
		WorkspaceDir: filepath.Join(dir, "desktop"), DBPath: filepath.Join(dir, "desktop.db")})
	ctx := context.Background()
	folder := filepath.Join(svc.Config().WorkspaceDir, "Apps", "films")
	film := strings.Repeat("film", integrityReadAtOnce/4+1)
	writeAppFiles(t, folder, map[string]string{"index.html": "page", "film.bin": film, appProjectManifest: `{"id":"films","name":"Films","entry":"index.html"}`})
	if _, err := svc.PublishAppProject(ctx, "films", AppConsent{}, SourceUser); err != nil {
		t.Fatal(err)
	}
	read := func() ([]byte, string) {
		t.Helper()
		signed, err := svc.OpenSignedApp(ctx, "Apps/films/film.bin")
		if err != nil || signed == nil {
			t.Fatalf("the file does not belong to a signed app: %v", err)
		}
		data, _, reason := signed.Read()
		return data, reason
	}
	if data, reason := read(); reason != "" || string(data) != film {
		t.Fatalf("the signed file has %d bytes, %q", len(data), reason)
	}
	writeAppFiles(t, folder, map[string]string{"film.bin": strings.Replace(film, "film", "fake", 1)})
	if data, reason := read(); reason != "integrity_hash_mismatch" || data != nil {
		t.Fatalf("the changed file has %d bytes, %q", len(data), reason)
	}
}

// The limits must not reach the normal files of the desktop.
func TestDesktopFilesUpToTheirLimit(t *testing.T) {
	svc := testAppProjectService(t) // 1 MB
	ctx := context.Background()
	path := filepath.Join(svc.Config().WorkspaceDir, "Documents", "big.txt")
	full := bytes.Repeat([]byte("x"), 1<<20)
	if err := errors.Join(os.MkdirAll(filepath.Dir(path), 0o755), os.WriteFile(path, full, 0o600)); err != nil {
		t.Fatal(err)
	}
	seen := -1
	save := func() error {
		_, err := svc.WriteFileBytesConditional(ctx, "Documents/big.txt", full, SourceUser, func(state FileWriteState) error {
			seen = len(state.Data)
			return nil
		})
		return err
	}
	if err := save(); err != nil || seen != len(full) {
		t.Fatalf("saving a full file: %v, saw %d bytes", err, seen)
	}
	if text, _, err := svc.ReadFile(ctx, "Documents/big.txt"); err != nil || len(text) != len(full) {
		t.Fatalf("ReadFile: %d bytes, %v", len(text), err)
	}
	if data, _, err := svc.ReadFileBytes(ctx, "Documents/big.txt"); err != nil || !bytes.Equal(data, full) {
		t.Fatalf("ReadFileBytes: %d bytes, %v", len(data), err)
	}
	if err := os.WriteFile(path, append(full, 'x'), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := save(); err == nil || !strings.Contains(err.Error(), "desktop file exceeds max size") {
		t.Fatalf("saving over a file that is too large: %v", err)
	}
}

type endlessReader struct{ read int64 }

func (r *endlessReader) Read(p []byte) (int, error) {
	r.read += int64(len(p))
	return len(p), nil
}

func TestFileLimitReader(t *testing.T) {
	endless := &endlessReader{}
	if data, err := io.ReadAll(&fileLimitReader{endless, 1000}); !errors.Is(err, errFileTooLarge) || len(data) != 1000 || endless.read != 1001 {
		t.Errorf("a file that grows without end: %d bytes of %d, %v", len(data), endless.read, err)
	}
	for size, want := range map[int]error{0: nil, 999: nil, 1000: nil, 1001: errFileTooLarge} {
		if _, n, err := hashFile(strings.NewReader(strings.Repeat("x", size)), 1000); !errors.Is(err, want) || n != int64(min(size, 1000)) {
			t.Errorf("%d bytes: %d, %v", size, n, err)
		}
	}
}

func TestSecureWorkspaceFileHasText(t *testing.T) {
	path := filepath.Join(t.TempDir(), "page.html")
	for _, content := range []string{"", " \n\t\r", string([]rune{0xa0, 0x2003, 0x85}), string([]rune{0xa0, 'x'}), "x", "\xff", string(rune(0xfeff)), strings.Repeat(" ", 10000) + "x"} {
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		if got, err := secureWorkspaceFileHasText(path, 20000); err != nil || got != (strings.TrimSpace(content) != "") {
			t.Errorf("%.20q: %v, %v", content, got, err)
		}
	}
}
