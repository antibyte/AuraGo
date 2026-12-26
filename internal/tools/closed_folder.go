package tools

import (
	"context"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"

	"aurago/internal/config"
)

// ClosedFolder is a folder that only another tool may use. secureResolve lets the file
// tools into all of agent_workspace, and the desktop lies in there. While a context carries
// a closed folder, a tool that takes paths of its own must not read, search, copy or change
// anything in it. It travels with the context, because the same tools work for other chats.
//
// The dispatcher of the agent looks at the arguments of every call (ClosedFolderCheck.Find).
// A tool that finds files by itself has to ask Skips for what it comes upon.
type ClosedFolder struct {
	Path string
	// Answer tells the caller what to use instead. named is the path of the call, file the
	// same place below the folder ("." is the folder itself), or "" if named contains it.
	Answer func(named, file string) string
}

type closedFolderKey struct{}

func WithClosedFolder(ctx context.Context, folder ClosedFolder) context.Context {
	return context.WithValue(ctx, closedFolderKey{}, folder)
}

// ClosedFolderCheck looks paths up for one call and remembers what it saw; it is not made
// for use by several goroutines. A nil check lets everything pass.
type ClosedFolderCheck struct {
	folder   ClosedFolder
	names    []string // of the folder: as configured and without links
	info     os.FileInfo
	same     map[string]bool   // whether a path is the folder itself
	resolved map[string]string // paths without links
	missing  map[string]bool   // paths with nothing there
	starts   []toolPathStart
	above    string // agent_workspace
}

// toolPathStart is a folder where a relative path can start. Some tools give it a name of
// their own, as in "workdir/report.pdf".
type toolPathStart struct{ name, folder string }

// ClosedFolderFrom returns nil if no folder is closed for ctx.
func ClosedFolderFrom(ctx context.Context) *ClosedFolderCheck {
	if ctx == nil {
		return nil
	}
	folder, _ := ctx.Value(closedFolderKey{}).(ClosedFolder)
	path, err := filepath.Abs(folder.Path)
	if strings.TrimSpace(folder.Path) == "" || err != nil {
		return nil
	}
	check := &ClosedFolderCheck{folder: folder, names: protectedPathCandidates(path), same: map[string]bool{}, resolved: map[string]string{}, missing: map[string]bool{}}
	check.info, _ = os.Stat(path)
	return check
}

// Answer is the reply to a call that names a path in or above the folder.
func (c *ClosedFolderCheck) Answer(named, file string) string {
	if runes := []rune(named); len(runes) > maxClosedFolderEcho {
		named = string(runes[:maxClosedFolderEcho]) + "…"
	}
	return c.folder.Answer(named, file)
}

const maxClosedFolderEcho = 200

// Holds reports whether path lies in the folder, whatever it is called there.
func (c *ClosedFolderCheck) Holds(path string) bool {
	_, held := c.Locate(path)
	return held
}

// Skips reports whether a search has to leave out what it came upon: the folder itself or a
// link into it. An ordinary file can only be in there if the search went in.
func (c *ClosedFolderCheck) Skips(path string, mode fs.FileMode) bool {
	return c != nil && !mode.IsRegular() && c.Holds(path)
}

// skipWalked leaves out what a walk came upon.
func skipWalked(entry interface{ IsDir() bool }) error {
	if entry.IsDir() {
		return filepath.SkipDir
	}
	return nil
}

// Below reports whether the folder lies somewhere below path.
func (c *ClosedFolderCheck) Below(path string) bool {
	place, inside := c.Inside(path)
	return inside && place != "."
}

// Inside returns where the folder lies in root, in slash form and with the names on the
// disk: "." means that all of root is in it.
func (c *ClosedFolderCheck) Inside(root string) (string, bool) {
	if c == nil || root == "" {
		return "", false
	}
	if c.Holds(root) {
		return ".", true
	}
	spellings := c.spellings(root)
	for _, name := range slices.Backward(c.names) {
		for _, spelling := range spellings {
			if rel, err := filepath.Rel(spelling, name); err == nil && filepath.IsLocal(rel) {
				return filepath.ToSlash(rel), true
			}
		}
	}
	if len(spellings) == 0 {
		return "", false
	}
	info, err := os.Stat(root)
	if err != nil {
		return "", false
	}
	for _, name := range slices.Backward(c.names) {
		for dir := filepath.Dir(name); ; dir = filepath.Dir(dir) {
			if above, err := os.Stat(dir); err == nil && os.SameFile(above, info) {
				rel, _ := filepath.Rel(dir, name)
				return filepath.ToSlash(rel), true
			}
			if dir == filepath.Dir(dir) {
				break
			}
		}
	}
	return "", false
}

// Locate returns the place of path below the folder, in slash form.
func (c *ClosedFolderCheck) Locate(path string) (string, bool) {
	if c == nil || path == "" {
		return "", false
	}
	spellings := c.spellings(path)
	for _, spelling := range spellings {
		if file, held := c.named(spelling); held {
			return file, true
		}
	}
	// A short name, another way to write the drive or a second mount lead to the same folder.
	for _, spelling := range spellings {
		for dir := spelling; ; dir = filepath.Dir(dir) {
			if c.isFolder(dir) {
				rel, _ := filepath.Rel(dir, spelling)
				return filepath.ToSlash(rel), true
			}
			if dir == filepath.Dir(dir) {
				break
			}
		}
	}
	return "", false
}

// named is Locate for a clean path that has the name of the folder in it.
func (c *ClosedFolderCheck) named(path string) (string, bool) {
	for _, name := range c.names {
		if pathHasProtectedPrefix(name, path) {
			rel, err := filepath.Rel(name, path)
			if err != nil {
				rel = "."
			}
			return filepath.ToSlash(rel), true
		}
	}
	return "", false
}

func (c *ClosedFolderCheck) isFolder(path string) bool {
	same, known := c.same[path]
	if !known && c.info != nil && !c.missing[path] {
		info, err := os.Stat(path)
		same = err == nil && os.SameFile(info, c.info)
		c.same[path] = same
	}
	return same
}

// spellings returns path cleaned and where it leads. Not every tool cleans a path before it
// opens it, and then a ".." after a link starts from the target of the link.
func (c *ClosedFolderCheck) spellings(path string) []string {
	clean := filepath.Clean(path)
	if !filepath.IsAbs(clean) || isPathOnOtherHost(clean) {
		return nil
	}
	found := []string{clean, c.resolve(clean)}
	if strings.Contains(path, "..") {
		volume := filepath.VolumeName(path)
		step := volume + string(filepath.Separator)
		for _, name := range strings.FieldsFunc(path[len(volume):], func(r rune) bool { return r < 0x80 && os.IsPathSeparator(uint8(r)) }) {
			if name == ".." {
				step = c.resolve(step)
			}
			step = filepath.Join(step, name)
		}
		found = append(found, c.resolve(step))
	}
	return found
}

// resolve follows the links in a clean path. What does not exist stays as it is.
func (c *ClosedFolderCheck) resolve(path string) string {
	if target, known := c.resolved[path]; known {
		return target
	}
	target, parent := path, filepath.Dir(path)
	if parent != path {
		target = filepath.Join(c.resolve(parent), filepath.Base(path))
	}
	// An argument can have thousands of words with a slash. Below nothing there is nothing.
	if c.missing[parent] {
		c.missing[path], c.resolved[path] = true, target
		return target
	}
	info, err := os.Lstat(path)
	c.missing[path] = err != nil
	// A junction of Windows is neither a folder nor a file here.
	if err == nil && !info.IsDir() && !info.Mode().IsRegular() {
		if followed, err := secureResolveFinalPath(path); err == nil {
			target = filepath.Clean(followed)
		} else if link, err := os.Readlink(path); err == nil { // to something that is not there yet
			if !filepath.IsAbs(link) {
				link = filepath.Join(c.resolve(parent), link)
			}
			target = filepath.Clean(link)
		}
	}
	c.resolved[path] = target
	return target
}

// isPathOnOtherHost reports a Windows network path. Looking at one would contact the host.
func isPathOnOtherHost(path string) bool {
	volume := filepath.ToSlash(filepath.VolumeName(path))
	rest, ok := strings.CutPrefix(volume, "//")
	if !ok {
		return false
	}
	if device, found := strings.CutPrefix(rest, "?/"); found {
		if rest, found = cutPrefixFold(device, "UNC/"); !found {
			return false
		}
	}
	host, _, _ := strings.Cut(rest, "/")
	own, _ := os.Hostname()
	return !slices.ContainsFunc([]string{"", ".", "?", "localhost", "127.0.0.1", own}, func(name string) bool { return strings.EqualFold(name, host) })
}

func cutPrefixFold(s, prefix string) (string, bool) {
	if len(s) < len(prefix) || !strings.EqualFold(s[:len(prefix)], prefix) {
		return s, false
	}
	return s[len(prefix):], true
}

const longestPath = 32767 // bytes, on any system

// Find looks for a path into the folder in one argument of a tool. Tools do not agree on
// where a relative path starts, so every folder they start at counts. With mustExist only
// a path that is there counts: in a field for text the same words are usually no path.
func (c *ClosedFolderCheck) Find(cfg *config.Config, value string, mustExist bool) (file string, found bool) {
	if c == nil || strings.TrimSpace(value) == "" {
		return "", false
	}
	if len(value) > longestPath { // some tools shorten "a/../b" before they open it
		if value = filepath.Clean(strings.ReplaceAll(strings.TrimSpace(value), `\`, "/")); len(value) > longestPath {
			return "", false
		}
	}
	paths, uncertain := c.argumentPaths(cfg, strings.TrimSpace(value))
	if !mustExist { // the usual spelling needs no look at the disk
		for _, path := range paths {
			if file, found = c.named(filepath.Clean(path)); found {
				return file, true
			}
		}
	}
	for i, path := range append(paths, uncertain...) {
		if file, found = c.Locate(path); !found {
			continue
		}
		if mustExist || i >= len(paths) {
			if _, err := os.Lstat(path); err != nil {
				continue
			}
		}
		return file, true
	}
	return "", false
}

// Encloses reports whether an argument names a folder with the closed one below it. Only
// the workdir counts as the start: for a remote tool "/" is something else.
func (c *ClosedFolderCheck) Encloses(cfg *config.Config, value string) bool {
	if c == nil || strings.TrimSpace(value) == "" {
		return false
	}
	path := strings.TrimSuffix(strings.TrimSpace(value), "...") // a pattern for Go packages
	if !filepath.IsAbs(path) {
		path = filepath.Join(cfg.Directories.WorkspaceDir, path)
	}
	return c.Below(path)
}

// argumentPaths returns what the tools can make of a path in an argument. uncertain are
// readings that only a few tools have; elsewhere the same words can mean something else.
func (c *ClosedFolderCheck) argumentPaths(cfg *config.Config, value string) (paths, uncertain []string) {
	if rest, ok := cutPrefixFold(value, "file:"); ok {
		rest = strings.TrimPrefix(strings.TrimLeft(filepath.ToSlash(rest), "/"), "localhost/")
		if decoded, err := url.PathUnescape(rest); err == nil {
			value = decoded
			if runtime.GOOS != "windows" {
				value = "/" + decoded
			}
		}
	}
	if filepath.Separator != '\\' {
		value = strings.ReplaceAll(value, `\`, "/")
	}
	paths = append(paths, absolutePath(value))
	if filepath.IsAbs(value) {
		paths = append(paths, value)
	}
	slashed := strings.TrimLeft(filepath.ToSlash(value), "/")
	for _, from := range c.pathStarts(cfg) {
		paths = appendToolPath(paths, from.folder, value)
		if rest, ok := strings.CutPrefix(slashed, from.name); ok && from.name != "" {
			paths = appendToolPath(paths, from.folder, rest)
		}
	}
	// browser_automation starts at agent_workspace, where "virtual_desktop/x" is a path.
	return paths, []string{filepath.Join(c.above, value)}
}

func appendToolPath(paths []string, folder, value string) []string {
	path := filepath.Join(folder, value)
	if strings.Contains(value, "..") { // not cleaned, see spellings
		path = folder + string(filepath.Separator) + value
	}
	if slices.Contains(paths, path) {
		return paths
	}
	return append(paths, path)
}

func (c *ClosedFolderCheck) pathStarts(cfg *config.Config) []toolPathStart {
	if c.starts != nil {
		return c.starts
	}
	var workdir string
	workdir, c.above = filesystemRoots(cfg.Directories.WorkspaceDir)
	add := func(name, folder string) {
		if folder != "" {
			c.starts = append(c.starts, toolPathStart{name, absolutePath(folder)})
		}
	}
	add("workdir/", workdir)
	add("", cfg.Directories.WorkspaceDir)
	add("", ".")
	add("", filepath.Dir(c.above)) // "agent_workspace/workdir/report.pdf"
	add("data/", cfg.Directories.DataDir)
	add("", cfg.Tools.DocumentCreator.OutputDir)
	// If this is so, the tools for websites cannot be used at all, and for the others a name
	// does not start there.
	if !c.InHomepages(cfg) {
		add("workspace/", cfg.Homepage.WorkspacePath)
	}
	return c.starts
}

// InHomepages reports whether the folder of the websites lies in the closed one or around it.
func (c *ClosedFolderCheck) InHomepages(cfg *config.Config) bool {
	if c == nil || cfg.Homepage.WorkspacePath == "" {
		return false
	}
	_, inside := c.Inside(absolutePath(cfg.Homepage.WorkspacePath))
	return inside
}

func absolutePath(path string) string {
	if absolute, err := filepath.Abs(path); err == nil {
		return absolute
	}
	return path
}
