package desktop

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"aurago/internal/fileutil"
)

type desktopStreamZeroReader struct{}

func (desktopStreamZeroReader) Read(p []byte) (int, error) {
	clear(p)
	return len(p), nil
}

func TestDesktopFileStreamLargeConditionalPublication(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	const size = 51 << 20
	entry, err := svc.WriteFileStreamConditional(ctx, "Documents/Video Studio/clip.mp4", io.LimitReader(desktopStreamZeroReader{}, size), size, SourceUser, nil)
	if err != nil || entry.Size != size {
		t.Fatalf("streamed file: size=%d err=%v", entry.Size, err)
	}
	if _, err := svc.WriteFileStreamConditional(ctx, entry.Path, strings.NewReader("replacement"), size, SourceUser, nil); err == nil {
		t.Fatal("create-only write replaced an existing video")
	}
	_, err = svc.WriteFileStreamConditional(ctx, entry.Path, strings.NewReader("replacement"), size, SourceUser, func(state FileWriteState) error {
		if !state.Exists || len(state.Version) != 66 || state.Data != nil {
			t.Fatalf("stream precondition buffered data or lost version: %+v", state.Entry)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	content, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, filepath.FromSlash(entry.Path)))
	if err != nil || string(content) != "replacement" {
		t.Fatalf("published content: %q %v", content, err)
	}
}

func TestDesktopFileStreamFailuresPreserveDestination(t *testing.T) {
	for _, scenario := range []string{"oversize", "cancel", "revoked", "readonly", "stale"} {
		t.Run(scenario, func(t *testing.T) {
			svc := testService(t)
			ctx := context.Background()
			const target = "Documents/video.mp4"
			if err := svc.WriteFile(ctx, target, "original", SourceUser); err != nil {
				t.Fatal(err)
			}
			limit := int64(1024)
			check := FileWritePrecondition(func(state FileWriteState) error {
				if state.Version != NoteVersion([]byte("original")) {
					t.Fatal("wrong content version")
				}
				return nil
			})
			switch scenario {
			case "oversize":
				limit = 3
			case "cancel":
				var cancel context.CancelFunc
				ctx, cancel = context.WithCancel(ctx)
				cancel()
			case "revoked":
				ctx = fileutil.WithPublicationGate(ctx, func(func() error) error { return context.Canceled })
			case "readonly":
				svc.SetReadOnly(true)
			case "stale":
				check = func(FileWriteState) error { return errors.New("conflict") }
			}
			if _, err := svc.WriteFileStreamConditional(ctx, target, strings.NewReader("replacement"), limit, SourceUser, check); err == nil {
				t.Fatal("expected rejection")
			}
			content, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, target))
			if err != nil || string(content) != "original" {
				t.Fatalf("lost original: %q %v", content, err)
			}
			matches, _ := filepath.Glob(filepath.Join(svc.Config().WorkspaceDir, "Documents", ".aurago-write-*"))
			if len(matches) != 0 {
				t.Fatalf("leaked staging files: %v", matches)
			}
		})
	}
}

func TestDesktopFileStreamProtectsNewParentsBeforePublication(t *testing.T) {
	for _, create := range []bool{false, true} {
		svc := testService(t)
		ctx := t.Context()
		const dir = "Documents/transfer"
		if err := svc.CreateDirectory(ctx, dir, SourceUser); err != nil {
			t.Fatal(err)
		}
		moves, err := svc.TrashPathsWithReceipts(ctx, []string{dir}, false, nil)
		if err != nil {
			t.Fatal(err)
		}
		restored, err := svc.UndoFileMutation(ctx, moves[0].UndoReceipt)
		if err != nil {
			t.Fatal(err)
		}
		target := dir
		if create {
			target += "/empty/child"
		}
		reader, writer := io.Pipe()
		done := make(chan error, 1)
		go func() {
			_, err := svc.WriteFileStreamConditional(ctx, target+"/file.bin", reader, 100, SourceUser, nil)
			_ = reader.CloseWithError(err)
			done <- err
		}()
		if _, err := io.WriteString(writer, "payload"); err != nil {
			t.Fatal(err)
		}
		if create {
			if _, err := svc.UndoFileMutation(ctx, restored.UndoReceipt); !errors.Is(err, ErrFileUndoUnavailable) {
				t.Errorf("redo during upload: %v", err)
			}
		}
		_ = writer.CloseWithError(context.Canceled)
		if err := <-done; !errors.Is(err, context.Canceled) {
			t.Fatalf("abort: %v", err)
		}
		files, err := os.ReadDir(filepath.Join(svc.Config().WorkspaceDir, target))
		if err != nil || len(files) != 0 {
			t.Fatalf("staging directory after abort: %v, %v", files, err)
		}
		if !create {
			if _, err := svc.UndoFileMutation(ctx, restored.UndoReceipt); err != nil {
				t.Fatalf("aborted write changed existing folder history: %v", err)
			}
		}
	}
}

func TestDesktopFileStreamMovedFolderCleansStaging(t *testing.T) {
	svc := testService(t)
	ctx := t.Context()
	const dir = "Documents/transfer"
	if err := svc.CreateDirectory(ctx, dir, SourceUser); err != nil {
		t.Fatal(err)
	}
	reader, writer := io.Pipe()
	defer writer.Close()
	done := make(chan error, 1)
	go func() {
		_, err := svc.WriteFileStreamConditional(WithRequiredDirectory(ctx, dir), dir+"/file.bin", reader, 100, SourceUser, nil)
		_ = reader.CloseWithError(err)
		done <- err
	}()
	// The first read proves staging has started, and EOF still blocks publication.
	if _, err := io.WriteString(writer, "payload"); err != nil {
		t.Fatal(err)
	}
	if err := svc.MovePath(ctx, dir, dir+"-moved", SourceUser); err != nil {
		_ = writer.CloseWithError(context.Canceled)
		if writeErr := <-done; runtime.GOOS != "windows" || !errors.Is(err, os.ErrPermission) || !errors.Is(writeErr, context.Canceled) {
			t.Fatalf("moving folder during stream: %v, abort: %v", err, writeErr)
		}
		// Windows can lock the folder until the writer closes its handle.
		t.Log("Windows blocked the move, checking abort cleanup and retry")
		if err := svc.MovePath(ctx, dir, dir+"-moved", SourceUser); err != nil {
			t.Fatal(err)
		}
	} else {
		_ = writer.Close()
		if err := <-done; err == nil {
			t.Fatal("published despite a moved folder")
		}
	}
	path := filepath.Join(svc.Config().WorkspaceDir, dir)
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("recreated original folder: %v", err)
	}
	if files, err := os.ReadDir(path + "-moved"); err != nil || len(files) != 0 {
		t.Fatalf("left a file in the moved directory: %v, %v", files, err)
	}
}

func TestDesktopFileStreamProtectedPaths(t *testing.T) {
	svc := testService(t)
	for _, path := range []string{"../escaped.mp4", "Documents/Notes/test.md", "Trash/Notes/test.md", "Widgets/test.html"} {
		if _, err := svc.WriteFileStreamConditional(context.Background(), path, strings.NewReader("data"), 10, SourceAgent, nil); err == nil {
			t.Errorf("allowed protected path %q", path)
		}
	}
}
