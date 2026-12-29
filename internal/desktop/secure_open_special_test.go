//go:build !windows

package desktop

import (
	"context"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

// soon fails if fn waits for something. The goroutine stays behind then.
func soon(t *testing.T, what string, fn func() error) error {
	t.Helper()
	done := make(chan error, 1)
	go func() { done <- fn() }()
	select {
	case err := <-done:
		return err
	case <-time.After(30 * time.Second):
		t.Fatalf("%s waits for another program", what)
		return nil
	}
}

func makePipe(t *testing.T, path string) {
	t.Helper()
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		t.Fatal(err)
	}
	if err := errors.Join(os.MkdirAll(filepath.Dir(path), 0o755), syscall.Mkfifo(path, 0o600)); err != nil {
		t.Fatal(err)
	}
}

func TestOpenFileNoFollowRefusesSpecialFiles(t *testing.T) {
	dir := t.TempDir()
	alone, held, socket := filepath.Join(dir, "alone"), filepath.Join(dir, "held"), filepath.Join(dir, "socket")
	makePipe(t, alone)
	makePipe(t, held)
	other, err := os.OpenFile(held, os.O_RDWR, 0) // reading and writing would work and never end
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close()
	if listener, err := net.Listen("unix", socket); err != nil {
		t.Logf("NOT CHECKED: a socket: %v", err)
		socket = alone
	} else {
		defer listener.Close()
	}
	for _, path := range []string{alone, held, socket, "/dev/zero"} {
		for _, flag := range []int{os.O_RDONLY, os.O_WRONLY | os.O_CREATE | os.O_TRUNC} {
			err := soon(t, path, func() error {
				file, err := openFileNoFollow(path, flag, 0o600)
				if err == nil {
					file.Close()
				}
				return err
			})
			if err == nil || !strings.Contains(err.Error(), "not a regular file") {
				t.Errorf("%s, flags %#x: %v", path, flag, err)
			}
		}
	}
	if folder, err := openFileNoFollow(dir, os.O_RDONLY, 0); err != nil {
		t.Errorf("a folder: %v", err)
	} else {
		folder.Close()
	}
}

// Whatever a program in the workspace puts in the place of a file, the desktop goes on.
func TestPipesInTheWorkspaceBlockNothing(t *testing.T) {
	svc := testAppProjectService(t)
	ctx := context.Background()
	workspace := svc.Config().WorkspaceDir
	write := func(name, content string) {
		t.Helper()
		path := filepath.Join(workspace, filepath.FromSlash(name))
		if err := errors.Join(os.MkdirAll(filepath.Dir(path), 0o755), os.RemoveAll(path), os.WriteFile(path, []byte(content), 0o644)); err != nil {
			t.Fatal(err)
		}
	}
	pipe := func(name string) {
		t.Helper()
		makePipe(t, filepath.Join(workspace, filepath.FromSlash(name)))
	}
	files := map[string]string{"Apps/list/index.html": "page", "Apps/list/app.js": "script",
		"Apps/list/manifest.json": `{"id":"list","name":"List","entry":"index.html"}`}
	restore := func() {
		t.Helper()
		for name, content := range files {
			write(name, content)
		}
	}
	publish := func() error {
		_, err := svc.PublishAppProject(ctx, "list", AppConsent{}, SourceUser)
		return err
	}
	changesWork := func(after string) {
		t.Helper()
		if err := soon(t, "a change of the desktop after "+after, func() error {
			return svc.WriteFile(ctx, "Documents/note.txt", after, SourceUser)
		}); err != nil {
			t.Fatal(err)
		}
	}

	restore()
	pipe("Apps/list/manifest.json")
	for what, fn := range map[string]func() error{
		"the review": func() error { _, err := svc.ReviewAppProject(ctx, "list"); return err }, "publishing": publish,
	} {
		var project *AppProjectError
		if err := soon(t, what, fn); !errors.As(err, &project) || project.Message != "manifest.json must be a normal file." {
			t.Errorf("%s with a pipe as manifest: %v", what, err)
		}
		changesWork(what)
	}

	// A pipe or a socket that belongs to a running program is not part of the page.
	restore()
	pipe("Apps/list/run/control")
	if err := soon(t, "publishing beside a pipe", publish); err != nil {
		t.Fatal(err)
	}

	for name, want := range map[string]string{
		"Apps/list/index.html": "unreadable_entry_file",
		"Apps/list/app.js":     "integrity_file_unreadable",
	} {
		restore()
		pipe(name)
		var reason string
		if err := soon(t, "the start of the desktop", func() error {
			svc.InvalidateApps()
			bootstrap, err := svc.Bootstrap(ctx)
			if err == nil {
				reason = testFindApp(t, bootstrap.InstalledApps, "list").HealthReason
			}
			return err
		}); err != nil || reason != want {
			t.Errorf("%s is a pipe: %q, %v, want %q", name, reason, err, want)
		}
	}
	restore()

	widget := Widget{ID: "clock", Title: "Clock", Entry: "clock.html"}
	pipe("Widgets/clock.html")
	if err := soon(t, "a new widget", func() error { return svc.UpsertWidget(ctx, widget, SourceUser) }); err == nil {
		t.Error("a pipe became a widget")
	}
	write("Widgets/clock.html", "clock")
	if err := svc.UpsertWidget(ctx, widget, SourceUser); err != nil {
		t.Fatal(err)
	}
	pipe("Widgets/clock.html")
	if err := soon(t, "the list of widgets", func() error {
		widgets, err := svc.ListAllWidgets(ctx)
		for _, listed := range widgets {
			if listed.ID == "clock" && listed.HealthReason != "unreadable_entry_file" {
				t.Errorf("health of the widget = %q", listed.HealthReason)
			}
		}
		return err
	}); err != nil {
		t.Fatal(err)
	}

	pipe("Documents/pipe.txt")
	for what, fn := range map[string]func() error{
		"ReadFile":        func() error { _, _, err := svc.ReadFile(ctx, "Documents/pipe.txt"); return err },
		"ReadFileBytes":   func() error { _, _, err := svc.ReadFileBytes(ctx, "Documents/pipe.txt"); return err },
		"OpenPreviewFile": func() error { _, _, _, err := svc.OpenPreviewFile(ctx, "Documents/pipe.txt"); return err },
		"saving over it": func() error {
			_, err := svc.WriteFileBytesConditional(ctx, "Documents/pipe.txt", []byte("x"), SourceUser, func(FileWriteState) error { return nil })
			return err
		},
	} {
		if err := soon(t, what, fn); err == nil || !strings.Contains(err.Error(), "not a regular file") {
			t.Errorf("%s: %v", what, err)
		}
		changesWork(what)
	}
}

// Anything can have the name of an archive.
func TestArchivesMustBeRegularFiles(t *testing.T) {
	svc := testAppProjectService(t)
	ctx := context.Background()
	folder := filepath.Join(svc.Config().WorkspaceDir, "Documents")
	makePipe(t, filepath.Join(folder, "pipe.zip"))
	names := []string{"pipe.zip"}
	for name, kind := range map[string]uint32{"socket.zip": syscall.S_IFSOCK, "device.tar.gz": syscall.S_IFCHR} {
		if err := syscall.Mknod(filepath.Join(folder, name), kind|0o600, 1<<8|5); err != nil {
			t.Logf("NOT CHECKED: %s: %v", name, err)
			continue
		}
		names = append(names, name)
	}
	for _, name := range names {
		for what, fn := range map[string]func() error{
			"listing":   func() error { _, err := svc.ListArchive(ctx, "Documents/"+name); return err },
			"unpacking": func() error { return svc.ExtractArchive(ctx, "Documents/"+name, "Documents/out", SourceUser) },
		} {
			t.Run(what+" "+name, func(t *testing.T) {
				if err := soon(t, what, fn); err == nil || err.Error() != "archive is not a regular file" {
					t.Error(err)
				}
			})
		}
	}
}

// swapForPipe replaces path by a pipe and back until the end of the test, as a program could
// do between a check and the open after it. It returns another name of the file.
func swapForPipe(t *testing.T, path string) string {
	t.Helper()
	aside := t.TempDir()
	file, pipe, next := filepath.Join(aside, "file"), filepath.Join(aside, "pipe"), filepath.Join(aside, "next")
	makePipe(t, pipe)
	put := func(source string) error {
		_ = os.Remove(next)
		return errors.Join(os.Link(source, next), os.Rename(next, path))
	}
	if err := errors.Join(os.WriteFile(file, []byte("content"), 0o600), os.MkdirAll(filepath.Dir(path), 0o755), put(pipe), put(file)); err != nil {
		t.Fatal(err)
	}
	stop, done := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(done)
		for {
			select {
			case <-stop:
				return
			default:
				_ = errors.Join(put(pipe), put(file))
			}
		}
	}()
	t.Cleanup(func() { close(stop); <-done })
	return file
}

func TestFilesSwappedForPipesBlockNothing(t *testing.T) {
	svc := testAppProjectService(t)
	ctx := context.Background()
	workspace := svc.Config().WorkspaceDir
	root, err := os.OpenRoot(workspace)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	const name = "Documents/swapped.txt"
	path := filepath.Join(workspace, "Documents", "swapped.txt")
	pinned, err := os.Open(swapForPipe(t, path))
	if err != nil {
		t.Fatal(err)
	}
	defer pinned.Close()

	for what, fn := range map[string]func() error{
		"packing": func() error { _, err := svc.collectArchiveSources(ctx, root, []string{name}, nil); return err },
		"saving over it": func() error {
			state, err := svc.streamFileState(ctx, root, name, path, 1<<20)
			if err == nil && !state.Exists {
				err = os.ErrNotExist
			}
			return err
		},
		"copying": func() error {
			defer root.Remove("Documents/copy.txt")
			return copyDesktopTree(ctx, root, name, "Documents/copy.txt", 0, &desktopCopyStats{})
		},
		"pinning": func() error {
			identity, err := pinWorkspaceIdentity(workspace, name)
			if err == nil {
				_ = identity.Close()
			}
			return err
		},
		"comparing": func() error {
			if !workspacePathHasIdentity(workspace, name, pinned) {
				return ErrFileUndoUnavailable
			}
			return nil
		},
		"moving": func() error {
			defer root.Remove("Documents/moved.txt")
			return moveDesktopPathRootNoReplace(ctx, workspace, path, filepath.Join(workspace, "Documents", "moved.txt"), pinned)
		},
	} {
		t.Run(what, func(t *testing.T) {
			_ = soon(t, what, func() error {
				// Both states must have been met, or the test proves nothing.
				worked, refused := 0, 0
				for end := time.Now().Add(300 * time.Millisecond); worked == 0 || refused == 0 || time.Now().Before(end); {
					if fn() == nil {
						worked++
					} else {
						refused++
					}
				}
				t.Logf("worked %d times, refused %d times", worked, refused)
				return nil
			})
		})
	}
}
