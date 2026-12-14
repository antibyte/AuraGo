package server

import (
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"

	"aurago/internal/wbapp"
	"aurago/internal/wbapp/native"
)

// Called inside the existing authenticated, write-gated export slot. No source,
// backend definition, signing credentials or user-selected host are needed.
func serveWasBasNative(w http.ResponseWriter, r *http.Request, target string) {
	name, err := url.PathUnescape(r.Header.Get("X-WasBas-Name"))
	ext := native.Extension(target)
	if err != nil || name == "" || ext == "" {
		writeWasBasError(w, 400, "invalid_export", "")
		return
	}
	page, err := io.ReadAll(http.MaxBytesReader(w, r.Body, wbapp.MaxPage))
	if err != nil {
		writeWasBasError(w, 400, "invalid_package", "")
		return
	}
	if r.Context().Err() != nil {
		return
	}
	data, err := native.Build(target, name, page)
	if errors.Is(err, native.ErrInvalid) {
		writeWasBasError(w, 400, "invalid_package", "")
		return
	}
	if err != nil {
		writeWasBasError(w, 500, "export_failed", "")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", map[string]string{
		".zip": "application/zip", ".exe": "application/octet-stream", ".apk": "application/vnd.android.package-archive",
	}[ext])
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", "attachment; filename=WasBas"+ext)
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	_, _ = w.Write(data)
}
