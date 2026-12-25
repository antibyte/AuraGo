package server

import (
	"archive/tar"
	"bytes"
	"context"
	"crypto/rand"
	_ "embed"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	templates "aurago/internal/server/code_studio_templates"
)

// New folders for projects and clones. code_studio_new_folder.sh does the work inside the
// workspace, so that the container and SSH hosts behave the same and a lost connection
// cannot leave half a folder.

//go:embed code_studio_new_folder.sh
var codeStudioNewFolderSteps string

var codeStudioNewFolderScript = codeStudioProgram(codeStudioGitShell, `settings="`+strings.Join(codeStudioGitSettings, " ")+`"`, codeStudioNewFolderSteps)

const (
	// codeStudioNewFolderStage is the folder in which a new folder is prepared.
	codeStudioNewFolderStage = ".aurago-new"
	codeStudioNewFolderTime  = 2 * time.Minute
	codeStudioNewFolderClean = 20 * time.Second
)

// Exit codes of the script.
const (
	codeStudioNewFolderOutside   = 90
	codeStudioNewFolderTaken     = 91
	codeStudioNewFolderBusy      = 92
	codeStudioNewFolderDenied    = 94
	codeStudioNewFolderFull      = 95
	codeStudioNewFolderNoGit     = 96
	codeStudioNewFolderGitFailed = 97
	codeStudioNewFolderStopped   = 98
)

var (
	errCodeStudioFolderOutside = codeStudioProjectError(http.StatusBadRequest, "invalid_path", "Choose a folder inside the workspace. Links to other places are not followed.")
	errCodeStudioFolderTaken   = codeStudioProjectError(http.StatusConflict, "target_not_empty", "There is already something in this folder. Choose another one.")
	errCodeStudioFolderBusy    = codeStudioProjectError(http.StatusConflict, "target_busy", "Something else is being created in this folder. Wait until it is done.")
	errCodeStudioFolderDenied  = codeStudioProjectError(http.StatusConflict, "permission_denied", "The workspace does not allow a new folder here.")
	errCodeStudioFolderFull    = codeStudioProjectError(http.StatusInsufficientStorage, "disk_full", "The disk of this workspace is full.")
	errCodeStudioFolderNoGit   = codeStudioProjectError(http.StatusConflict, "git_not_installed", "Git is not installed in this workspace.")
)

func codeStudioProjectError(status int, code, message string) error {
	return &codeStudioRemoteError{Status: status, Code: code, Message: message}
}

// codeStudioNewFolderPath checks the name of a new folder and returns it relative to the
// workspace.
func codeStudioNewFolderPath(raw string) (string, error) {
	path := strings.ReplaceAll(strings.TrimSpace(raw), "\\", "/")
	if path == "" || len(path) > 1024 || !utf8.ValidString(path) || strings.ContainsFunc(path, unicode.IsControl) {
		return "", errCodeStudioFolderOutside
	}
	if !strings.HasPrefix(path, "/") {
		path = codeStudioWorkspaceRoot + "/" + path
	}
	path, err := sanitizeCodeStudioPath(path)
	if err != nil || path == codeStudioWorkspaceRoot {
		return "", errCodeStudioFolderOutside
	}
	rel := strings.TrimPrefix(path, codeStudioWorkspaceRoot+"/")
	for _, part := range strings.Split(rel, "/") {
		if len(part) > 255 || strings.EqualFold(part, ".git") || strings.EqualFold(part, codeStudioNewFolderStage) {
			return "", errCodeStudioFolderOutside
		}
	}
	return rel, nil
}

type codeStudioNewFolderKey struct {
	server            *Server
	workspace, target string
}

// codeStudioNewFolders holds the folders that are being created. The script has a claim of
// its own; this one answers without a round trip.
var codeStudioNewFolders sync.Map

// reserveNewFolder gives the folder to one caller at a time. The caller runs release once.
func (h codeStudioHandlers) reserveNewFolder(workspace, target string) (release func(), err error) {
	key := codeStudioNewFolderKey{h.server, workspace, target}
	if _, taken := codeStudioNewFolders.LoadOrStore(key, nil); taken {
		return nil, errCodeStudioFolderBusy
	}
	return sync.OnceFunc(func() { codeStudioNewFolders.Delete(key) }), nil
}

func execCodeStudioNewFolder(ctx context.Context, b codeStudioBackend, timeout time.Duration, stdin []byte, action, target, mark string, args ...string) error {
	_, err := codeStudioNewFolderOutput(ctx, b, timeout, stdin, action, target, mark, args...)
	return err
}

func codeStudioNewFolderOutput(ctx context.Context, b codeStudioBackend, timeout time.Duration, stdin []byte, action, target, mark string, args ...string) (string, error) {
	argv := append([]string{"sh", "-c", codeStudioNewFolderScript, "aurago-new-folder", action, b.Info().Root, target, mark}, args...)
	result, err := execCodeStudioOwned(ctx, b, argv, "", stdin, timeout)
	if err != nil {
		return "", err
	}
	return result.Output, codeStudioNewFolderFailure(result)
}

func codeStudioNewFolderFailure(result codeStudioExecResult) error {
	switch result.ExitCode {
	case 0:
		return nil
	case codeStudioNewFolderOutside:
		return errCodeStudioFolderOutside
	case codeStudioNewFolderTaken:
		return errCodeStudioFolderTaken
	case codeStudioNewFolderBusy:
		return errCodeStudioFolderBusy
	case codeStudioNewFolderDenied:
		return errCodeStudioFolderDenied
	case codeStudioNewFolderFull:
		return errCodeStudioFolderFull
	case codeStudioNewFolderNoGit:
		return errCodeStudioFolderNoGit
	case codeStudioNewFolderGitFailed:
		return codeStudioGitFailure(result)
	}
	detail, _ := capCodeStudioExecOutput(strings.TrimSpace(result.Output), 2000)
	return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "project_failed", Message: "The workspace could not create the folder.",
		Err: fmt.Errorf("new folder script exited with %d: %s", result.ExitCode, detail)}
}

// cleanCodeStudioNewFolder removes what the call with this mark left, if its process was
// killed. A call that still works is left alone: it finishes or cleans up by itself.
func cleanCodeStudioNewFolder(b codeStudioBackend, target, mark string) error {
	ctx, cancel := context.WithTimeout(context.Background(), codeStudioNewFolderClean)
	defer cancel()
	return execCodeStudioNewFolder(ctx, b, codeStudioNewFolderClean, nil, "clean", target, mark)
}

// createCodeStudioFolder writes files into a new folder, with a prepared first commit if
// git is set. It returns those of the programs that the workspace does not have.
func createCodeStudioFolder(ctx context.Context, b codeStudioBackend, target string, files []templates.File, git bool, programs []string) ([]string, error) {
	archive, err := codeStudioFolderArchive(files)
	if err != nil {
		return nil, err
	}
	mark, withGit := rand.Text(), ""
	if git {
		withGit = "git"
	}
	output, err := codeStudioNewFolderOutput(ctx, b, codeStudioNewFolderTime, archive, "create", target, mark, append([]string{withGit}, programs...)...)
	if err != nil {
		if coded := (*codeStudioRemoteError)(nil); !errors.As(err, &coded) || coded.Status >= http.StatusInternalServerError {
			// Nobody knows how the script ended.
			err = errors.Join(err, cleanCodeStudioNewFolder(b, target, mark))
		}
		return nil, err
	}
	missing := []string{}
	for _, line := range strings.Split(output, "\n") {
		if program, found := strings.CutPrefix(strings.TrimSpace(line), "missing: "); found {
			missing = append(missing, program)
		}
	}
	return missing, nil
}

func codeStudioFolderArchive(files []templates.File) ([]byte, error) {
	var archive bytes.Buffer
	writer := tar.NewWriter(&archive)
	now := time.Now()
	for _, file := range files {
		header := &tar.Header{Typeflag: tar.TypeReg, Name: file.Path, Mode: 0o644, Size: int64(len(file.Content)), ModTime: now, Format: tar.FormatUSTAR}
		if err := writer.WriteHeader(header); err != nil {
			return nil, fmt.Errorf("pack %s: %w", file.Path, err)
		}
		if _, err := writer.Write([]byte(file.Content)); err != nil {
			return nil, fmt.Errorf("pack %s: %w", file.Path, err)
		}
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("pack the project: %w", err)
	}
	return archive.Bytes(), nil
}
