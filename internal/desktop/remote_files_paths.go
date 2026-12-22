package desktop

import (
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path"
	"regexp"
	"strings"
)

// The two roots of the file endpoints.
const (
	remoteRootHome       = "home"
	remoteRootFilesystem = "filesystem"
)

// driveLetterPattern matches a Windows drive prefix such as `C:` in a remote path segment.
var driveLetterPattern = regexp.MustCompile(`^[A-Za-z]:`)

var errSFTPWindowsAbsolutePath = errors.New("absolute Windows or UNC paths are not allowed; use a path relative to the remote home")

// parseRemoteRoot reports whether raw selects the whole file system.
func parseRemoteRoot(raw string) (filesystem bool, err error) {
	switch raw {
	case "", remoteRootHome:
		return false, nil
	case remoteRootFilesystem:
		return true, nil
	}
	return false, newFileAccessError(http.StatusBadRequest, codeInvalidRoot, "unknown root; use \"home\" or \"filesystem\"")
}

// normalizeSFTPRemotePath checks the syntax of a path from the client. With
// filesystem it returns an absolute path, otherwise one relative to the remote
// home ("." is the home itself). Protected system folders are refused later by
// the SFTP backend, which knows where the path really is.
func normalizeSFTPRemotePath(raw string, filesystem bool) (string, error) {
	p := strings.TrimSpace(raw)
	if p == "" {
		return "", fmt.Errorf("remote path is required")
	}
	p = strings.ReplaceAll(p, "\\", "/")
	// Check UNC on the raw path (path.Clean collapses `//`). A bare `//` (or
	// `\\`) still means the root; a host after it does not.
	if strings.HasPrefix(p, "//") && strings.Trim(p, "/") != "" {
		return "", errSFTPWindowsAbsolutePath
	}
	if strings.ContainsRune(p, 0) {
		return "", fmt.Errorf("remote path contains invalid character")
	}
	if strings.HasPrefix(p, "~") {
		return "", fmt.Errorf("remote home shortcuts are not allowed")
	}
	if sftpPathHasParentSegment(p) {
		return "", fmt.Errorf("remote path traversal is not allowed")
	}
	cleaned := path.Clean("/" + strings.TrimLeft(p, "/"))
	// Check the drive on the cleaned path so `./C:/x` cannot slip through.
	if first, _, _ := strings.Cut(strings.TrimPrefix(cleaned, "/"), "/"); driveLetterPattern.MatchString(first) {
		// Win32-OpenSSH shows the drives below "/" as /C:/...
		if !filesystem || !strings.HasPrefix(p, "/") || len(first) != 2 {
			return "", errSFTPWindowsAbsolutePath
		}
	}
	if filesystem {
		return cleaned, nil
	}
	if cleaned == "/" {
		return ".", nil
	}
	return strings.TrimPrefix(cleaned, "/"), nil
}

func sftpPathHasParentSegment(raw string) bool {
	for _, part := range strings.Split(raw, "/") {
		if part == ".." {
			return true
		}
	}
	return false
}

// isSensitiveSFTPAbsolutePath ignores case, as the file system of macOS does.
// There /etc and /var/run are links into /private.
func isSensitiveSFTPAbsolutePath(cleaned string) bool {
	lower := strings.ToLower(cleaned)
	for _, root := range []string{"/etc", "/root", "/proc", "/sys", "/dev", "/run", "/var/run", "/private/etc", "/private/var/run"} {
		if lower == root || strings.HasPrefix(lower, root+"/") {
			return true
		}
	}
	return false
}

func blockedPathError() *fileAccessError {
	return newFileAccessError(http.StatusForbidden, codePathBlocked, "remote path is outside the allowed SFTP workspace")
}

// checkSystemFolder is the one system folder rule of both roots. p is absolute
// or home-relative; home is "" when the server did not tell it.
func checkSystemFolder(p, home string) error {
	abs := p
	switch {
	case path.IsAbs(p):
		abs = path.Clean(p)
	case home != "":
		abs = path.Join(home, p)
	default:
		cleaned := path.Clean(p)
		if cleaned == ".." || strings.HasPrefix(cleaned, "../") {
			return blockedPathError() // above an unknown home: could be anywhere
		}
		abs = path.Clean("/" + cleaned)
	}
	if !isSensitiveSFTPAbsolutePath(abs) {
		return nil
	}
	// The home exception must not apply to a home of "/", which holds everything.
	if home != "" && home != "/" && (abs == home || strings.HasPrefix(abs, home+"/")) {
		return nil
	}
	return blockedPathError()
}

// ---- symbolic links ----

const (
	maxSymlinkHops       = 10 // links followed at the last component of a write
	maxSymlinkExpansions = 40 // links met while resolving a target with ".."
	maxLinkTargetBytes   = 4096
)

var errTooManyLinks = errors.New("too many levels of symbolic links")

// linkReader is what resolving a symbolic link needs from the server.
type linkReader interface {
	Lstat(p string) (os.FileInfo, error)
	ReadLink(p string) (string, error)
}

// readLink is the only way a link target gets in. A server must not make us
// work through an endless one.
func readLink(r linkReader, p string) (string, error) {
	target, err := r.ReadLink(p)
	if err != nil {
		return "", err
	}
	if len(target) > maxLinkTargetBytes {
		return "", fmt.Errorf("%w: link target too long", errTooManyLinks)
	}
	return target, nil
}

// linkDestination returns where the link at link (absolute or home-relative)
// points. Without ".." the server resolves the folders of the result like the
// kernel does; with ".." they are resolved here first, because "dir/.." is not
// "." when dir is itself a link.
func linkDestination(r linkReader, link, target, home string) (string, error) {
	// Win32-OpenSSH may report a target as C:\dir\file.
	if driveLetterPattern.MatchString(target) {
		target = "/" + strings.ReplaceAll(target, `\`, "/")
	} else if len(home) > 2 && driveLetterPattern.MatchString(home[1:]) {
		target = strings.ReplaceAll(target, `\`, "/")
	}
	if target == "" {
		return "", fmt.Errorf("symbolic link %q has an empty target", link)
	}
	dir := path.Dir(link)
	if !sftpPathHasParentSegment(target) {
		if path.IsAbs(target) {
			return path.Clean(target), nil
		}
		return path.Join(dir, target), nil
	}
	full := target
	if !path.IsAbs(target) {
		if !path.IsAbs(dir) && home != "" {
			dir = path.Join(home, dir)
		}
		full = dir + "/" + target
	}
	return resolvePhysicalPath(r, full)
}

// resolvePhysicalPath resolves every component of p but the last one the way
// the server's kernel would. A relative result stays relative to the home.
func resolvePhysicalPath(r linkReader, p string) (string, error) {
	rooted := path.IsAbs(p)
	queue := strings.Split(p, "/")
	var stack []string
	join := func(extra ...string) string {
		joined := path.Join(append(append([]string{}, stack...), extra...)...)
		if rooted {
			return "/" + joined
		}
		if joined == "" {
			return "."
		}
		return joined
	}
	expansions := 0
	for len(queue) > 0 {
		part := queue[0]
		queue = queue[1:]
		switch part {
		case "", ".":
			continue
		case "..":
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			} else if !rooted {
				return "", blockedPathError() // leaves an unknown home
			}
			continue
		}
		if len(queue) == 0 {
			// The last component is left to the caller's hop loop.
			return join(part), nil
		}
		candidate := join(part)
		info, err := r.Lstat(candidate)
		if err != nil {
			return "", err
		}
		if info.Mode()&fs.ModeSymlink == 0 {
			stack = append(stack, part)
			continue
		}
		if expansions++; expansions > maxSymlinkExpansions {
			return "", errTooManyLinks
		}
		target, err := readLink(r, candidate)
		if err != nil {
			return "", err
		}
		if path.IsAbs(target) {
			rooted, stack = true, nil
		}
		queue = append(strings.Split(target, "/"), queue...)
	}
	return join(), nil
}
