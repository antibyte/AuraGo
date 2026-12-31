package desktopbackup

import (
	"errors"
	"fmt"
	"regexp"
	"runtime"
	"strings"
)

// Archive layout of the desktop part.
const (
	PrefixDesktop      = "desktop/"
	PrefixFiles        = PrefixDesktop + "files/"
	PrefixCYDProjects  = PrefixDesktop + "cyd/"
	PrefixGameProjects = PrefixDesktop + "games/"
	PrefixCYDBlobs     = PrefixDesktop + "cyd_blobs/"
	PrefixCYDArtifacts = PrefixDesktop + "cyd_artifacts/"
	PrefixGameBlobs    = PrefixDesktop + "game_blobs/"
	IndexPath          = PrefixDesktop + "index.jsonl"

	// RestoreDirName is the restore's own folder inside each root; no archive
	// entry may write into it.
	RestoreDirName = ".aurago-restore"
	// DataLockName is the lock file a running AuraGo holds in data folders. No
	// backup carries it.
	DataLockName = "aurago-data.lock"
)

// Kinds of archive entries; Project.Kind and Blob.Kind use the same values.
const (
	KindFile        = "file"
	KindCYDProject  = "cyd_project"
	KindGameProject = "game_project"
	KindCYDBlob     = "cyd_blob"
	KindCYDArtifact = "cyd_artifact"
	KindGameBlob    = "game_blob"
	KindIndex       = "index"
)

// ErrPath marks an archive path outside the desktop layout.
var ErrPath = errors.New("invalid desktop archive path")

// IsDataLock reports the base name of a data folder lock.
func IsDataLock(name string) bool { return strings.EqualFold(name, DataLockName) }

// Item is a parsed archive path. Rel is the path below the workspace (file),
// the project folder (projects) or the build folder (artifacts), and
// "<aa>/<sha256>" for blobs. It is "" for a project or build folder itself.
type Item struct {
	Kind, Slug, Build, SHA256, Rel string
}

var (
	cydSlugPattern  = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,49}$`) // cydcreator slugPattern
	gameSlugPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
	buildIDPattern  = regexp.MustCompile(`^ccb_[A-Za-z0-9_-]{1,60}$`) // cydcreator validBuildID
	sha256Pattern   = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

// KindOf parses and strictly validates an archive path. It checks only the
// rules of every system; Destination adds those of the running one.
func KindOf(archivePath string) (Item, error) {
	invalid := func() (Item, error) { return Item{}, fmt.Errorf("%w: %q", ErrPath, archivePath) }
	if archivePath == IndexPath {
		return Item{Kind: KindIndex}, nil
	}
	if err := checkStructure(archivePath); err != nil {
		return Item{}, fmt.Errorf("%w: %w", ErrPath, err)
	}
	parts := strings.SplitN(archivePath, "/", 4)
	if len(parts) < 3 || parts[0]+"/" != PrefixDesktop {
		return invalid()
	}
	rest := strings.TrimPrefix(archivePath, parts[0]+"/"+parts[1]+"/")
	name, below, _ := strings.Cut(rest, "/")
	switch parts[0] + "/" + parts[1] + "/" {
	case PrefixFiles:
		if strings.EqualFold(name, RestoreDirName) {
			return invalid()
		}
		return Item{Kind: KindFile, Rel: rest}, nil
	case PrefixCYDProjects:
		if cydSlugPattern.MatchString(name) {
			return Item{Kind: KindCYDProject, Slug: name, Rel: below}, nil
		}
	case PrefixGameProjects:
		if gameSlugPattern.MatchString(name) {
			return Item{Kind: KindGameProject, Slug: name, Rel: below}, nil
		}
	case PrefixCYDArtifacts:
		if buildIDPattern.MatchString(name) {
			return Item{Kind: KindCYDArtifact, Build: name, Rel: below}, nil
		}
	case PrefixCYDBlobs, PrefixGameBlobs:
		if sha256Pattern.MatchString(below) && name == below[:2] {
			kind := KindCYDBlob
			if parts[1]+"/" == strings.TrimPrefix(PrefixGameBlobs, PrefixDesktop) {
				kind = KindGameBlob
			}
			return Item{Kind: kind, SHA256: below, Rel: rest}, nil
		}
	}
	return invalid()
}

// Destination returns the live root of an archive entry and the slash path
// below it, checked for the running system. The index has no destination.
func Destination(r Roots, archivePath string) (root, rel string, err error) {
	item, err := KindOf(archivePath)
	if err != nil {
		return "", "", err
	}
	join := func(parts ...string) string {
		return strings.TrimSuffix(strings.Join(parts, "/"), "/")
	}
	switch item.Kind {
	case KindFile:
		root, rel = r.Workspace, item.Rel
	case KindCYDProject:
		root, rel = r.Workspace, join("CYD", item.Slug, item.Rel)
	case KindGameProject:
		root, rel = r.Games, join("Games", item.Slug, item.Rel)
	case KindCYDBlob:
		root, rel = r.CYDData, join("blobs", item.Rel)
	case KindCYDArtifact:
		root, rel = r.CYDData, join("artifacts", item.Build, item.Rel)
	case KindGameBlob:
		root, rel = r.GameData, join("game_maker_blobs", item.Rel)
	default:
		return "", "", fmt.Errorf("%w: %q has no destination", ErrPath, archivePath)
	}
	if root == "" {
		return "", "", fmt.Errorf("%w: no folder is configured for %q", ErrPath, archivePath)
	}
	if err := CheckPath(rel, runtime.GOOS); err != nil {
		return "", "", err
	}
	return root, rel, nil
}
