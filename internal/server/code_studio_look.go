package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strconv"
	"strings"
	"time"

	"aurago/internal/codehistory"
)

// What stands at a path, asked without following a link there. Everything that is about to
// replace or remove something asks this way: what a link leads to is another file, which
// stays where it is, and can hold secrets.

// codeStudioStanding is what stands at a path of a workspace.
type codeStudioStanding struct {
	codeStudioFileState
	Path string // without the links in the folders above; see codeStudioBackend.Look
}

// The reasons why a content is not in the local history. The page translates them. The
// first three are those of codehistory.Skip.
const (
	codeStudioLossSecret      = string(codehistory.SkipSecret)
	codeStudioLossLarge       = string(codehistory.SkipLarge)
	codeStudioLossBinary      = string(codehistory.SkipBinary)
	codeStudioLossLink        = "link"        // only where it leads would have to be kept
	codeStudioLossSpecial     = "special"     // a pipe, a socket or a device
	codeStudioLossRepository  = "repository"  // .git, with all commits of a project
	codeStudioLossLimit       = "limit"       // more than one request keeps
	codeStudioLossFull        = "full"        // the workspace has too many kept contents already
	codeStudioLossOff         = "off"         // the history is switched off
	codeStudioLossUnavailable = "unavailable" // the history does not work, or not fast enough
	codeStudioLossUnreadable  = "unreadable"  // the content could not be read
)

// refusal returns why the history does not take what stands at the path, "" if it does.
// It expects a file or a link, and files that were not read to be too large.
func (s codeStudioStanding) refusal(vpath string) string {
	switch {
	case s.Type == codehistory.TypeLink:
		return codeStudioLossLink
	case codehistory.IsSensitivePath(vpath) || codehistory.IsSensitivePath(s.Path):
		return codeStudioLossSecret
	case s.Content == nil:
		return codeStudioLossLarge
	}
	return codeStudioContentRefusal(s.Content)
}

func codeStudioContentRefusal(content []byte) string {
	switch {
	case int64(len(content)) > codehistory.DefaultLimits().VersionBytes:
		return codeStudioLossLarge
	case codehistory.IsBinary(content):
		return codeStudioLossBinary
	case codehistory.HasPrivateKey(string(content)):
		return codeStudioLossSecret
	}
	return ""
}

func codeStudioKeepable(content []byte) bool { return codeStudioContentRefusal(content) == "" }

// replaceable returns why a save cannot replace what stands at the path.
func (s codeStudioStanding) replaceable() error {
	switch {
	case !s.Exists:
		return codeStudioUnreadableError{codeStudioBadRequest("no such file or directory")}
	case !s.isFile():
		return codeStudioBadRequest("target must be a regular file, not a symlink or directory")
	case s.Content == nil:
		return codeStudioUnreadableError{errors.New("file exceeds size limit")}
	}
	return nil
}

// version is the content for the history, as it was before a change.
func (s codeStudioStanding) version(vpath string) codehistory.NewVersion {
	return codehistory.NewVersion{Path: vpath, RealPath: s.Path, Content: s.Content, Source: codehistory.SourceBaseline}
}

// codeStudioLookReason is the reason for a failure of Look.
func codeStudioLookReason(err error) string {
	if errors.Is(err, errCodeStudioSpecialFile) {
		return codeStudioLossSpecial
	}
	return codeStudioLossUnreadable
}

// ---- managed container ----

func (b *codeStudioLocalBackend) Look(ctx context.Context, vpath string, max int64) (codeStudioStanding, error) {
	result, err := b.h.docker.Exec(ctx, b.containerID, codeStudioPathCommand("look", vpath, strconv.FormatInt(max, 10)), 30*time.Second)
	if err != nil {
		return codeStudioStanding{}, fmt.Errorf("look at code studio file: %w", err)
	}
	if result.ExitCode != 0 {
		return codeStudioStanding{}, codeStudioBadRequest(strings.TrimSpace(result.Output))
	}
	var found struct {
		Type     string
		Mode     uint32
		Size     int64
		Modified int64
		Content  []byte
	}
	if err := json.Unmarshal([]byte(result.Output), &found); err != nil {
		return codeStudioStanding{}, fmt.Errorf("look at code studio file: %w", err)
	}
	standing := codeStudioStanding{Path: vpath} // the container does not go through linked folders
	state := &standing.codeStudioFileState
	switch found.Type {
	case "":
		return standing, nil
	case codeStudioThingFile:
		state.Modified = found.Modified
	case codeStudioThingFolder:
		state.Type = codehistory.TypeFolder
	case codeStudioThingLink:
		state.Type, found.Mode = codehistory.TypeLink, 0
	default:
		return codeStudioStanding{}, errCodeStudioSpecialFile
	}
	state.Exists, state.Mode, state.Size, state.Content = true, fs.FileMode(found.Mode).Perm(), found.Size, found.Content
	if state.Content != nil {
		state.SHA = codehistory.SHA256(state.Content)
	}
	return standing, nil
}

// ---- SSH ----

func (b *codeStudioSSHBackend) Look(ctx context.Context, vpath string, max int64) (codeStudioStanding, error) {
	var found codeStudioStanding
	err := b.sftpDo(ctx, true, func(files codeStudioSFTP) (err error) {
		found, err = b.look(files, vpath, max)
		return err
	})
	return found, err
}

func (b *codeStudioSSHBackend) look(files codeStudioSFTP, vpath string, max int64) (codeStudioStanding, error) {
	disk, path := &codeStudioSFTPDisk{b: b, files: files}, codeStudioRelativePath(vpath)
	state, err := lookAtCodeStudioFile(disk, path, max)
	found := codeStudioStanding{state, vpath}
	if err == nil && state.Exists {
		found.Path = codeStudioWorkspaceRoot + "/" + codeStudioDiskPath(disk, path)
	}
	return found, err
}

// realCodeStudioPath names a file without the links in the folders above it, which only
// SSH goes through.
func realCodeStudioPath(ctx context.Context, b codeStudioBackend, vpath string) string {
	if repo, ok := b.(codeStudioGitRepoBackend); ok {
		b = repo.codeStudioBackend
	}
	remote, ok := b.(*codeStudioSSHBackend)
	path := codeStudioRelativePath(vpath)
	if !ok || !strings.Contains(path, "/") {
		return vpath
	}
	real := vpath
	_ = remote.sftpDo(ctx, true, func(files codeStudioSFTP) error {
		real = codeStudioWorkspaceRoot + "/" + codeStudioDiskPath(&codeStudioSFTPDisk{b: remote, files: files}, path)
		return nil
	})
	return real
}

// ---- host ----

func (b codeStudioDesktopFiles) Look(_ context.Context, vpath string, max int64) (codeStudioStanding, error) {
	root, err := os.OpenRoot(b.svc.Config().WorkspaceDir)
	if err != nil {
		return codeStudioStanding{}, err
	}
	defer root.Close()
	state, err := lookAtCodeStudioFile(codeStudioRootDisk{root}, codeStudioRelativePath(vpath), max)
	return codeStudioStanding{state, vpath}, err
}
