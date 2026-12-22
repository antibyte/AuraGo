package desktop

import (
	"context"
	"errors"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

// recordingObserver compares what a change does with what it was told.
type recordingObserver struct {
	t        *testing.T
	seen     []Mutation
	atBegin  []map[string]string // the workspace when each change was announced
	finished int
}

func (o *recordingObserver) BeginMutation(_ context.Context, m Mutation) func() {
	o.t.Helper()
	if desktopMutationMu.TryLock() {
		desktopMutationMu.Unlock()
		o.t.Errorf("%s of %s is announced without the lock", m.Kind, m.Path)
	}
	if (m.Root == nil) != m.Media {
		o.t.Errorf("%s of %s: root %v, media %v", m.Kind, m.Path, m.Root, m.Media)
	}
	o.seen = append(o.seen, m)
	if m.Root != nil {
		o.atBegin = append(o.atBegin, desktopTree(o.t, m.Root.Name()))
	}
	return func() {
		o.finished++
		if m.Root != nil {
			if _, err := m.Root.Lstat("."); err != nil {
				o.t.Errorf("the folder is closed before %s of %s has ended: %v", m.Kind, m.Path, err)
			}
		}
	}
}

// desktopTree maps every path below root to its type and content.
func desktopTree(t *testing.T, root string) map[string]string {
	t.Helper()
	tree := map[string]string{}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		rel = filepath.ToSlash(rel)
		switch {
		case strings.HasPrefix(entry.Name(), ".aurago-"): // staged beside its target before the change
		case entry.IsDir():
			tree[rel] = "folder"
		case entry.Type()&fs.ModeSymlink != 0:
			target, err := os.Readlink(path)
			tree[rel] = "link " + target
			return err
		default:
			data, err := os.ReadFile(path)
			tree[rel] = "file " + string(data)
			return err
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return tree
}

// covers reports whether a change of path belongs to the mutation: it is one of its paths,
// lies below one, or is a folder that had to be created for it.
func (m Mutation) covers(path string) bool {
	for _, own := range []string{m.Path, m.NewPath} {
		if own != "" && (path == own || strings.HasPrefix(path, own+"/") || strings.HasPrefix(own, path+"/")) {
			return true
		}
	}
	return false
}

// Every way to change files of the workspace announces all of them before the first one
// changes, and does nothing at all for a caller that may only read.
func TestMutationObserverSeesEveryChange(t *testing.T) {
	setup := context.Background()
	must := func(t *testing.T, err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	write := func(t *testing.T, s *Service, paths ...string) {
		t.Helper()
		for _, path := range paths {
			must(t, s.WriteFile(setup, path, "content of "+path, SourceUser))
		}
	}
	always := func(current FileWriteState) error { return nil }
	var receipt, version string
	pet := map[string][]byte{"pet.json": []byte(`{"displayName":"Owl","spritesheetPath":"sheet.webp"}`), "sheet.webp": []byte("sheet")}
	app := AppManifest{ID: "notes-lite", Name: "Notes Lite", Entry: "index.html"}

	for _, tc := range []struct {
		name    string
		prepare func(t *testing.T, s *Service)
		change  func(ctx context.Context, s *Service) error
		kinds   []MutationKind
	}{
		{"write", func(t *testing.T, s *Service) { write(t, s, "a.txt") },
			func(ctx context.Context, s *Service) error { return s.WriteFile(ctx, "a.txt", "new", SourceAgent) },
			[]MutationKind{MutationWrite}},
		{"write into new folders", nil,
			func(ctx context.Context, s *Service) error {
				return s.WriteFileBytes(ctx, "one/two/a.bin", []byte{0, 1}, SourceAgent)
			}, []MutationKind{MutationWrite}},
		{"stream", func(t *testing.T, s *Service) { write(t, s, "a.txt") },
			func(ctx context.Context, s *Service) error {
				_, err := s.WriteFileStreamConditional(ctx, "a.txt", strings.NewReader("stream"), 100, SourceAgent, always)
				return err
			}, []MutationKind{MutationCreateDir, MutationWrite}},
		{"stream into new folders", nil,
			func(ctx context.Context, s *Service) error {
				_, err := s.WriteFileStreamConditional(ctx, "one/two/a.txt", strings.NewReader("stream"), 100, SourceAgent, nil)
				return err
			}, []MutationKind{MutationCreateDir, MutationWrite}},
		{"create folder", nil,
			func(ctx context.Context, s *Service) error { return s.CreateDirectory(ctx, "one/two", SourceAgent) },
			[]MutationKind{MutationCreateDir}},
		{"create transfer folder", nil,
			func(ctx context.Context, s *Service) error { return s.CreateStorageDirectory(ctx, "one") },
			[]MutationKind{MutationCreateDir}},
		{"move", func(t *testing.T, s *Service) { write(t, s, "src/a.txt", "src/deep/b.txt") },
			func(ctx context.Context, s *Service) error { return s.MovePath(ctx, "src", "lib/new", SourceAgent) },
			[]MutationKind{MutationMove}},
		{"move onto a file", func(t *testing.T, s *Service) { write(t, s, "a.txt", "b.txt") },
			func(ctx context.Context, s *Service) error {
				return s.MovePathTo(ctx, "a.txt", "b.txt", SourceAgent, always)
			}, []MutationKind{MutationMove}},
		{"move with receipt", func(t *testing.T, s *Service) { write(t, s, "a.txt") },
			func(ctx context.Context, s *Service) error {
				_, _, err := s.MovePathWithReceipt(ctx, "a.txt", "sub/b.txt", SourceAgent, nil)
				return err
			}, []MutationKind{MutationMove}},
		{"undo a move", func(t *testing.T, s *Service) {
			write(t, s, "a.txt")
			var err error
			_, receipt, err = s.MovePathWithReceipt(setup, "a.txt", "sub/b.txt", SourceUser, nil)
			must(t, err)
		}, func(ctx context.Context, s *Service) error { _, err := s.UndoFileMutation(ctx, receipt); return err },
			[]MutationKind{MutationMove}},
		{"copy", func(t *testing.T, s *Service) { write(t, s, "src/a.txt", "src/deep/b.txt") },
			func(ctx context.Context, s *Service) error { return s.CopyPath(ctx, "src", "lib/new", SourceAgent) },
			[]MutationKind{MutationCopy}},
		{"copy onto a file", func(t *testing.T, s *Service) { write(t, s, "a.txt", "b.txt") },
			func(ctx context.Context, s *Service) error {
				return s.CopyPathConditional(ctx, "a.txt", "b.txt", SourceAgent, always)
			}, []MutationKind{MutationCopy}},
		{"delete", func(t *testing.T, s *Service) { write(t, s, "src/a.txt", "src/deep/b.txt") },
			func(ctx context.Context, s *Service) error { return s.DeletePath(ctx, "src", SourceAgent) },
			[]MutationKind{MutationDelete}},
		{"delete a transferred file", func(t *testing.T, s *Service) {
			write(t, s, "a.txt")
			var err error
			_, version, err = s.StatStoragePath(setup, "a.txt", 100)
			must(t, err)
		}, func(ctx context.Context, s *Service) error {
			return s.RemoveStorageSource(ctx, "a.txt", version, false)
		},
			[]MutationKind{MutationDelete}},
		{"trash", func(t *testing.T, s *Service) { write(t, s, "a.txt", "src/b.txt") },
			func(ctx context.Context, s *Service) error {
				_, err := s.TrashPaths(ctx, []string{"a.txt", "src"}, false, nil)
				return err
			}, []MutationKind{MutationMove, MutationMove}},
		{"trash with receipts", func(t *testing.T, s *Service) { write(t, s, "a.txt", "src/b.txt") },
			func(ctx context.Context, s *Service) error {
				_, err := s.TrashPathsWithReceipts(ctx, []string{"a.txt", "src"}, false, nil)
				return err
			}, []MutationKind{MutationMove, MutationMove}},
		{"undo trash", func(t *testing.T, s *Service) {
			write(t, s, "a.txt")
			moves, err := s.TrashPathsWithReceipts(setup, []string{"a.txt"}, false, nil)
			must(t, err)
			receipt = moves[0].UndoReceipt
		}, func(ctx context.Context, s *Service) error { _, err := s.UndoFileMutation(ctx, receipt); return err },
			[]MutationKind{MutationMove}},
		{"create archive", func(t *testing.T, s *Service) { write(t, s, "src/a.txt") },
			func(ctx context.Context, s *Service) error {
				return s.CreateArchive(ctx, []string{"src"}, "out/src.zip", SourceAgent)
			}, []MutationKind{MutationWrite}},
		{"extract archive", func(t *testing.T, s *Service) {
			write(t, s, "src/a.txt")
			must(t, s.CreateDirectory(setup, "src/empty", SourceUser))
			must(t, s.CreateArchive(setup, []string{"src"}, "src.zip", SourceUser))
		}, func(ctx context.Context, s *Service) error {
			return s.ExtractArchive(ctx, "src.zip", "out", SourceAgent)
		},
			nil}, // one per entry
		{"install app", nil,
			func(ctx context.Context, s *Service) error {
				return s.InstallApp(ctx, app, map[string]string{"index.html": "<p>one"}, SourceAgent)
			}, []MutationKind{MutationReplace}},
		{"update app", func(t *testing.T, s *Service) {
			must(t, s.InstallApp(setup, app, map[string]string{"index.html": "<p>one", "old.js": "1"}, SourceUser))
		}, func(ctx context.Context, s *Service) error {
			return s.InstallApp(ctx, app, map[string]string{"index.html": "<p>two"}, SourceAgent)
		}, []MutationKind{MutationReplace}},
		{"delete app", func(t *testing.T, s *Service) {
			must(t, s.InstallApp(setup, app, map[string]string{"index.html": "<p>one"}, SourceUser))
		}, func(ctx context.Context, s *Service) error { return s.DeleteApp(ctx, app.ID, SourceAgent) },
			[]MutationKind{MutationDelete}},
		{"install WasBas app", nil,
			func(ctx context.Context, s *Service) error {
				_, err := s.InstallWasBasApp(ctx, "Clock", WasBasInstallation{}, []byte(`{"version":1}`))
				return err
			}, []MutationKind{MutationReplace, MutationCreateDir, MutationCreateDir}},
		{"install pet", nil,
			func(ctx context.Context, s *Service) error { return s.InstallPet(ctx, "owl", pet) },
			[]MutationKind{MutationReplace}},
		{"delete pet", func(t *testing.T, s *Service) { must(t, s.InstallPet(setup, "owl", pet)) },
			func(ctx context.Context, s *Service) error { return s.DeletePet(ctx, "owl") },
			[]MutationKind{MutationDelete}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := testService(t)
			workspace := s.Config().WorkspaceDir
			if tc.prepare != nil {
				tc.prepare(t, s)
			}
			before := desktopTree(t, workspace)

			observer := &recordingObserver{t: t}
			if err := tc.change(WithReadOnly(WithMutationObserver(setup, observer)), s); !errors.Is(err, ErrReadOnlyContext) {
				t.Fatalf("a caller that may only read got %v", err)
			}
			if now := desktopTree(t, workspace); !maps.Equal(now, before) || len(observer.seen) != 0 {
				t.Fatalf("a caller that may only read changed %v to %v", before, now)
			}

			must(t, tc.change(WithMutationObserver(setup, observer), s))
			after := desktopTree(t, workspace)
			if maps.Equal(before, after) {
				t.Fatal("nothing changed")
			}
			var kinds []MutationKind
			for _, m := range observer.seen {
				kinds = append(kinds, m.Kind)
			}
			if (tc.kinds != nil && !slices.Equal(kinds, tc.kinds)) || observer.finished != len(kinds) {
				t.Fatalf("announced %v, finished %d, want %v", kinds, observer.finished, tc.kinds)
			}
			// Between two announcements only what the first one named may change.
			states := append(observer.atBegin, after)
			if !maps.Equal(states[0], before) {
				t.Errorf("changed before the first announcement: %v, was %v", states[0], before)
			}
			for i, m := range observer.seen {
				for path := range maps.Keys(mergedTree(states[i], states[i+1])) {
					// The first mutation of an app encloses the ones for its data folder.
					enclosing := m.covers(path) || (i > 0 && observer.seen[0].Kind == MutationReplace && observer.seen[0].covers(path))
					if states[i][path] != states[i+1][path] && !enclosing {
						t.Errorf("%s of %q, %q does not name %s", m.Kind, m.Path, m.NewPath, path)
					}
				}
			}
		})
	}
}

func mergedTree(a, b map[string]string) map[string]string {
	merged := maps.Clone(a)
	maps.Copy(merged, b)
	return merged
}

func TestMutationObserverInMediaMounts(t *testing.T) {
	svc := testMediaService(t)
	setup := context.Background()
	if _, err := svc.WriteStorymakerVideo(setup, "clip", strings.NewReader("video"), 5, SourceUser); err != nil {
		t.Fatal(err)
	}
	const clip = "Videos/Storymaker/clip.mp4"
	for _, tc := range []struct {
		want   Mutation
		change func(ctx context.Context) error
	}{
		{Mutation{Kind: MutationWrite, Path: "Videos/Storymaker/other.mp4"}, func(ctx context.Context) error {
			_, err := svc.WriteStorymakerVideo(ctx, "other", strings.NewReader("video"), 5, SourceUser)
			return err
		}},
		{Mutation{Kind: MutationCopy, Path: clip, NewPath: "Videos/copy.mp4"}, func(ctx context.Context) error {
			return svc.CopyPath(ctx, clip, "Videos/copy.mp4", SourceAgent)
		}},
		{Mutation{Kind: MutationMove, Path: clip, NewPath: "Videos/moved.mp4"}, func(ctx context.Context) error {
			return svc.MovePath(ctx, clip, "Videos/moved.mp4", SourceAgent)
		}},
		{Mutation{Kind: MutationDelete, Path: "Videos/moved.mp4"}, func(ctx context.Context) error {
			return svc.DeletePath(ctx, "Videos/moved.mp4", SourceAgent)
		}},
	} {
		observer := &recordingObserver{t: t}
		dir := filepath.Join(svc.Config().DataDir, "generated_videos")
		before := desktopTree(t, dir)
		if err := tc.change(WithReadOnly(setup)); !errors.Is(err, ErrReadOnlyContext) || !maps.Equal(before, desktopTree(t, dir)) {
			t.Fatalf("%s by a caller that may only read: %v", tc.want.Kind, err)
		}
		if err := tc.change(WithMutationObserver(setup, observer)); err != nil {
			t.Fatal(err)
		}
		tc.want.Media = true
		if len(observer.seen) != 1 || observer.seen[0] != tc.want || observer.finished != 1 {
			t.Fatalf("announced %+v, want %+v", observer.seen, tc.want)
		}
	}
}

// A file has one name for the observer, also when the caller got to it through a link.
func TestMutationObserverResolvesLinks(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("symlink path behavior is covered on Linux")
	}
	svc := testService(t)
	root := svc.Config().WorkspaceDir
	if err := errors.Join(os.MkdirAll(filepath.Join(root, "real"), 0o700), os.Symlink("real", filepath.Join(root, "alias")),
		os.WriteFile(filepath.Join(root, "real", "a.txt"), []byte("a"), 0o600)); err != nil {
		t.Fatal(err)
	}
	observer := &recordingObserver{t: t}
	ctx := WithMutationObserver(context.Background(), observer)
	if err := errors.Join(svc.CreateDirectory(ctx, "alias/one/two", SourceAgent), svc.CreateSymlink(ctx, "real/a.txt", "alias/link"),
		svc.DeletePath(ctx, "alias/a.txt", SourceAgent)); err != nil {
		t.Fatal(err)
	}
	var paths []string
	for _, m := range observer.seen {
		paths = append(paths, string(m.Kind)+" "+m.Path)
	}
	if want := []string{"create_dir real/one/two", "link real/link", "delete real/a.txt"}; !slices.Equal(paths, want) {
		t.Fatalf("announced %v, want %v", paths, want)
	}
	if err := svc.CreateSymlink(WithReadOnly(ctx), "real/link", "real/second"); !errors.Is(err, ErrReadOnlyContext) {
		t.Fatalf("a caller that may only read created a link: %v", err)
	}
}
