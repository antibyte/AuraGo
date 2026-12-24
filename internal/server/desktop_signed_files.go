package server

import (
	"bytes"
	"context"
	"fmt"
	"io/fs"
	"net/http"
	"path"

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
// the refusal itself. For a signed app it also returns the checked content and a
// request whose desktopFileReader only hands out checked files.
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
	if app == nil {
		ok, reason, err := svc.VerifyGeneratedAssetIntegrity(r.Context(), relPath)
		if err != nil {
			return fail(err)
		}
		if !ok {
			return refuse(reason)
		}
		return r, nil, true
	}
	content, info, reason := app.Read(relPath)
	if reason != "" {
		return refuse(reason)
	}
	read := desktopFileReadFunc(func(rel string) ([]byte, fs.FileInfo, error) {
		if rel == relPath {
			return content, info, nil
		}
		data, dataInfo, reason := app.Read(rel)
		if reason != "" {
			return nil, nil, fmt.Errorf("desktop asset integrity check failed: %s", reason)
		}
		return data, dataInfo, nil
	})
	r = r.WithContext(context.WithValue(r.Context(), desktopFileReaderKey{}, read))
	return r, &desktopSignedFile{relPath: relPath, content: content, info: info}, true
}

// desktopFileReader returns the checked reader of a signed app request, or the
// plain root-bound reader of the desktop directory.
func desktopFileReader(r *http.Request, desktopDir string) desktopFileReadFunc {
	if read, ok := r.Context().Value(desktopFileReaderKey{}).(desktopFileReadFunc); ok {
		return read
	}
	return func(rel string) ([]byte, fs.FileInfo, error) { return readRootBoundFile(desktopDir, rel) }
}
