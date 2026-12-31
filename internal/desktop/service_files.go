package desktop

import (
	"aurago/internal/fileutil"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// ListFiles lists one workspace directory.
func (s *Service) ListFiles(ctx context.Context, rawPath string) ([]FileEntry, error) {
	if err := s.ensureReady(ctx); err != nil {
		return nil, err
	}
	if mount, dirPath, _, ok, err := s.resolveMediaMount(rawPath); ok || err != nil {
		if err != nil {
			return nil, err
		}
		entries, err := os.ReadDir(dirPath)
		if err != nil {
			return nil, fmt.Errorf("list desktop media files: %w", err)
		}
		result := make([]FileEntry, 0, len(entries))
		for _, entry := range entries {
			info, statErr := entry.Info()
			if statErr != nil {
				return nil, fmt.Errorf("stat desktop media file %s: %w", entry.Name(), statErr)
			}
			result = append(result, mediaFileEntry(mount, filepath.Join(dirPath, entry.Name()), info))
		}
		sortFileEntries(result)
		return result, nil
	}
	dirPath, err := s.ResolvePath(rawPath)
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dirPath)
	if err != nil {
		return nil, fmt.Errorf("list desktop files: %w", err)
	}
	result := make([]FileEntry, 0, len(entries))
	for _, entry := range entries {
		if isRestoreFolder(entry.Name()) {
			continue
		}
		info, statErr := entry.Info()
		if statErr != nil {
			return nil, fmt.Errorf("stat desktop file %s: %w", entry.Name(), statErr)
		}
		itemType := "file"
		if info.IsDir() {
			itemType = "directory"
		}
		result = append(result, FileEntry{
			Name:      entry.Name(),
			Path:      s.relativePath(filepath.Join(dirPath, entry.Name())),
			Type:      itemType,
			Size:      info.Size(),
			ModTime:   info.ModTime(),
			Modified:  info.ModTime(),
			MIMEType:  MIMETypeForName(entry.Name()),
			MediaKind: desktopMediaKindForName(entry.Name()),
			Mode:      info.Mode().String(),
			Created:   getCreationTime(info),
		})
	}
	if cleanDesktopPathSlash(rawPath) == "." {
		for _, mount := range s.mediaMounts() {
			if info, err := os.Stat(mount.Dir); err == nil {
				result = append(result, FileEntry{
					Name:      mount.Name,
					Path:      mount.Name,
					Type:      "directory",
					Size:      info.Size(),
					ModTime:   info.ModTime(),
					Modified:  info.ModTime(),
					MediaKind: mount.Kind,
					Mount:     mount.Name,
					Mode:      info.Mode().String(),
					Created:   getCreationTime(info),
				})
			}
		}
	}
	sortFileEntries(result)
	return result, nil
}

// invalidateListCache drops every cached recursive listing. Mutations call it
// (deferred, so it runs after the change is on disk and before the mutation
// lock is released) so that the Gallery and other recursive readers never
// observe files that were just renamed, moved, copied or deleted.
func (s *Service) invalidateListCache() {
	s.listCacheMu.Lock()
	for key := range s.listCache {
		delete(s.listCache, key)
	}
	s.listCacheMu.Unlock()
}

// ListFilesRecursive lists files below one desktop directory or media mount.
func (s *Service) ListFilesRecursive(ctx context.Context, rawPath string, offset, limit int) ([]FileEntry, bool, error) {
	if err := s.ensureReady(ctx); err != nil {
		return nil, false, err
	}
	if offset < 0 {
		offset = 0
	}
	if limit < 0 {
		limit = 0
	}

	cacheKey := rawPath
	s.listCacheMu.Lock()
	if entry, ok := s.listCache[cacheKey]; ok && time.Now().Before(entry.expiry) {
		s.listCacheMu.Unlock()
		return pageFileEntries(entry.result, offset, limit)
	}
	s.listCacheMu.Unlock()

	var result []FileEntry
	if mount, dirPath, _, ok, err := s.resolveMediaMount(rawPath); ok || err != nil {
		if err != nil {
			return nil, false, err
		}
		if err := filepath.WalkDir(dirPath, func(path string, entry os.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if path == dirPath || entry.IsDir() {
				return nil
			}
			info, statErr := entry.Info()
			if statErr != nil {
				return fmt.Errorf("stat desktop media file %s: %w", entry.Name(), statErr)
			}
			result = append(result, mediaFileEntry(mount, path, info))
			return nil
		}); err != nil {
			return nil, false, fmt.Errorf("list desktop media files recursively: %w", err)
		}
		sortFileEntriesByNewest(result)

		s.listCacheMu.Lock()
		s.listCache[cacheKey] = listCacheEntry{
			result: result,
			expiry: time.Now().Add(30 * time.Second),
		}
		s.listCacheMu.Unlock()

		return pageFileEntries(result, offset, limit)
	}
	dirPath, err := s.ResolvePath(rawPath)
	if err != nil {
		return nil, false, err
	}
	if err := filepath.WalkDir(dirPath, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() && path != dirPath && isRestoreFolder(entry.Name()) {
			return filepath.SkipDir
		}
		if path == dirPath || entry.IsDir() {
			return nil
		}
		info, statErr := entry.Info()
		if statErr != nil {
			return fmt.Errorf("stat desktop file %s: %w", entry.Name(), statErr)
		}
		result = append(result, FileEntry{
			Name:     entry.Name(),
			Path:     s.relativePath(path),
			Type:     "file",
			Size:     info.Size(),
			ModTime:  info.ModTime(),
			Modified: info.ModTime(),
			Mode:     info.Mode().String(),
			Created:  getCreationTime(info),
		})
		return nil
	}); err != nil {
		return nil, false, fmt.Errorf("list desktop files recursively: %w", err)
	}
	sortFileEntriesByNewest(result)

	s.listCacheMu.Lock()
	s.listCache[cacheKey] = listCacheEntry{
		result: result,
		expiry: time.Now().Add(30 * time.Second),
	}
	s.listCacheMu.Unlock()

	return pageFileEntries(result, offset, limit)
}

func sortFileEntries(result []FileEntry) {
	sort.Slice(result, func(i, j int) bool {
		if result[i].Type != result[j].Type {
			return result[i].Type == "directory"
		}
		return strings.ToLower(result[i].Name) < strings.ToLower(result[j].Name)
	})
}

func sortFileEntriesByNewest(result []FileEntry) {
	sort.Slice(result, func(i, j int) bool {
		if !result[i].ModTime.Equal(result[j].ModTime) {
			return result[i].ModTime.After(result[j].ModTime)
		}
		return strings.ToLower(result[i].Path) < strings.ToLower(result[j].Path)
	})
}

func pageFileEntries(result []FileEntry, offset, limit int) ([]FileEntry, bool, error) {
	if offset >= len(result) {
		return []FileEntry{}, false, nil
	}
	if limit == 0 {
		return result[offset:], false, nil
	}
	end := offset + limit
	if end >= len(result) {
		return result[offset:], false, nil
	}
	return result[offset:end], true, nil
}

// ReadFile reads a UTF-8 text file from the workspace.
func (s *Service) ReadFile(ctx context.Context, rawPath string) (string, FileEntry, error) {
	if err := s.ensureReady(ctx); err != nil {
		return "", FileEntry{}, err
	}
	if mount, path, _, ok, err := s.resolveMediaMount(rawPath); ok || err != nil {
		if err != nil {
			return "", FileEntry{}, err
		}
		info, err := os.Stat(path)
		if err != nil {
			return "", FileEntry{}, fmt.Errorf("stat desktop media file: %w", err)
		}
		if info.IsDir() {
			return "", FileEntry{}, fmt.Errorf("desktop media path is a directory")
		}
		entry := mediaFileEntry(mount, path, info)
		if !isDesktopTextReadable(entry.Name) {
			return "", entry, fmt.Errorf("desktop media file is binary; use web_path or download")
		}
		maxBytes := int64(s.Config().MaxFileSizeMB) * 1024 * 1024
		if info.Size() > maxBytes {
			return "", FileEntry{}, fmt.Errorf("desktop media file exceeds max size")
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return "", FileEntry{}, fmt.Errorf("read desktop media file: %w", err)
		}
		if err := s.guardRead(ctx, path, data); err != nil {
			return "", FileEntry{}, err
		}
		return string(data), entry, nil
	}
	path, err := s.resolveWorkspacePathNoSymlinks(rawPath, false)
	if err != nil {
		return "", FileEntry{}, err
	}
	file, info, err := secureOpenWorkspaceRead(path)
	if err != nil {
		return "", FileEntry{}, fmt.Errorf("open desktop file: %w", err)
	}
	defer file.Close()
	if info.IsDir() {
		return "", FileEntry{}, fmt.Errorf("desktop path is a directory")
	}
	maxBytes := int64(s.Config().MaxFileSizeMB) * 1024 * 1024
	if info.Size() > maxBytes {
		return "", FileEntry{}, fmt.Errorf("desktop file exceeds max size")
	}
	if !isDesktopTextReadable(path) {
		if err := s.guardUnreadable(ctx, path, file); err != nil {
			return "", FileEntry{}, err
		}
		return "", FileEntry{
			Name:      filepath.Base(path),
			Path:      s.relativePath(path),
			Type:      "file",
			Size:      info.Size(),
			ModTime:   info.ModTime(),
			Modified:  info.ModTime(),
			MIMEType:  MIMETypeForName(path),
			MediaKind: desktopMediaKindForName(path),
			Mode:      info.Mode().String(),
			Created:   getCreationTime(info),
		}, fmt.Errorf("desktop file is binary; use ReadFileBytes or download")
	}
	data, err := io.ReadAll(&fileLimitReader{file, maxBytes})
	if errors.Is(err, errFileTooLarge) {
		return "", FileEntry{}, fmt.Errorf("desktop file exceeds max size")
	}
	if err != nil {
		return "", FileEntry{}, fmt.Errorf("read desktop file: %w", err)
	}
	if err := s.guardRead(ctx, path, data); err != nil {
		return "", FileEntry{}, err
	}
	return string(data), FileEntry{
		Name:     filepath.Base(path),
		Path:     s.relativePath(path),
		Type:     "file",
		Size:     info.Size(),
		ModTime:  info.ModTime(),
		Modified: info.ModTime(),
		Mode:     info.Mode().String(),
		Created:  getCreationTime(info),
	}, nil
}

// ReadFileBytes reads one binary or text file from the workspace.
func (s *Service) ReadFileBytes(ctx context.Context, rawPath string) ([]byte, FileEntry, error) {
	if err := s.ensureReady(ctx); err != nil {
		return nil, FileEntry{}, err
	}
	if mount, path, _, ok, err := s.resolveMediaMount(rawPath); ok || err != nil {
		if err != nil {
			return nil, FileEntry{}, err
		}
		info, err := os.Stat(path)
		if err != nil {
			return nil, FileEntry{}, fmt.Errorf("stat desktop media file: %w", err)
		}
		if info.IsDir() {
			return nil, FileEntry{}, fmt.Errorf("desktop media path is a directory")
		}
		maxBytes := int64(s.Config().MaxFileSizeMB) * 1024 * 1024
		if maxBytes <= 0 {
			maxBytes = 50 * 1024 * 1024
		}
		if info.Size() > maxBytes {
			return nil, FileEntry{}, fmt.Errorf("desktop media file exceeds max size")
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, FileEntry{}, fmt.Errorf("read desktop media file: %w", err)
		}
		if err := s.guardRead(ctx, path, data); err != nil {
			return nil, FileEntry{}, err
		}
		return data, mediaFileEntry(mount, path, info), nil
	}
	path, err := s.resolveWorkspacePathNoSymlinks(rawPath, false)
	if err != nil {
		return nil, FileEntry{}, err
	}
	file, info, err := secureOpenWorkspaceRead(path)
	if err != nil {
		return nil, FileEntry{}, fmt.Errorf("open desktop file: %w", err)
	}
	defer file.Close()
	if info.IsDir() {
		return nil, FileEntry{}, fmt.Errorf("desktop path is a directory")
	}
	maxBytes := int64(s.Config().MaxFileSizeMB) * 1024 * 1024
	if maxBytes <= 0 {
		maxBytes = 50 * 1024 * 1024
	}
	if info.Size() > maxBytes {
		return nil, FileEntry{}, fmt.Errorf("desktop file exceeds max size")
	}
	data, err := io.ReadAll(&fileLimitReader{file, maxBytes})
	if errors.Is(err, errFileTooLarge) {
		return nil, FileEntry{}, fmt.Errorf("desktop file exceeds max size")
	}
	if err != nil {
		return nil, FileEntry{}, fmt.Errorf("read desktop file: %w", err)
	}
	if err := s.guardRead(ctx, path, data); err != nil {
		return nil, FileEntry{}, err
	}
	return data, FileEntry{
		Name:      filepath.Base(path),
		Path:      s.relativePath(path),
		Type:      "file",
		Size:      info.Size(),
		ModTime:   info.ModTime(),
		Modified:  info.ModTime(),
		MIMEType:  MIMETypeForName(path),
		MediaKind: desktopMediaKindForName(path),
		Mode:      info.Mode().String(),
		Created:   getCreationTime(info),
	}, nil
}

// OpenPreviewFile opens a workspace or media file for read-only inline preview.
func (s *Service) OpenPreviewFile(ctx context.Context, rawPath string) (*os.File, FileEntry, string, error) {
	if err := s.ensureReady(ctx); err != nil {
		return nil, FileEntry{}, "", err
	}
	if mount, path, _, ok, err := s.resolveMediaMount(rawPath); ok || err != nil {
		if err != nil {
			return nil, FileEntry{}, "", err
		}
		info, err := os.Stat(path)
		if err != nil {
			return nil, FileEntry{}, "", fmt.Errorf("stat desktop media preview: %w", err)
		}
		if info.IsDir() {
			return nil, FileEntry{}, "", fmt.Errorf("desktop preview path is a directory")
		}
		file, err := os.Open(path)
		if err != nil {
			return nil, FileEntry{}, "", fmt.Errorf("open desktop media preview: %w", err)
		}
		entry := mediaFileEntry(mount, path, info)
		return file, entry, entry.MIMEType, nil
	}
	path, err := s.resolveWorkspacePathNoSymlinks(rawPath, false)
	if err != nil {
		return nil, FileEntry{}, "", err
	}
	file, info, err := secureOpenWorkspaceRead(path)
	if err != nil {
		return nil, FileEntry{}, "", fmt.Errorf("open desktop preview: %w", err)
	}
	if info.IsDir() {
		_ = file.Close()
		return nil, FileEntry{}, "", fmt.Errorf("desktop preview path is a directory")
	}
	return file, FileEntry{
		Name:     filepath.Base(path),
		Path:     s.relativePath(path),
		Type:     "file",
		Size:     info.Size(),
		ModTime:  info.ModTime(),
		Modified: info.ModTime(),
		MIMEType: MIMETypeForName(path),
		Mode:     info.Mode().String(),
		Created:  getCreationTime(info),
	}, MIMETypeForName(path), nil
}

// WriteFile writes a UTF-8 text file into the workspace.
func (s *Service) WriteFile(ctx context.Context, rawPath, content, source string) error {
	_, err := s.writeFileBytes(ctx, rawPath, []byte(content), source, true, nil)
	return err
}

// WriteFileBytes writes binary or text bytes into the workspace.
func (s *Service) WriteFileBytes(ctx context.Context, rawPath string, content []byte, source string) error {
	_, err := s.WriteFileBytesConditional(ctx, rawPath, content, source, nil)
	return err
}

// WriteFileBytesConditional writes bytes if the optional precondition accepts the current target state.
func (s *Service) WriteFileBytesConditional(ctx context.Context, rawPath string, content []byte, source string, precondition FileWritePrecondition) (FileEntry, error) {
	return s.writeFileBytes(ctx, rawPath, content, source, false, precondition)
}

func (s *Service) writeFileBytes(ctx context.Context, rawPath string, content []byte, source string, textWrite bool, precondition FileWritePrecondition) (FileEntry, error) {
	if err := s.ensureReady(ctx); err != nil {
		return FileEntry{}, err
	}
	if s.Config().ReadOnly {
		return FileEntry{}, fmt.Errorf("virtual desktop is read-only")
	}
	maxBytes := int64(s.Config().MaxFileSizeMB) * 1024 * 1024
	if maxBytes <= 0 {
		maxBytes = 50 * 1024 * 1024
	}
	if int64(len(content)) > maxBytes {
		return FileEntry{}, fmt.Errorf("desktop file exceeds max size")
	}
	if isStandaloneWidgetHTMLPath(rawPath) && strings.TrimSpace(string(content)) == "" {
		return FileEntry{}, fmt.Errorf("desktop widget HTML file must not be empty")
	}
	if _, _, _, ok, err := s.resolveMediaMount(rawPath); err != nil {
		return FileEntry{}, err
	} else if ok {
		if textWrite {
			return FileEntry{}, fmt.Errorf("desktop media mounts are read-only for text writes")
		}
		return FileEntry{}, fmt.Errorf("desktop media mounts are read-only for file writes")
	}
	path, err := s.resolveWorkspacePathNoSymlinks(rawPath, true)
	if err != nil {
		return FileEntry{}, err
	}

	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	defer s.invalidateListCache()

	return s.writeFileBytesLocked(ctx, path, content, source, precondition, maxBytes)
}

func (s *Service) writeFileBytesLocked(ctx context.Context, path string, content []byte, source string, precondition FileWritePrecondition, maxBytes int64) (FileEntry, error) {
	if err := s.guardNoteWrite(path, source, content); err != nil {
		return FileEntry{}, err
	}
	if err := s.guardGitFolder(ctx, source, Mutation{Kind: MutationWrite, Path: s.relativePath(path)}); err != nil {
		return FileEntry{}, err // observe asks again, but guardReplace knows no way for the agent
	}
	if err := s.guardReplace(ctx, path, maxBytes); err != nil {
		return FileEntry{}, err
	}
	if precondition != nil {
		state, err := s.fileWriteStateLocked(path, maxBytes)
		if err != nil {
			return FileEntry{}, err
		}
		if err := precondition(state); err != nil {
			return FileEntry{}, err
		}
	}
	rootAbs, err := filepath.Abs(s.Config().WorkspaceDir)
	if err != nil {
		return FileEntry{}, fmt.Errorf("resolve desktop root: %w", err)
	}
	dirAbs, err := filepath.Abs(filepath.Dir(path))
	if err != nil {
		return FileEntry{}, fmt.Errorf("resolve desktop file directory: %w", err)
	}
	if err := validateNoSymlinkComponents(rootAbs, dirAbs, true); err != nil {
		return FileEntry{}, err
	}
	observed, err := s.observe(ctx, source, Mutation{Kind: MutationWrite, Path: s.relativePath(path)})
	if err != nil {
		return FileEntry{}, err
	}
	defer observed()
	info, err := secureWriteWorkspaceFileRoot(ctx, rootAbs, path, content)
	if err != nil {
		return FileEntry{}, fmt.Errorf("write desktop file: %w", err)
	}
	entry := s.workspaceFileEntry(path, info)
	_ = s.Audit(ctx, "write_file", s.relativePath(path), map[string]interface{}{"bytes": len(content)}, source)
	s.discardTrashRedo("", entry.Path)
	s.invalidateBootstrapCacheForFileMutation(entry.Path)
	return entry, nil
}

func (s *Service) invalidateBootstrapCacheForFileMutation(paths ...string) {
	for _, rawPath := range paths {
		clean := cleanDesktopPathSlash(rawPath)
		if clean == "." || clean == "" {
			s.invalidateBootstrapCache()
			return
		}
		top := clean
		if idx := strings.Index(top, "/"); idx >= 0 {
			top = top[:idx]
		}
		switch strings.ToLower(top) {
		case "apps":
			s.InvalidateApps()
		case "widgets":
			s.InvalidateWidgets()
		case "desktop":
			s.InvalidateShortcuts()
		}
	}
}

func (s *Service) fileWriteStateLocked(path string, maxBytes int64) (FileWriteState, error) {
	info, err := os.Lstat(path)
	if err != nil {
		if os.IsNotExist(err) {
			return FileWriteState{}, nil
		}
		return FileWriteState{}, fmt.Errorf("stat desktop file: %w", err)
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return FileWriteState{}, fmt.Errorf("desktop path is a symlink")
	}
	if info.IsDir() {
		return FileWriteState{}, fmt.Errorf("desktop path is a directory")
	}
	data, info, err := secureReadWorkspaceFile(path, maxBytes)
	if errors.Is(err, errFileTooLarge) {
		return FileWriteState{}, fmt.Errorf("desktop file exceeds max size")
	}
	if err != nil {
		return FileWriteState{}, fmt.Errorf("read desktop file: %w", err)
	}
	return FileWriteState{
		Data:   data,
		Entry:  s.workspaceFileEntry(path, info),
		Exists: true,
	}, nil
}

// CreateDirectory creates a workspace directory and any missing parents.
func (s *Service) CreateDirectory(ctx context.Context, rawPath, source string) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return fmt.Errorf("virtual desktop is read-only")
	}
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	defer s.invalidateListCache()
	if _, _, _, ok, err := s.resolveMediaMount(rawPath); err != nil {
		return err
	} else if ok {
		return fmt.Errorf("desktop media mount directories are managed by AuraGo")
	}
	path, err := s.ResolvePath(rawPath)
	if err != nil {
		return err
	}
	if err := validateWorkspaceDeviceNames(s.Config().WorkspaceDir, path, false); err != nil {
		return err
	}
	if err := s.guardNoteMutation(path, source); err != nil {
		return err
	}
	observed, err := s.observe(ctx, source, Mutation{Kind: MutationCreateDir, Path: s.relativePath(path)})
	if err != nil {
		return err
	}
	defer observed()
	if err := fileutil.PublishContext(ctx, func() error { return os.MkdirAll(path, 0o700) }); err != nil {
		return fmt.Errorf("create desktop directory: %w", err)
	}
	_ = os.Chmod(path, 0o700)
	_ = s.Audit(ctx, "create_directory", s.relativePath(path), map[string]interface{}{}, source)
	s.discardTrashRedo("", s.relativePath(path))
	s.invalidateBootstrapCacheForFileMutation(s.relativePath(path))
	return nil
}

// MovePath renames or moves a workspace file or directory.
func (s *Service) MovePath(ctx context.Context, oldPath, newPath, source string) error {
	return s.MovePathTo(ctx, oldPath, newPath, source, nil)
}

// MovePathConditional checks a source version under the same lock as the move.
func (s *Service) MovePathConditional(ctx context.Context, oldPath, newPath, source string, precondition FileWritePrecondition) error {
	return s.movePathConditional(ctx, oldPath, newPath, source, precondition, nil)
}

// MovePathTo checks the destination while holding the same lock as publication.
func (s *Service) MovePathTo(ctx context.Context, oldPath, newPath, source string, target FileWritePrecondition) error {
	// Trash transitions involving Notes need the dedicated batch operation to
	// retain their protected namespace and original subdirectory information.
	oldRel, newRel := cleanDesktopPathSlash(oldPath), cleanDesktopPathSlash(newPath)
	if source == SourceUser && (NotesPath(oldRel, true) || NotesPath(newRel, true)) && (isDesktopTrashPath(oldRel) || isDesktopTrashPath(newRel)) {
		return fmt.Errorf("notes trash transitions require the desktop trash operation")
	}
	return s.movePathConditional(ctx, oldPath, newPath, source, nil, target)
}

func (s *Service) movePathConditional(ctx context.Context, oldPath, newPath, source string, precondition, target FileWritePrecondition) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return fmt.Errorf("virtual desktop is read-only")
	}
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	defer s.invalidateListCache()
	if fromMount, from, fromRel, fromOK, err := s.resolveMediaMount(oldPath); fromOK || err != nil {
		if err != nil {
			return err
		}
		if strings.TrimSpace(fromRel) == "" {
			return fmt.Errorf("cannot move desktop media mount root")
		}
		toMount, to, toRel, toOK, err := s.resolveMediaMount(newPath)
		if err != nil {
			return err
		}
		if !toOK || !strings.EqualFold(fromMount.Name, toMount.Name) {
			return fmt.Errorf("desktop media paths cannot move across mounts")
		}
		if strings.TrimSpace(toRel) == "" {
			return fmt.Errorf("desktop media destination must be inside the mount")
		}
		if err := validateNoReservedDeviceNames(toRel); err != nil {
			return err
		}
		for _, path := range []string{from, to} {
			if err := s.guardNoteMutation(path, source); err != nil {
				return err
			}
		}
		if strings.EqualFold(from, to) {
			return nil
		}
		if err := s.checkPathTargetLocked(to, newPath, target); err != nil {
			return err
		}
		observed, err := s.observe(ctx, source, Mutation{Kind: MutationMove, Path: mediaDesktopPath(fromMount, fromRel), NewPath: mediaDesktopPath(toMount, toRel), Media: true})
		if err != nil {
			return err
		}
		defer observed()
		if err := moveDesktopPathRoot(ctx, fromMount.Dir, from, to); err != nil {
			return fmt.Errorf("move desktop media path: %w", err)
		}
		s.updateMediaRegistriesAfterMove(ctx, fromMount, from, to)
		_ = s.Audit(ctx, "move_path", mediaDesktopPath(fromMount, fromRel), map[string]interface{}{"new_path": mediaDesktopPath(toMount, toRel)}, source)
		return nil
	}
	if _, _, _, toOK, err := s.resolveMediaMount(newPath); err != nil {
		return err
	} else if toOK {
		return fmt.Errorf("desktop workspace paths cannot move into media mounts")
	}
	from, err := s.resolveRenamePath(oldPath)
	if err != nil {
		return err
	}
	to, err := s.resolveWorkspaceRenameDestinationNoSymlinkParent(newPath)
	if err != nil {
		return err
	}
	for _, path := range []string{from, to} {
		if err := s.guardNoteMutation(path, source); err != nil {
			return err
		}
	}
	if precondition != nil {
		state, err := s.fileWriteStateLocked(from, MaxNoteBytes)
		if err != nil {
			return err
		}
		if err := precondition(state); err != nil {
			return err
		}
		if _, err := os.Lstat(to); !os.IsNotExist(err) {
			return ErrNoteConflict
		}
	}
	if strings.EqualFold(from, to) {
		return nil
	}
	if err := s.checkPathTargetLocked(to, newPath, target); err != nil {
		return err
	}
	rootAbs, err := filepath.Abs(s.Config().WorkspaceDir)
	if err != nil {
		return fmt.Errorf("resolve desktop root: %w", err)
	}
	toDirAbs, err := filepath.Abs(filepath.Dir(to))
	if err != nil {
		return fmt.Errorf("resolve desktop destination directory: %w", err)
	}
	if err := validateNoSymlinkComponents(rootAbs, toDirAbs, true); err != nil {
		return err
	}
	observed, err := s.observe(ctx, source, Mutation{Kind: MutationMove, Path: s.relativePath(from), NewPath: s.relativePath(to)})
	if err != nil {
		return err
	}
	defer observed()
	if err := s.moveWorkspaceEntry(ctx, rootAbs, from, to, nil); err != nil {
		return fmt.Errorf("move desktop path: %w", err)
	}
	_ = s.Audit(ctx, "move_path", s.relativePath(from), map[string]interface{}{"new_path": s.relativePath(to)}, source)
	s.discardTrashRedo(s.relativePath(from), s.relativePath(to))
	s.invalidateBootstrapCacheForFileMutation(s.relativePath(from), s.relativePath(to))
	return nil
}

// CopyPath copies a workspace file or directory to a new location.
func (s *Service) CopyPath(ctx context.Context, srcPath, dstPath, source string) error {
	return s.CopyPathConditional(ctx, srcPath, dstPath, source, nil)
}

// CopyPathConditional stages the complete copy before publishing its destination.
func (s *Service) CopyPathConditional(ctx context.Context, srcPath, dstPath, source string, target FileWritePrecondition) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return fmt.Errorf("virtual desktop is read-only")
	}
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	defer s.invalidateListCache()
	// Handle media mount paths
	if fromMount, from, fromRel, fromOK, err := s.resolveMediaMount(srcPath); fromOK || err != nil {
		if err != nil {
			return err
		}
		if strings.TrimSpace(fromRel) == "" {
			return fmt.Errorf("cannot copy desktop media mount root")
		}
		toMount, to, toRel, toOK, err := s.resolveMediaMount(dstPath)
		if err != nil {
			return err
		}
		if !toOK || !strings.EqualFold(fromMount.Name, toMount.Name) {
			return fmt.Errorf("desktop media paths cannot copy across mounts")
		}
		if strings.TrimSpace(toRel) == "" {
			return fmt.Errorf("desktop media destination must be inside the mount")
		}
		if err := validateNoReservedDeviceNames(toRel); err != nil {
			return err
		}
		if err := s.guardNoteMutation(to, source); err != nil {
			return err
		}
		if strings.EqualFold(from, to) {
			return fmt.Errorf("source and destination are the same")
		}
		if err := s.checkPathTargetLocked(to, dstPath, target); err != nil {
			return err
		}
		observed, err := s.observe(ctx, source, Mutation{Kind: MutationCopy, Path: mediaDesktopPath(fromMount, fromRel), NewPath: mediaDesktopPath(toMount, toRel), Media: true})
		if err != nil {
			return err
		}
		defer observed()
		if err := copyDesktopPathRoot(ctx, fromMount.Dir, from, to); err != nil {
			return fmt.Errorf("copy desktop media path: %w", err)
		}
		_ = s.Audit(ctx, "copy_path", mediaDesktopPath(fromMount, fromRel), map[string]interface{}{"new_path": mediaDesktopPath(toMount, toRel)}, source)
		return nil
	}
	if _, _, _, toOK, err := s.resolveMediaMount(dstPath); err != nil {
		return err
	} else if toOK {
		return fmt.Errorf("desktop workspace paths cannot copy into media mounts")
	}
	from, err := s.resolveWorkspacePathNoSymlinks(srcPath, false)
	if err != nil {
		return err
	}
	to, err := s.resolveWorkspacePathNoSymlinksFor(dstPath, true, true)
	if err != nil {
		return err
	}
	if err := s.guardNoteMutation(to, source); err != nil {
		return err
	}
	if strings.EqualFold(from, to) {
		return fmt.Errorf("source and destination are the same")
	}
	if err := s.checkPathTargetLocked(to, dstPath, target); err != nil {
		return err
	}
	observed, err := s.observe(ctx, source, Mutation{Kind: MutationCopy, Path: s.relativePath(from), NewPath: s.relativePath(to)})
	if err != nil {
		return err
	}
	defer observed()
	if err := copyDesktopPathRoot(ctx, s.Config().WorkspaceDir, from, to); err != nil {
		return fmt.Errorf("copy desktop path: %w", err)
	}
	_ = s.Audit(ctx, "copy_path", s.relativePath(from), map[string]interface{}{"new_path": s.relativePath(to)}, source)
	s.discardTrashRedo("", s.relativePath(to))
	s.invalidateBootstrapCacheForFileMutation(s.relativePath(from), s.relativePath(to))
	return nil
}

// copyPath copies a file or directory tree from src to dst.
func copyPath(src, dst string) error {
	stats := &desktopCopyStats{}
	return copyPathLimited(src, dst, 0, stats)
}

func copyPathLimited(src, dst string, depth int, stats *desktopCopyStats) error {
	if depth > desktopCopyMaxDepth {
		return fmt.Errorf("copy exceeds maximum directory depth of %d", desktopCopyMaxDepth)
	}
	info, err := os.Lstat(src)
	if err != nil {
		return err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("copying symlinks is not supported")
	}
	stats.entries++
	if stats.entries > desktopCopyMaxEntries {
		return fmt.Errorf("copy exceeds maximum entry count of %d", desktopCopyMaxEntries)
	}
	if info.IsDir() {
		return copyDirLimited(src, dst, depth, stats)
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("copy source is not a regular file")
	}
	stats.bytes += info.Size()
	if stats.bytes > desktopCopyMaxBytes {
		return fmt.Errorf("copy exceeds maximum size of %d bytes", desktopCopyMaxBytes)
	}
	return copyFile(src, dst)
}

func copyFile(src, dst string) error {
	in, err := openFileNoFollow(src, os.O_RDONLY, 0)
	if err != nil {
		return err
	}
	defer in.Close()
	info, err := in.Stat()
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("copy source is not a regular file")
	}
	out, err := openFileNoFollow(dst, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	defer out.Close()
	if _, err := io.Copy(out, in); err != nil {
		return err
	}
	if err := out.Sync(); err != nil {
		return err
	}
	_ = os.Chmod(dst, 0o600)
	_ = os.Chtimes(dst, info.ModTime(), info.ModTime())
	return nil
}

func copyDirLimited(src, dst string, depth int, stats *desktopCopyStats) error {
	if err := os.MkdirAll(dst, 0o700); err != nil {
		return err
	}
	_ = os.Chmod(dst, 0o700)
	entries, err := os.ReadDir(src)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		srcPath := filepath.Join(src, entry.Name())
		dstPath := filepath.Join(dst, entry.Name())
		if err := copyPathLimited(srcPath, dstPath, depth+1, stats); err != nil {
			return err
		}
	}
	return nil
}

// DeletePath removes a workspace file or directory tree.
func (s *Service) DeletePath(ctx context.Context, rawPath, source string) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return fmt.Errorf("virtual desktop is read-only")
	}
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	defer s.invalidateListCache()
	if mount, path, rel, ok, err := s.resolveMediaMount(rawPath); ok || err != nil {
		if err != nil {
			return err
		}
		if strings.TrimSpace(rel) == "" {
			return fmt.Errorf("cannot delete desktop media mount root")
		}
		if err := s.guardNoteMutation(path, source); err != nil {
			return err
		}
		if err := s.guardDelete(ctx, mediaDesktopPath(mount, rel), path); err != nil {
			return err
		}
		observed, err := s.observe(ctx, source, Mutation{Kind: MutationDelete, Path: mediaDesktopPath(mount, rel), Media: true})
		if err != nil {
			return err
		}
		defer observed()
		if err := fileutil.PublishContext(ctx, func() error { return os.RemoveAll(path) }); err != nil {
			return fmt.Errorf("delete desktop media path: %w", err)
		}
		s.softDeleteMediaRegistries(ctx, mount, path)
		_ = s.Audit(ctx, "delete_path", mediaDesktopPath(mount, rel), map[string]interface{}{}, source)
		return nil
	}
	path, err := s.ResolvePath(rawPath)
	if err != nil {
		return err
	}
	if path == s.Config().WorkspaceDir {
		return fmt.Errorf("cannot delete desktop workspace root")
	}
	if err := s.guardNoteMutation(path, source); err != nil {
		return err
	}
	if err := s.guardDelete(ctx, s.relativePath(path), path); err != nil {
		return err
	}
	observed, err := s.observe(ctx, source, Mutation{Kind: MutationDelete, Path: s.relativePath(path)})
	if err != nil {
		return err
	}
	defer observed()
	if err := fileutil.PublishContext(ctx, func() error { return os.RemoveAll(path) }); err != nil {
		return fmt.Errorf("delete desktop path: %w", err)
	}
	_ = s.Audit(ctx, "delete_path", s.relativePath(path), map[string]interface{}{}, source)
	s.discardTrashRedo(s.relativePath(path), "")
	s.invalidateBootstrapCacheForFileMutation(s.relativePath(path))
	return nil
}

// SearchFiles performs a recursive case-insensitive search for files and directories matching the query.
func (s *Service) SearchFiles(ctx context.Context, rawPath, query string) ([]FileEntry, error) {
	if err := s.ensureReady(ctx); err != nil {
		return nil, err
	}
	dirPath, err := s.ResolvePath(rawPath)
	if err != nil {
		return nil, err
	}
	searchTerm := strings.ToLower(strings.TrimSpace(query))
	var result []FileEntry
	err = filepath.WalkDir(dirPath, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return nil // skip unreadable files/folders
		}
		if path == dirPath {
			return nil
		}
		name := entry.Name()
		if entry.IsDir() && isRestoreFolder(name) {
			return filepath.SkipDir
		}
		if searchTerm != "" && !strings.Contains(strings.ToLower(name), searchTerm) {
			return nil
		}
		info, statErr := entry.Info()
		if statErr != nil {
			return nil
		}
		itemType := "file"
		if info.IsDir() {
			itemType = "directory"
		}

		result = append(result, FileEntry{
			Name:      name,
			Path:      s.relativePath(path),
			Type:      itemType,
			Size:      info.Size(),
			ModTime:   info.ModTime(),
			MIMEType:  MIMETypeForName(name),
			MediaKind: desktopMediaKindForName(name),
			Mode:      info.Mode().String(),
			Created:   getCreationTime(info),
		})

		if len(result) >= 1000 {
			return filepath.SkipDir
		}
		return nil
	})
	if err != nil && err != filepath.SkipDir {
		return nil, err
	}
	sortFileEntries(result)
	return result, nil
}

// CreateSymlink creates a symbolic link at linkPath pointing to targetPath.
func (s *Service) CreateSymlink(ctx context.Context, targetPath, linkPath string) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return fmt.Errorf("virtual desktop is read-only")
	}
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	defer s.invalidateListCache()

	resolvedLink, err := s.ResolvePath(linkPath)
	if err != nil {
		return fmt.Errorf("resolve symlink destination: %w", err)
	}
	if err := validateWorkspaceDeviceNames(s.Config().WorkspaceDir, resolvedLink, true); err != nil {
		return err
	}

	resolvedTarget, err := s.ResolvePath(targetPath)
	if err != nil {
		return fmt.Errorf("resolve symlink target: %w", err)
	}

	workspaceRoot, err := filepath.EvalSymlinks(s.Config().WorkspaceDir)
	if err != nil {
		return fmt.Errorf("resolve symlink workspace: %w", err)
	}
	realParent, err := filepath.EvalSymlinks(filepath.Dir(resolvedLink))
	if err != nil {
		return fmt.Errorf("resolve symlink destination parent: %w", err)
	}
	realTarget, err := resolveSymlinkTargetPath(resolvedTarget)
	if err != nil {
		return fmt.Errorf("resolve symlink target: %w", err)
	}
	if !isWithinPath(workspaceRoot, realParent) || !isWithinPath(workspaceRoot, realTarget) {
		return fmt.Errorf("symlink path escapes workspace")
	}
	parentRel, err := filepath.Rel(workspaceRoot, realParent)
	if err != nil {
		return fmt.Errorf("resolve symlink destination parent: %w", err)
	}
	relTarget, err := filepath.Rel(realParent, realTarget)
	if err != nil {
		return fmt.Errorf("calculate relative path for symlink: %w", err)
	}
	root, err := os.OpenRoot(workspaceRoot)
	if err != nil {
		return fmt.Errorf("open symlink workspace: %w", err)
	}
	defer root.Close()
	parent, err := root.OpenRoot(parentRel)
	if err != nil {
		return fmt.Errorf("open symlink destination parent: %w", err)
	}
	defer parent.Close()
	linkName := filepath.Base(resolvedLink)
	if _, err := parent.Lstat(linkName); err == nil {
		return fmt.Errorf("file or directory already exists at link destination")
	} else if !os.IsNotExist(err) {
		return fmt.Errorf("inspect symlink destination: %w", err)
	}
	observed, err := s.observe(ctx, SourceUser, Mutation{Kind: MutationLink, Path: filepath.ToSlash(filepath.Join(parentRel, linkName))})
	if err != nil {
		return err
	}
	defer observed()
	if err := parent.Symlink(relTarget, linkName); err != nil {
		return fmt.Errorf("create symlink: %w", err)
	}

	s.discardTrashRedo("", s.relativePath(resolvedLink))
	s.invalidateBootstrapCacheForFileMutation(s.relativePath(resolvedLink))
	return nil
}

func resolveSymlinkTargetPath(target string) (string, error) {
	current := target
	var missing []string
	for {
		resolved, err := filepath.EvalSymlinks(current)
		if err == nil {
			for i := len(missing) - 1; i >= 0; i-- {
				resolved = filepath.Join(resolved, missing[i])
			}
			return filepath.Clean(resolved), nil
		}
		if !os.IsNotExist(err) {
			return "", err
		}
		parent := filepath.Dir(current)
		if parent == current {
			return "", err
		}
		missing = append(missing, filepath.Base(current))
		current = parent
	}
}

// GetDirectorySize calculates the recursive size of a directory in bytes.
func (s *Service) GetDirectorySize(ctx context.Context, rawPath string) (int64, error) {
	if err := s.ensureReady(ctx); err != nil {
		return 0, err
	}
	dirPath, err := s.ResolvePath(rawPath)
	if err != nil {
		return 0, err
	}
	var totalSize int64
	err = filepath.WalkDir(dirPath, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return nil // skip unreadable files/folders
		}
		info, err := entry.Info()
		if err != nil {
			return nil
		}
		if !info.IsDir() {
			totalSize += info.Size()
		}
		return nil
	})
	return totalSize, err
}
