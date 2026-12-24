package server

import (
	"bytes"
	"context"
	"fmt"
	"io/fs"
	"net/http"
	"path"
	"strings"

	"aurago/internal/desktop"
)

type desktopFileReaderKey struct{}

// desktopFileReadFunc reads a file by its slash-separated desktop path.
type desktopFileReadFunc func(rel string) ([]byte, fs.FileInfo, error)

// desktopSignedFile is the checked content of the requested file of a signed app.
type desktopSignedFile struct {
	relPath string
	content []byte
	info    fs.FileInfo
}

func (f *desktopSignedFile) serve(w http.ResponseWriter, r *http.Request) {
	http.ServeContent(w, r, path.Base(f.relPath), f.info.ModTime(), bytes.NewReader(f.content))
}

// checkDesktopFile checks the integrity of a requested desktop file and writes
// the refusal itself. For a signed app it also returns the checked content. The
// returned request carries a desktopFileReader that hands out no unchecked file
// of a signed app.
func (s *Server) checkDesktopFile(w http.ResponseWriter, r *http.Request, svc *desktop.Service, desktopDir, relPath string) (*http.Request, *desktopSignedFile, bool) {
	fail := func(err error) (*http.Request, *desktopSignedFile, bool) {
		s.Logger.Warn("desktop file integrity check failed", "path", r.URL.Path, "error", err)
		http.NotFound(w, r)
		return r, nil, false
	}
	refuse := func(reason string) (*http.Request, *desktopSignedFile, bool) {
		http.Error(w, fmt.Sprintf("desktop asset integrity check failed: %s", reason), http.StatusConflict)
		return r, nil, false
	}
	app, err := svc.OpenSignedApp(r.Context(), relPath)
	if err != nil {
		return fail(err)
	}
	// The file server opens the literal path, which may differ from relPath.
	if literal := strings.TrimPrefix(r.URL.Path, "/files/desktop/"); app == nil && literal != relPath {
		if app, err = svc.OpenSignedApp(r.Context(), literal); err != nil {
			return fail(err)
		}
	}
	var signed *desktopSignedFile
	if app != nil {
		content, info, reason := app.Read()
		if reason != "" {
			return refuse(reason)
		}
		signed = &desktopSignedFile{relPath: relPath, content: content, info: info}
	} else {
		ok, reason, err := svc.VerifyWidgetIntegrity(r.Context(), relPath)
		if err != nil {
			return fail(err)
		}
		if !ok {
			return refuse(reason)
		}
	}
	ctx := r.Context()
	read := desktopFileReadFunc(func(rel string) ([]byte, fs.FileInfo, error) {
		if rel == relPath && signed != nil {
			return signed.content, signed.info, nil
		}
		// Every other file is judged by where it really lies.
		other, err := svc.OpenSignedApp(ctx, rel)
		if err != nil {
			return nil, nil, err
		}
		if other == nil {
			return readRootBoundFile(desktopDir, rel)
		}
		data, info, reason := other.Read()
		if reason != "" {
			return nil, nil, fmt.Errorf("desktop asset integrity check failed: %s", reason)
		}
		return data, info, nil
	})
	return r.WithContext(context.WithValue(ctx, desktopFileReaderKey{}, read)), signed, true
}

// desktopFileReader returns the checked reader of a desktop file request, or
// the plain root-bound reader of the desktop directory outside such a request.
func desktopFileReader(r *http.Request, desktopDir string) desktopFileReadFunc {
	if read, ok := r.Context().Value(desktopFileReaderKey{}).(desktopFileReadFunc); ok {
		return read
	}
	return func(rel string) ([]byte, fs.FileInfo, error) { return readRootBoundFile(desktopDir, rel) }
}
