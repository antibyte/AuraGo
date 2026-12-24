package desktop

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"unicode"
)

// specialFile is what a program can put in the place of a file to let a reader wait for ever
// or read without end.
const specialFile = os.ModeNamedPipe | os.ModeSocket | os.ModeDevice | os.ModeCharDevice

var (
	errNotRegularFile = errors.New("not a regular file")
	errFileTooLarge   = errors.New("the file is too large")
	errFileChanged    = errors.New("the file changed while it was opened")
)

func errSpecialFilePath() error {
	return &os.PathError{Op: "open", Path: "desktop path", Err: errNotRegularFile}
}

func (s *Service) resolveWorkspacePathNoSymlinks(rawPath string, allowMissing bool) (string, error) {
	return s.resolveWorkspacePathNoSymlinksFor(rawPath, allowMissing, false)
}

// resolveWorkspacePathNoSymlinksFor is resolveWorkspacePathNoSymlinks with the
// device-name rule told whether the path is a move/copy destination.
func (s *Service) resolveWorkspacePathNoSymlinksFor(rawPath string, allowMissing, destination bool) (string, error) {
	cfg := s.Config()
	cleaned := cleanDesktopPath(rawPath)
	var candidate string
	if filepath.IsAbs(cleaned) {
		candidate = filepath.Clean(cleaned)
	} else {
		candidate = filepath.Join(cfg.WorkspaceDir, cleaned)
	}
	candidateAbs, err := filepath.Abs(candidate)
	if err != nil {
		return "", fmt.Errorf("resolve desktop path: %w", err)
	}
	rootAbs, err := filepath.Abs(cfg.WorkspaceDir)
	if err != nil {
		return "", fmt.Errorf("resolve desktop root: %w", err)
	}
	if !isWithinPath(rootAbs, candidateAbs) {
		return "", fmt.Errorf("desktop path escapes workspace")
	}
	if err := validateWorkspaceDeviceNames(rootAbs, candidateAbs, destination); err != nil {
		return "", err
	}
	if err := validateNoSymlinkComponents(rootAbs, candidateAbs, allowMissing); err != nil {
		return "", err
	}
	return candidateAbs, nil
}

func (s *Service) resolveWorkspaceRenameDestinationNoSymlinkParent(rawPath string) (string, error) {
	cfg := s.Config()
	cleaned := cleanDesktopPath(rawPath)
	var candidate string
	if filepath.IsAbs(cleaned) {
		candidate = filepath.Clean(cleaned)
	} else {
		candidate = filepath.Join(cfg.WorkspaceDir, cleaned)
	}
	candidateAbs, err := filepath.Abs(candidate)
	if err != nil {
		return "", fmt.Errorf("resolve desktop path: %w", err)
	}
	rootAbs, err := filepath.Abs(cfg.WorkspaceDir)
	if err != nil {
		return "", fmt.Errorf("resolve desktop root: %w", err)
	}
	if !isWithinPath(rootAbs, candidateAbs) {
		return "", fmt.Errorf("desktop path escapes workspace")
	}
	if err := validateWorkspaceDeviceNames(rootAbs, candidateAbs, true); err != nil {
		return "", err
	}
	if err := validateNoSymlinkComponents(rootAbs, filepath.Dir(candidateAbs), true); err != nil {
		return "", err
	}
	return candidateAbs, nil
}

func validateNoSymlinkComponents(rootAbs, candidateAbs string, allowMissing bool) error {
	rel, err := filepath.Rel(rootAbs, candidateAbs)
	if err != nil {
		return fmt.Errorf("resolve desktop relative path: %w", err)
	}
	if rel == "." {
		return nil
	}
	parts := strings.Split(rel, string(os.PathSeparator))
	current := rootAbs
	for i, part := range parts {
		if part == "" || part == "." {
			continue
		}
		current = filepath.Join(current, part)
		info, err := os.Lstat(current)
		if err != nil {
			if os.IsNotExist(err) {
				if allowMissing {
					return nil
				}
				return fmt.Errorf("inspect desktop path: %w", err)
			}
			return fmt.Errorf("inspect desktop path: %w", err)
		}
		if info.Mode()&os.ModeSymlink != 0 {
			if i == len(parts)-1 {
				return fmt.Errorf("desktop path is a symlink")
			}
			return fmt.Errorf("desktop path contains a symlink")
		}
	}
	return nil
}

// OpenFileNoFollow opens path read-only and refuses to follow a symlink.
func OpenFileNoFollow(path string) (*os.File, error) {
	return openFileNoFollow(path, os.O_RDONLY, 0)
}

func secureOpenWorkspaceRead(path string) (*os.File, os.FileInfo, error) {
	file, err := openFileNoFollow(path, os.O_RDONLY, 0)
	if err != nil {
		return nil, nil, err
	}
	info, err := file.Stat()
	if err != nil {
		_ = file.Close()
		return nil, nil, err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		_ = file.Close()
		return nil, nil, fmt.Errorf("desktop path is a symlink")
	}
	return file, info, nil
}

// secureReadWorkspaceFile returns a regular file of at most limit bytes. It never waits for
// another program, whatever that has put at the path.
func secureReadWorkspaceFile(path string, limit int64) ([]byte, os.FileInfo, error) {
	file, info, err := secureOpenWorkspaceFile(path, limit)
	if err != nil {
		return nil, nil, err
	}
	defer file.Close()
	data, err := io.ReadAll(&fileLimitReader{file, limit})
	if err != nil {
		return nil, nil, err
	}
	return data, info, nil
}

// secureHashWorkspaceFile hashes such a file without keeping it in memory.
func secureHashWorkspaceFile(path string, limit int64) (string, error) {
	file, _, err := secureOpenWorkspaceFile(path, limit)
	if err != nil {
		return "", err
	}
	defer file.Close()
	hash, _, err := hashFile(file, limit)
	return hash, err
}

// secureWorkspaceFileHasText tells whether such a file has more than white space.
func secureWorkspaceFileHasText(path string, limit int64) (bool, error) {
	file, _, err := secureOpenWorkspaceFile(path, limit)
	if err != nil {
		return false, err
	}
	defer file.Close()
	text := bufio.NewReader(&fileLimitReader{file, limit})
	for {
		char, _, err := text.ReadRune()
		if err == io.EOF {
			return false, nil
		}
		if err != nil || !unicode.IsSpace(char) {
			return err == nil, err
		}
	}
}

func secureOpenWorkspaceFile(path string, limit int64) (*os.File, os.FileInfo, error) {
	file, info, err := secureOpenWorkspaceRead(path)
	if err != nil {
		return nil, nil, err
	}
	if info.IsDir() {
		err = errSpecialFilePath()
	} else if info.Size() > limit {
		err = errFileTooLarge
	}
	if err != nil {
		_ = file.Close()
		return nil, nil, err
	}
	return file, info, nil
}

// openInRoot opens a regular file, or a folder, of root. Like the functions above it neither
// waits nor follows a link in the last part of name.
func openInRoot(root *os.Root, name string, folder bool) (*os.File, error) {
	before, err := root.Lstat(name)
	if err != nil {
		return nil, err
	}
	if before.IsDir() != folder || !folder && !before.Mode().IsRegular() {
		return nil, errNotRegularFile
	}
	file, err := root.OpenFile(name, os.O_RDONLY|openNonblock, 0)
	if err != nil {
		return nil, err
	}
	if opened, err := file.Stat(); err != nil || !os.SameFile(before, opened) {
		_ = file.Close()
		return nil, errFileChanged
	}
	return file, nil
}

// readInRoot returns the content of a regular file of root with at most limit bytes.
func readInRoot(root *os.Root, name string, limit int64) ([]byte, error) {
	file, err := openInRoot(root, name, false)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	if info.Size() > limit {
		return nil, errFileTooLarge
	}
	return io.ReadAll(&fileLimitReader{file, limit})
}

// fileLimitReader fails at its limit instead of ending there. The size of a file is no
// protection, because it can grow while it is read.
type fileLimitReader struct {
	reader io.Reader
	left   int64
}

func (r *fileLimitReader) Read(p []byte) (int, error) {
	if r.left < 0 {
		return 0, errFileTooLarge
	}
	if int64(len(p)) > r.left {
		p = p[:r.left+1]
	}
	n, err := r.reader.Read(p)
	if r.left -= int64(n); r.left < 0 {
		return n - 1, errFileTooLarge
	}
	return n, err
}

// hashFile returns the hash as it stands in the manifests of apps and widgets, and the size.
func hashFile(reader io.Reader, limit int64) (string, int64, error) {
	hash := sha256.New()
	n, err := io.Copy(hash, &fileLimitReader{reader, limit})
	return "sha256:" + hex.EncodeToString(hash.Sum(nil)), n, err
}

func secureWriteWorkspaceFile(path string, content []byte) (os.FileInfo, error) {
	file, err := openFileNoFollow(path, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return nil, err
	}
	writeErr := func() error {
		if _, err := file.Write(content); err != nil {
			return err
		}
		if err := file.Sync(); err != nil {
			return err
		}
		return nil
	}()
	info, statErr := file.Stat()
	closeErr := file.Close()
	if writeErr != nil {
		return nil, writeErr
	}
	if statErr != nil {
		return nil, statErr
	}
	if closeErr != nil {
		return nil, closeErr
	}
	_ = os.Chmod(path, 0o600)
	return info, nil
}
