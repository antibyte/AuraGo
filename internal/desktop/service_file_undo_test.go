package desktop

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func TestMovePathReceiptUndoRedoAndOccupiedTarget(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	if err := svc.WriteFile(ctx, "Desktop/a.txt", "original", SourceUser); err != nil {
		t.Fatal(err)
	}
	path, receipt, err := svc.MovePathWithReceipt(ctx, "Desktop/a.txt", "Documents/a.txt", SourceUser, nil)
	if err != nil || path != "Documents/a.txt" || receipt == "" {
		t.Fatalf("move: path=%q receipt=%q err=%v", path, receipt, err)
	}
	root := svc.Config().WorkspaceDir
	if err := os.WriteFile(filepath.Join(root, "Desktop/a.txt"), []byte("occupied"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UndoFileMutation(ctx, receipt); err == nil {
		t.Fatal("undo replaced an occupied target")
	}
	if _, ok := svc.fileUndo[receipt]; !ok {
		t.Fatal("safe target conflict consumed receipt")
	}
	if err := os.Remove(filepath.Join(root, "Desktop/a.txt")); err != nil {
		t.Fatal(err)
	}
	undo, err := svc.UndoFileMutation(ctx, receipt)
	if err != nil || undo.From != "Documents/a.txt" || undo.Path != "Desktop/a.txt" || undo.UndoReceipt == "" {
		t.Fatalf("undo: %+v %v", undo, err)
	}
	data, err := os.ReadFile(filepath.Join(root, "Desktop/a.txt"))
	if err != nil || string(data) != "original" {
		t.Fatalf("undo data=%q err=%v", data, err)
	}
	redo, err := svc.UndoFileMutation(ctx, undo.UndoReceipt)
	if err != nil || redo.Path != "Documents/a.txt" || redo.UndoReceipt == "" {
		t.Fatalf("redo: %+v %v", redo, err)
	}
}

func TestFileUndoRejectsReplacementAndConsumesStaleReceipt(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	if err := svc.WriteFile(ctx, "Desktop/a.txt", "original", SourceUser); err != nil {
		t.Fatal(err)
	}
	_, receipt, err := svc.MovePathWithReceipt(ctx, "Desktop/a.txt", "Documents/a.txt", SourceUser, nil)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(svc.Config().WorkspaceDir, "Documents/a.txt")
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("replacement"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UndoFileMutation(ctx, receipt); !errors.Is(err, ErrFileUndoUnavailable) {
		t.Fatalf("replacement accepted: %v", err)
	}
	if _, ok := svc.fileUndo[receipt]; ok {
		t.Fatal("stale identity receipt was retained")
	}
	data, err := os.ReadFile(path)
	if err != nil || string(data) != "replacement" {
		t.Fatalf("replacement changed: %q %v", data, err)
	}
}

func TestMovePathReceiptKeepsAuthorizedOverwriteIrreversible(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	for path, content := range map[string]string{"Desktop/source.txt": "source", "Documents/target.txt": "target"} {
		if err := svc.WriteFile(ctx, path, content, SourceUser); err != nil {
			t.Fatal(err)
		}
	}
	allowReplace := func(current FileWriteState) error {
		if !current.Exists {
			return errors.New("expected existing target")
		}
		return nil
	}
	path, receipt, err := svc.MovePathWithReceipt(ctx, "Desktop/source.txt", "Documents/target.txt", SourceUser, allowReplace)
	if err != nil || path != "Documents/target.txt" || receipt != "" {
		t.Fatalf("replace returned receipt: path=%q receipt=%q err=%v", path, receipt, err)
	}
	data, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, path))
	if err != nil || string(data) != "source" {
		t.Fatalf("replacement content=%q err=%v", data, err)
	}
}

func TestMovePathReceiptPreservesLegacySymlinkMoveWithoutReceipt(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	root := svc.Config().WorkspaceDir
	source := filepath.Join(root, "Desktop", "link")
	if err := os.Symlink("missing-target", source); err != nil {
		if runtime.GOOS == "windows" {
			t.Skipf("creating a symlink requires Windows Developer Mode or privilege: %v", err)
		}
		t.Fatal(err)
	}
	path, receipt, err := svc.MovePathWithReceipt(ctx, "Desktop/link", "Documents/link", SourceUser, nil)
	if err != nil || path != "Documents/link" || receipt != "" {
		t.Fatalf("move symlink: path=%q receipt=%q err=%v", path, receipt, err)
	}
	info, err := os.Lstat(filepath.Join(root, filepath.FromSlash(path)))
	if err != nil || info.Mode()&os.ModeSymlink == 0 {
		t.Fatalf("moved entry is not a symlink: %v %v", info, err)
	}
	target, err := os.Readlink(filepath.Join(root, filepath.FromSlash(path)))
	if err != nil || !strings.EqualFold(target, "missing-target") {
		t.Fatalf("symlink target changed: %q %v", target, err)
	}
}

func TestFileUndoRetainsReceiptWhileReadonlyAndClosesOnExpiry(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	if err := svc.WriteFile(ctx, "Desktop/a.txt", "original", SourceUser); err != nil {
		t.Fatal(err)
	}
	_, receipt, err := svc.MovePathWithReceipt(ctx, "Desktop/a.txt", "Documents/a.txt", SourceUser, nil)
	if err != nil {
		t.Fatal(err)
	}
	svc.SetReadOnly(true)
	if _, err := svc.UndoFileMutation(ctx, receipt); err == nil {
		t.Fatal("read-only undo succeeded")
	}
	if _, ok := svc.fileUndo[receipt]; !ok {
		t.Fatal("read-only check consumed a retryable receipt")
	}
	svc.SetReadOnly(false)

	svc.fileUndoMu.Lock()
	identity := svc.fileUndo[receipt].identity
	svc.fileUndo[receipt].expiresAt = time.Now().Add(-time.Second)
	svc.pruneFileUndoReceiptsLocked(time.Now())
	svc.fileUndoMu.Unlock()
	if _, err := svc.UndoFileMutation(ctx, receipt); !errors.Is(err, ErrFileUndoUnavailable) {
		t.Fatalf("expired receipt: %v", err)
	}
	if _, err := identity.Stat(); err == nil {
		t.Fatal("expired receipt identity handle was not closed")
	}
}

func TestChildReceiptSurvivesParentRename(t *testing.T) {
	ctx := t.Context()
	svc := testService(t)
	const parent = "Documents/parent"
	if err := svc.WriteFile(ctx, parent+"/one", "original", SourceUser); err != nil {
		t.Fatal(err)
	}
	_, child, err := svc.MovePathWithReceipt(ctx, parent+"/one", parent+"/two", SourceUser, nil)
	if err != nil || child == "" {
		t.Fatalf("rename child: %v", err)
	}
	if runtime.GOOS == "windows" {
		// Simulate another application holding a different item open during the first attempt.
		other := filepath.Join(svc.Config().WorkspaceDir, parent, "external")
		file, err := os.Create(other)
		if err != nil {
			t.Fatal(err)
		}
		_, _, err = svc.MovePathWithReceipt(ctx, parent, "Documents/renamed", SourceUser, nil)
		_ = file.Close()
		if err == nil {
			t.Fatal("moved parent despite external open file")
		}
	}
	_, folder, err := svc.MovePathWithReceipt(ctx, parent, "Documents/renamed", SourceUser, nil)
	if err != nil || folder == "" {
		t.Fatalf("rename parent: %v", err)
	}
	if _, err := svc.UndoFileMutation(ctx, folder); err != nil {
		t.Fatalf("restore parent: %v", err)
	}
	if _, err := svc.UndoFileMutation(ctx, child); err != nil {
		t.Fatalf("restore child: %v", err)
	}
	if data, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, parent, "one")); err != nil || string(data) != "original" {
		t.Fatalf("lost original: %q, %v", data, err)
	}
}

func TestParentUndoNeverReattachesReplacedChild(t *testing.T) {
	ctx := t.Context()
	svc := testService(t)
	if err := svc.WriteFile(ctx, "Documents/old/a", "first", SourceUser); err != nil {
		t.Fatal(err)
	}
	_, child, err := svc.MovePathWithReceipt(ctx, "Documents/old/a", "Documents/old/b", SourceUser, nil)
	if err != nil || child == "" {
		t.Fatalf("rename child: %v", err)
	}
	_, parent, err := svc.MovePathWithReceipt(ctx, "Documents/old", "Documents/new", SourceUser, nil)
	if err != nil || parent == "" {
		t.Fatalf("rename parent: %v", err)
	}
	root := svc.Config().WorkspaceDir
	path := filepath.Join(root, "Documents/new/b")
	if err := os.Rename(path, path+".kept"); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("second"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UndoFileMutation(ctx, parent); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UndoFileMutation(ctx, child); !errors.Is(err, ErrFileUndoUnavailable) {
		t.Fatalf("replacement accepted: %v", err)
	}
	for name, want := range map[string]string{"b": "second", "b.kept": "first"} {
		if data, err := os.ReadFile(filepath.Join(root, "Documents/old", name)); err != nil || string(data) != want {
			t.Fatalf("unexpected %s after stale undo: %q, %v", name, data, err)
		}
	}
}

func TestTrashReceiptProtectsRestoredContents(t *testing.T) {
	ctx := context.Background()
	for _, change := range []string{"folder", "nested file", "upload", "move", "copy", "transfer", "archive folder", "round trip", "parent round trip", "plain restore", "undo into folder", "unrelated", "failed"} {
		t.Run(change, func(t *testing.T) {
			svc := testService(t)
			const parent = "Documents/Group/Restored"
			if err := svc.CreateDirectory(ctx, parent+"/nested", SourceUser); err != nil {
				t.Fatal(err)
			}
			var previous string
			if change == "undo into folder" {
				if err := svc.WriteFile(ctx, parent+"/nested/back.txt", "keep", SourceUser); err != nil {
					t.Fatal(err)
				}
				_, token, err := svc.MovePathWithReceipt(ctx, parent+"/nested/back.txt", "Documents/away", SourceUser, nil)
				if err != nil || token == "" {
					t.Fatalf("move out: %q, %v", token, err)
				}
				previous = token
			}
			moves, err := svc.TrashPathsWithReceipts(ctx, []string{parent}, false, nil)
			if err != nil || len(moves) != 1 {
				t.Fatalf("trash: %+v %v", moves, err)
			}
			var undo FileUndoMove
			if change == "plain restore" {
				undo.Path, undo.UndoReceipt, err = svc.MovePathWithReceipt(ctx, moves[0].Path, parent, SourceUser, nil)
			} else {
				undo, err = svc.UndoFileMutation(ctx, moves[0].UndoReceipt)
			}
			if err != nil || undo.Path != parent || undo.UndoReceipt == "" {
				t.Fatalf("restore: %+v %v", undo, err)
			}
			var added string
			switch change {
			case "folder", "plain restore":
				added = parent + "/new"
				err = svc.CreateDirectory(ctx, added, SourceUser)
			case "nested file":
				added = parent + "/nested/new.txt"
				err = svc.WriteFile(ctx, added, "keep", SourceUser)
			case "upload":
				added = parent + "/nested/upload.txt"
				_, err = svc.WriteFileStreamConditional(ctx, added, strings.NewReader("keep"), 64, SourceUser, nil)
			case "move", "copy":
				added = parent + "/nested/more.txt"
				const src = "Documents/source.txt"
				if err := svc.WriteFile(ctx, src, "keep", SourceUser); err != nil {
					t.Fatal(err)
				}
				if change == "move" {
					_, _, err = svc.MovePathWithReceipt(ctx, src, added, SourceUser, nil)
				} else {
					err = svc.CopyPath(ctx, src, added, SourceUser)
				}
			case "transfer":
				added = parent + "/nested/upload"
				err = svc.CreateStorageDirectory(ctx, added)
			case "archive folder":
				added = parent + "/nested/empty"
				writeTestZip(t, svc, "Documents/empty.zip", map[string][]byte{"empty/": nil})
				err = svc.ExtractArchive(ctx, "Documents/empty.zip", parent+"/nested", SourceUser)
			case "round trip", "parent round trip":
				const tmp = "Documents/Staging"
				from, file := parent, tmp+"/new.txt"
				if change == "parent round trip" {
					from, file = "Documents/Group", tmp+"/Restored/new.txt"
				}
				if err := svc.MovePath(ctx, from, tmp, SourceUser); err != nil {
					t.Fatal(err)
				}
				if err := svc.WriteFile(ctx, file, "keep", SourceUser); err != nil {
					t.Fatal(err)
				}
				added = parent + "/new.txt"
				err = svc.MovePath(ctx, tmp, from, SourceUser)
			case "undo into folder":
				added = parent + "/nested/back.txt"
				_, err = svc.UndoFileMutation(ctx, previous)
			case "unrelated":
				err = svc.CreateDirectory(ctx, parent+"-other/new", SourceUser)
			case "failed":
				if err := svc.CreateDirectory(WithReadOnly(ctx), parent+"/denied", SourceUser); !errors.Is(err, ErrReadOnlyContext) {
					t.Fatalf("read-only change: %v", err)
				}
			}
			if err != nil {
				t.Fatal(err)
			}
			redo, err := svc.UndoFileMutation(ctx, undo.UndoReceipt)
			if added == "" {
				if err != nil || redo.Path != moves[0].Path {
					t.Fatalf("valid redo: %+v %v", redo, err)
				}
				return
			}
			if !errors.Is(err, ErrFileUndoUnavailable) {
				t.Fatalf("stale redo moved changed folder: %+v %v", redo, err)
			}
			if _, err := os.Stat(filepath.Join(svc.Config().WorkspaceDir, added)); err != nil {
				t.Fatalf("new content lost: %v", err)
			}
		})
	}
}

func TestTrashReceiptRestoresNotesOnlyThroughTrashService(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	if err := svc.WriteFile(ctx, "Documents/Notes/work/a.md", "note", SourceUser); err != nil {
		t.Fatal(err)
	}
	moves, err := svc.TrashPathsWithReceipts(ctx, []string{"Documents/Notes/work/a.md"}, false, nil)
	if err != nil || len(moves) != 1 || moves[0].UndoReceipt == "" {
		t.Fatalf("trash: %+v %v", moves, err)
	}
	if !strings.HasPrefix(moves[0].Path, NotesTrashDirectory+"/") {
		t.Fatalf("note left protected Trash namespace: %s", moves[0].Path)
	}
	result, err := svc.UndoFileMutation(ctx, moves[0].UndoReceipt)
	if err != nil || result.Path != "Documents/Notes/work/a.md" || result.UndoReceipt == "" {
		t.Fatalf("undo note: %+v %v", result, err)
	}
	if _, err := os.Stat(filepath.Join(svc.Config().WorkspaceDir, "Documents/Notes/work/a.md")); err != nil {
		t.Fatal(err)
	}
	if err := svc.MovePath(ctx, result.Path, moves[0].Path, SourceUser); err == nil {
		t.Fatal("generic move bypassed Notes Trash service")
	}
}

func TestFileUndoBatchCapacityIsReservedBeforeMutation(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	paths := make([]string, fileUndoReceiptCapacity+1)
	for index := range paths {
		paths[index] = filepath.ToSlash(filepath.Join("Desktop", "item-"+string(rune('a'+index%26))+"-"+string(rune('A'+index/26))+".txt"))
		if err := svc.WriteFile(ctx, paths[index], "x", SourceUser); err != nil {
			t.Fatal(err)
		}
	}
	moves, err := svc.TrashPathsWithReceipts(ctx, paths, false, nil)
	if !errors.Is(err, ErrFileUndoLimit) || len(moves) != 0 {
		t.Fatalf("oversized batch moved items: moves=%d err=%v", len(moves), err)
	}
	for _, path := range paths {
		if _, err := os.Stat(filepath.Join(svc.Config().WorkspaceDir, filepath.FromSlash(path))); err != nil {
			t.Fatalf("preflight moved %s: %v", path, err)
		}
	}
}

func TestFailedReceiptMoveDoesNotEvictExistingHistory(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	root := svc.Config().WorkspaceDir
	if err := svc.WriteFile(ctx, "Desktop/pin.txt", "pinned", SourceUser); err != nil {
		t.Fatal(err)
	}
	if err := svc.WriteFile(ctx, "Desktop/source.txt", "source", SourceUser); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	svc.fileUndoMu.Lock()
	for index := 0; index < fileUndoReceiptCapacity; index++ {
		identity, err := pinWorkspaceIdentity(root, "Desktop/pin.txt")
		if err != nil {
			svc.fileUndoMu.Unlock()
			t.Fatal(err)
		}
		token := fmt.Sprintf("preexisting-%d", index)
		svc.registerFileUndoReceiptLocked(token, &fileUndoReceipt{
			from: "Desktop/pin.txt", path: "Desktop/pin.txt", identity: identity,
			expiresAt: now.Add(fileUndoReceiptTTL), createdAt: now.Add(time.Duration(index) * time.Nanosecond),
		})
	}
	svc.fileUndoMu.Unlock()
	moveCtx, cancel := context.WithCancel(ctx)
	cancel()
	if _, _, err := svc.MovePathWithReceipt(moveCtx, "Desktop/source.txt", "Documents/source.txt", SourceUser, nil); err == nil {
		t.Fatal("cancelled move unexpectedly succeeded")
	}
	svc.fileUndoMu.Lock()
	defer svc.fileUndoMu.Unlock()
	if len(svc.fileUndo) != fileUndoReceiptCapacity {
		t.Fatalf("failed move changed receipt count: %d", len(svc.fileUndo))
	}
	for index := 0; index < fileUndoReceiptCapacity; index++ {
		if svc.fileUndo[fmt.Sprintf("preexisting-%d", index)] == nil {
			t.Fatalf("failed move evicted preexisting receipt %d", index)
		}
	}
}

func TestCloseDoesNotHoldServiceLockWhileDrainingUndoStore(t *testing.T) {
	svc := testService(t)
	desktopMutationMu.Lock()
	svc.fileUndoMu.Lock()
	closed := make(chan error, 1)
	go func() { closed <- svc.Close() }()
	desktopMutationMu.Unlock()

	configDone := make(chan struct{})
	go func() {
		defer close(configDone)
		_ = svc.Config()
	}()
	select {
	case <-configDone:
		// Config remains available while Close waits on the receipt-store lock.
	case <-time.After(2 * time.Second):
		svc.fileUndoMu.Unlock()
		<-closed
		t.Fatal("Close held Service.mu while waiting for fileUndoMu")
	}
	svc.fileUndoMu.Unlock()
	select {
	case <-closed:
	case <-time.After(2 * time.Second):
		t.Fatal("Close did not finish after receipt store was released")
	}
}

func TestReceiptMoveCannotMutateDuringClose(t *testing.T) {
	ctx := context.Background()
	svc := testService(t)
	if err := svc.WriteFile(ctx, "Desktop/source.txt", "content", SourceUser); err != nil {
		t.Fatal(err)
	}
	svc.mu.Lock()
	closeStarted := make(chan struct{})
	closeResult := make(chan error, 1)
	go func() {
		close(closeStarted)
		closeResult <- svc.Close()
	}()
	<-closeStarted
	deadline := time.Now().Add(2 * time.Second)
	closeOwnsMutationLock := false
	for time.Now().Before(deadline) {
		if desktopMutationMu.TryLock() {
			desktopMutationMu.Unlock()
			runtime.Gosched()
			continue
		}
		closeOwnsMutationLock = true
		break
	}
	if !closeOwnsMutationLock {
		svc.mu.Unlock()
		<-closeResult
		t.Fatal("Close did not acquire desktopMutationMu before its service lock")
	}
	moveResult := make(chan error, 1)
	go func() {
		_, _, err := svc.MovePathWithReceipt(ctx, "Desktop/source.txt", "Documents/source.txt", SourceUser, nil)
		moveResult <- err
	}()
	svc.mu.Unlock()
	<-closeResult
	if err := <-moveResult; err == nil {
		t.Fatal("queued move ran after service close")
	}
	root := svc.Config().WorkspaceDir
	if _, err := os.Stat(filepath.Join(root, "Desktop/source.txt")); err != nil {
		t.Fatalf("source changed after Close: %v", err)
	}
	if _, err := os.Stat(filepath.Join(root, "Documents/source.txt")); !os.IsNotExist(err) {
		t.Fatalf("destination was mutated after Close: %v", err)
	}
}

func TestRenameDesktopPathNoReplacePreservesCollision(t *testing.T) {
	if runtime.GOOS != "linux" && runtime.GOOS != "darwin" && runtime.GOOS != "windows" {
		t.Skip("native atomic no-replace rename is unsupported on this platform")
	}

	ctx := context.Background()
	svc := testService(t)
	if err := svc.WriteFile(ctx, "Desktop/source.txt", "source bytes", SourceUser); err != nil {
		t.Fatal(err)
	}
	if err := svc.WriteFile(ctx, "Documents/target.txt", "target bytes", SourceUser); err != nil {
		t.Fatal(err)
	}

	workspace := svc.Config().WorkspaceDir
	root, err := os.OpenRoot(workspace)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()

	identity, err := pinWorkspaceIdentity(workspace, "Desktop/source.txt")
	if err != nil {
		t.Fatal(err)
	}
	defer identity.Close()

	type fileSnapshot struct {
		info os.FileInfo
		data string
	}
	snapshot := func(path string) fileSnapshot {
		t.Helper()
		file, err := root.Open(path)
		if err != nil {
			t.Fatalf("open %s: %v", path, err)
		}
		info, err := file.Stat()
		if err != nil {
			_ = file.Close()
			t.Fatalf("stat %s: %v", path, err)
		}
		_ = file.Close()
		data, err := root.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		return fileSnapshot{info: info, data: string(data)}
	}

	const sourcePath = "Desktop/source.txt"
	const targetPath = "Documents/target.txt"
	sourceBefore := snapshot(sourcePath)
	targetBefore := snapshot(targetPath)
	err = renameDesktopPathNoReplace(root, sourcePath, targetPath, identity)
	if !errors.Is(err, fs.ErrExist) {
		t.Fatalf("collision error = %v, want fs.ErrExist", err)
	}
	sourceAfter := snapshot(sourcePath)
	targetAfter := snapshot(targetPath)
	if !os.SameFile(sourceBefore.info, sourceAfter.info) || sourceAfter.data != sourceBefore.data {
		t.Fatalf("source changed after collision: before=%q after=%q", sourceBefore.data, sourceAfter.data)
	}
	if !os.SameFile(targetBefore.info, targetAfter.info) || targetAfter.data != targetBefore.data {
		t.Fatalf("target changed after collision: before=%q after=%q", targetBefore.data, targetAfter.data)
	}
}
