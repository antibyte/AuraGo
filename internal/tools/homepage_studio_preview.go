package tools

import (
	"database/sql"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// OpenHomepageStudioPreview binds a read-only preview to the registered project
// and its static output. Framework source trees require a built index.
func OpenHomepageStudioPreview(cfg HomepageConfig, db *sql.DB, id int64) (*os.Root, error) {
	site, err := homepageSiteStatusLookup(db, id)
	if err != nil || site.Status == "archived" || !homepageSiteInWorkspace(site, cfg) {
		return nil, fs.ErrNotExist
	}
	project, err := NormalizeHomepageProjectIdentity(site.ProjectDir, false)
	if err != nil || project != site.ProjectDir || homepageNonPublicArtifact(project) || hereNowSensitivePath(project) || hereNowSkipDirectory(project) {
		return nil, fs.ErrNotExist
	}
	root, err := openHomepageBuildRoot(cfg, project, ".")
	if err != nil {
		return nil, fs.ErrNotExist
	}
	defer root.Close()
	dirs := []string{"out", "dist", "build", "public"}
	if _, err := root.Lstat("package.json"); os.IsNotExist(err) {
		dirs = append(dirs, ".")
	}
	for _, dir := range dirs {
		candidate, err := openHomepageDirectory(root, dir)
		if err != nil {
			continue
		}
		if info, err := candidate.Lstat("index.html"); err == nil && info.Mode().IsRegular() {
			return candidate, nil
		}
		candidate.Close()
	}
	return nil, fs.ErrNotExist
}

// ReadHomepageStudioPreview applies the publication path and secret filters to
// individual browser assets. It follows no links and does not list directories.
func ReadHomepageStudioPreview(root *os.Root, rel string) ([]byte, error) {
	const maxBytes = 25 << 20
	if !fs.ValidPath(rel) || !filepath.IsLocal(filepath.FromSlash(rel)) || strings.ContainsAny(rel, "\\:") ||
		homepageNonPublicArtifact(rel) || hereNowSensitivePath(rel) || hereNowSkipDirectory(rel) {
		return nil, fs.ErrNotExist
	}
	if homepageStripsTrailingDots {
		for _, segment := range strings.Split(rel, "/") {
			if strings.TrimRight(segment, ". ") != segment {
				return nil, fs.ErrNotExist
			}
		}
	}
	parent, err := openHomepageDirectory(root, path.Dir(rel))
	if err != nil {
		return nil, fs.ErrNotExist
	}
	defer parent.Close()
	name := path.Base(rel)
	info, err := parent.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxBytes {
		return nil, fs.ErrNotExist
	}
	file, err := parent.Open(name)
	if err != nil {
		return nil, fs.ErrNotExist
	}
	defer file.Close()
	if opened, err := file.Stat(); err != nil || !os.SameFile(info, opened) {
		return nil, fs.ErrNotExist
	}
	data, err := io.ReadAll(io.TeeReader(io.LimitReader(file, maxBytes+1), &hereNowSecretScanner{}))
	if err != nil || len(data) > maxBytes {
		return nil, fs.ErrNotExist
	}
	return data, nil
}
