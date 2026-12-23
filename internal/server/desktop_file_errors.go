package server

import (
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
)

// desktopServiceErrorText maps a desktop service error to what a client may see.
// Operating system errors carry absolute server paths, so only the service's own
// curated messages pass through; anything else from the OS stays in the log.
func desktopServiceErrorText(err error) (int, string) {
	var pathErr *fs.PathError
	var linkErr *os.LinkError
	var syscallErr *os.SyscallError
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return http.StatusNotFound, "File or folder not found"
	case errors.Is(err, fs.ErrPermission):
		slog.Warn("desktop file access denied by the operating system", "error", err)
		return http.StatusForbidden, "Access to this file is not allowed"
	case errors.As(err, &pathErr), errors.As(err, &linkErr), errors.As(err, &syscallErr):
		slog.Warn("desktop file operation failed", "error", err)
		return http.StatusBadRequest, "The file operation failed"
	default:
		return http.StatusBadRequest, err.Error()
	}
}

func writeDesktopServiceError(w http.ResponseWriter, err error) {
	status, message := desktopServiceErrorText(err)
	jsonError(w, message, status)
}

// writeDesktopUnavailable applies the same text rule when the desktop service
// cannot start; the status stays 503 whatever the cause.
func writeDesktopUnavailable(w http.ResponseWriter, err error) {
	_, message := desktopServiceErrorText(err)
	jsonError(w, message, http.StatusServiceUnavailable)
}
