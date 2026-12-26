package server

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	pathpkg "path"
	"slices"
	"strings"
	"time"

	"github.com/pkg/sftp"
)

// Moving and renaming. What already has the new name stays, unless the caller asks to
// replace it, and then its content goes into the history first.

// codeStudioOccupiedError refuses a move because something has the new name already. It
// matches errCodeStudioExists.
type codeStudioOccupiedError struct{ Type string } // one of codeStudioThing...

func (e codeStudioOccupiedError) Error() string {
	switch e.Type {
	case codeStudioThingFile, codeStudioThingFolder, codeStudioThingLink:
		return "A " + e.Type + " with this name already exists."
	}
	return "Something with this name already exists."
}

func (codeStudioOccupiedError) Is(target error) bool { return target == errCodeStudioExists }

func codeStudioThing(mode fs.FileMode) string {
	switch {
	case mode.IsRegular():
		return codeStudioThingFile
	case mode.IsDir():
		return codeStudioThingFolder
	case mode&fs.ModeSymlink != 0:
		return codeStudioThingLink
	}
	return codeStudioThingSpecial
}

func (h codeStudioHandlers) handleMoveFile(w http.ResponseWriter, r *http.Request) {
	if h.rejectReadOnly(w) {
		return
	}
	var body struct {
		OldPath string `json:"old_path"`
		NewPath string `json:"new_path"`
		Replace bool   `json:"replace"`
	}
	if !h.codeStudioBody(w, r, &body) {
		return
	}
	oldPath, ok := codeStudioPath(w, body.OldPath)
	if !ok {
		return
	}
	newPath, ok := codeStudioPath(w, body.NewPath)
	if !ok {
		return
	}
	if strings.HasPrefix(newPath, oldPath+"/") {
		refuseCodeStudio(w, http.StatusBadRequest, "invalid_path", "A folder cannot be moved into itself.")
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	ctx, ws := r.Context(), b.Info().ID
	var replaced *codeStudioRemoval
	if body.Replace && newPath != oldPath {
		replaced, _ = h.keepCodeStudioTarget(ctx, b, codeStudioRelativePath(newPath))
	}
	if err := b.Move(ctx, oldPath, newPath, body.Replace); err != nil {
		h.writeSaveError(w, err)
		return
	}
	h.notifyWorkspaceChange(ws, oldPath, newPath)
	kept := replaced.answer(ctx, false)
	h.moveCodeStudioHistory(ctx, ws, oldPath, newPath)
	h.forgetGitConsent(ctx, ws, oldPath, newPath)
	writeJSON(w, kept.in(map[string]any{"status": "ok", "old_path": oldPath, "new_path": newPath}))
}

// ---- managed container ----

func (b *codeStudioLocalBackend) Move(ctx context.Context, from, to string, replace bool) error {
	args := []string{to}
	if replace {
		args = append(args, "replace")
	}
	result, err := b.h.docker.Exec(ctx, b.containerID, codeStudioPathCommand("move", from, args...), 30*time.Second)
	switch {
	case err != nil:
		return err
	case result.ExitCode == codeStudioFileExists:
		return codeStudioOccupiedError{strings.TrimSpace(result.Output)}
	case result.ExitCode != 0:
		return codeStudioBadRequest(strings.TrimSpace(result.Output))
	}
	return nil
}

// ---- SSH ----

func (b *codeStudioSSHBackend) Move(ctx context.Context, from, to string, replace bool) error {
	src, err := b.remote(from)
	if err != nil {
		return err
	}
	dst, err := b.remote(to)
	if err != nil {
		return err
	}
	if src == b.root {
		return codeStudioBadRequest("cannot change workspace root")
	}
	if dst == b.root {
		return codeStudioBadRequest("cannot replace workspace root")
	}
	return b.sftpDo(ctx, false, func(files codeStudioSFTP) error {
		if err := b.confine(files, pathpkg.Dir(src)); err != nil {
			return err
		}
		if _, err := files.Lstat(src); err != nil || src == dst { // before any folder is created
			return codeStudioSFTPError(err, from)
		}
		if err := b.confine(files, pathpkg.Dir(dst)); err != nil {
			return err
		}
		if err := files.MkdirAll(pathpkg.Dir(dst)); err != nil {
			return codeStudioSFTPError(err, to)
		}
		if err := b.confine(files, pathpkg.Dir(dst)); err != nil {
			return err
		}
		return codeStudioSFTPError(files.Move(src, dst, replace), from)
	})
}

// Move renames a file or a folder. Something that has the new name is a
// codeStudioOccupiedError, unless it is to be replaced. No folder is replaced, and none
// replaces a file.
func (s codeStudioSFTP) Move(from, to string, replace bool) error {
	return s.do(func(client *sftp.Client) error {
		source, err := client.Lstat(from)
		if err != nil {
			return err
		}
		found, err := client.Lstat(to)
		switch {
		case codeStudioSFTPNotExist(err):
			return codeStudioSFTPMoveToFree(client, from, to)
		case err != nil:
			return err
		case codeStudioSFTPOtherSpelling(client, from, to):
			if client.PosixRename(from, to) == nil {
				return nil
			}
			return client.Rename(from, to)
		case !replace || found.IsDir() || source.IsDir():
			return codeStudioOccupiedError{codeStudioThing(found.Mode())}
		}
		return codeStudioSFTPReplace(client, from, to)
	})
}

// codeStudioSFTPMoveToFree leaves alone what gets the new name in this moment. RENAME of the
// protocol replaces nothing: OpenSSH gives a file its second name in one step of the system
// and removes the first one then. For a folder, and where there are no hard links, it looks
// first, and what appears between that and its rename is lost if it is a file or empty.
func codeStudioSFTPMoveToFree(client *sftp.Client, from, to string) error {
	err := client.Rename(from, to)
	if err == nil {
		return nil
	}
	if found, lookErr := client.Lstat(to); lookErr == nil {
		return codeStudioOccupiedError{codeStudioThing(found.Mode())}
	} else if !codeStudioSFTPNotExist(lookErr) {
		return err
	}
	// Linux allows no second name for a file of somebody else (fs.protected_hardlinks), but
	// a rename in a folder that is ours. This one has the same gap.
	if client.PosixRename(from, to) == nil {
		return nil
	}
	return err
}

// codeStudioSFTPOtherSpelling recognises a file that is found under its own new name,
// because the host does not tell upper and lower case apart. The folder lists only the name
// that it has.
func codeStudioSFTPOtherSpelling(client *sftp.Client, from, to string) bool {
	if from == to || !strings.EqualFold(from, to) || pathpkg.Dir(from) != pathpkg.Dir(to) {
		return false
	}
	entries, err := client.ReadDir(pathpkg.Dir(to))
	return err == nil && !slices.ContainsFunc(entries, func(entry fs.FileInfo) bool { return entry.Name() == pathpkg.Base(to) })
}

// codeStudioSFTPReplace gives a file the name of another one, which goes. A host without
// posix-rename has no single step for that: there the old file goes aside, and comes back
// if the new one cannot take its place.
func codeStudioSFTPReplace(client *sftp.Client, from, to string) error {
	err := client.PosixRename(from, to)
	var status *sftp.StatusError
	unsupported := errors.As(err, &status) && status.Code == uint32(sftp.ErrSSHFxOpUnsupported)
	if _, offered := client.HasExtension("posix-rename@openssh.com"); err == nil || offered && !unsupported {
		return err
	}
	aside := to + ".aurago-old-" + strings.ToLower(rand.Text()[:8])
	if err := client.Rename(to, aside); codeStudioSFTPNotExist(err) {
		return client.Rename(from, to)
	} else if err != nil {
		return err
	}
	if err := client.Rename(from, to); err != nil {
		if back := client.Rename(aside, to); back != nil {
			return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "replace_incomplete", Reason: pathpkg.Base(aside),
				Message: "The file could not be replaced. The previous one is still there and is now called " + pathpkg.Base(aside) + ".",
				Err:     fmt.Errorf("replace: %v; put back: %v", err, back)} // not wrapped: a lost connection must not hide the name
		}
		return err
	}
	_ = client.Remove(aside)
	return nil
}
