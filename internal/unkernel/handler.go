// Package unkernel serves the vendored unkernel page (ui/unkernel/, design plans/2026-12-01-unkernel-design.md) at
// /unkernel/ with the headers the page needs: cross-origin isolation, its own CSP, byte ranges on the distro images
// and immutable caching for the pinned release files. The Linux itself runs in the user's browser.
package unkernel

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"path"
	"strings"
	"sync"

	"aurago/internal/webassets"
)

// Prefix is the URL path the page lives under (scripts/unkernel/patches/0001-base-path.patch).
const Prefix = "/unkernel/"

const immutableCache = "private, max-age=31536000, immutable"

// permissionsPolicy is the page's own Permissions-Policy. It grants exactly the features the desktop iframe's allow
// list names (ui/js/desktop/apps/unkernel.js, FRAME_ALLOW) to the page's own origin and keeps MIDI off like the main UI.
const permissionsPolicy = "display-capture=(self), fullscreen=(self), clipboard-read=(self), clipboard-write=(self), " +
	"camera=(self), microphone=(self), serial=(self), usb=(self), bluetooth=(self), midi=()"

// contentTypes is fixed: never the platform's MIME registry, never sniffed. Every extension of the ui/unkernel root in
// assets/web-assets.json needs an entry (TestEveryShippedExtensionHasAContentType).
var contentTypes = map[string]string{
	".html":        "text/html; charset=utf-8",
	".js":          "text/javascript; charset=utf-8",
	".mjs":         "text/javascript; charset=utf-8",
	".css":         "text/css; charset=utf-8",
	".json":        "application/json",
	".webmanifest": "application/manifest+json",
	".wasm":        "application/wasm",
	".gz":          "application/gzip",
	".erofs":       "application/octet-stream",
	".png":         "image/png",
	".svg":         "image/svg+xml",
	".woff2":       "font/woff2",
	".md":          "text/plain; charset=utf-8",
	".txt":         "text/plain; charset=utf-8",
}

// Options configure NewHandler. Zero values: the installed web asset set, always enabled, slog.Default().
type Options struct {
	Files   fs.FS
	Enabled func() bool
	Logger  *slog.Logger
}

type handler struct {
	files   fs.FS
	enabled func() bool
	logger  *slog.Logger

	policyMu sync.Mutex
	policy   string
}

// NewHandler returns the /unkernel/ handler. Register it for Prefix.
func NewHandler(opts Options) http.Handler {
	h := &handler{files: opts.Files, enabled: opts.Enabled, logger: opts.Logger}
	if h.files == nil {
		h.files = webassets.Namespace("ui/unkernel")
	}
	if h.enabled == nil {
		h.enabled = func() bool { return true }
	}
	if h.logger == nil {
		h.logger = slog.Default()
	}
	return h
}

// currentPolicy hashes the served index.html once per process. Without it (no asset set yet) the plain policy
// goes out uncached.
func (h *handler) currentPolicy() string {
	h.policyMu.Lock()
	defer h.policyMu.Unlock()
	if h.policy != "" {
		return h.policy
	}
	data, err := fs.ReadFile(h.files, "index.html")
	if err != nil {
		return Policy(nil)
	}
	h.policy = Policy(InlineScriptSources(data))
	return h.policy
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	header := w.Header()
	// The outer middlewares set the main UI's values before this handler runs; the page needs its own. Without a
	// Permissions-Policy is set, not deleted: for a same-origin document the header is the only gate (the iframe's
	// allow list does not narrow it), so deleting it would also lift the main UI's midi=() on this whole tree.
	header.Set("Permissions-Policy", permissionsPolicy)
	header.Del("Pragma")
	header.Del("Content-Security-Policy-Report-Only")
	header.Set("Content-Security-Policy", h.currentPolicy())
	header.Set("Cross-Origin-Opener-Policy", "same-origin")
	header.Set("Cross-Origin-Embedder-Policy", "require-corp")
	header.Set("Cross-Origin-Resource-Policy", "same-origin")
	header.Set("X-Frame-Options", "SAMEORIGIN")
	header.Set("X-Content-Type-Options", "nosniff")
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		header.Set("Allow", "GET, HEAD")
		writeText(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	if !h.enabled() {
		writeText(w, http.StatusForbidden, "The browser Linux (unkernel) is switched off: unkernel.enabled in the AuraGo configuration.")
		return
	}
	name, ok := strings.CutPrefix(r.URL.Path, Prefix)
	if !ok {
		http.NotFound(w, r)
		return
	}
	if name == "" {
		name = "index.html"
	}
	if name == "vm" || strings.HasPrefix(name, "vm/") {
		writePreviewFallback(w)
		return
	}
	if !fs.ValidPath(name) {
		http.NotFound(w, r)
		return
	}
	h.serveFile(w, r, name)
}

func (h *handler) serveFile(w http.ResponseWriter, r *http.Request, name string) {
	f, err := h.files.Open(name)
	if err != nil {
		h.writeOpenError(w, r, name, err)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		h.writeOpenError(w, r, name, err)
		return
	}
	if !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	content, ok := f.(io.ReadSeeker)
	if !ok {
		h.logger.Error("unkernel: page file cannot seek", "path", name)
		writeText(w, http.StatusInternalServerError, "internal error")
		return
	}
	header := w.Header()
	header.Set("Content-Type", contentTypeFor(name))
	if strings.HasPrefix(name, "release/") || strings.HasPrefix(name, "assets/") {
		header.Set("Cache-Control", immutableCache)
	} else {
		header.Set("Cache-Control", "private, no-cache")
	}
	// One strong ETag for 200, 206 and 304: the page reads the .erofs images with Range requests.
	header.Set("ETag", fmt.Sprintf(`"%x-%x"`, info.Size(), info.ModTime().UnixNano()))
	http.ServeContent(w, r, name, info.ModTime(), content)
}

func contentTypeFor(name string) string {
	base := path.Base(name)
	if strings.HasPrefix(strings.ToUpper(base), "LICENSE") {
		return "text/plain; charset=utf-8"
	}
	if ct, ok := contentTypes[strings.ToLower(path.Ext(base))]; ok {
		return ct
	}
	return "application/octet-stream"
}

func (h *handler) writeOpenError(w http.ResponseWriter, r *http.Request, name string, err error) {
	switch {
	case errors.Is(err, webassets.ErrUnavailable):
		writeText(w, http.StatusServiceUnavailable, webassets.ErrUnavailable.Error())
	case errors.Is(err, fs.ErrNotExist), errors.Is(err, fs.ErrInvalid):
		http.NotFound(w, r)
	default:
		h.logger.Warn("unkernel: cannot open page file", "path", name, "error", err)
		http.NotFound(w, r)
	}
}

func writeText(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, msg+"\n")
}

const previewFallback = `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Guest preview</title>
<body style="font:15px/1.5 system-ui,sans-serif;margin:2rem;max-width:42rem">
<h1 style="font-size:1.2rem">The guest preview needs the page's service worker</h1>
<p>Guest previews under /unkernel/vm/ are answered by the unkernel page's service worker in the browser that runs the
Linux. It is not active here: open <a href="/unkernel/">the Linux page</a>, start the Linux and open the preview from
it. Service workers need HTTPS or localhost.</p>
</body></html>
`

// writePreviewFallback answers /unkernel/vm/…: those requests belong to the page's service worker (scope
// /unkernel/vm/); the server only sees them when that worker is not active.
func writePreviewFallback(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusServiceUnavailable)
	_, _ = io.WriteString(w, previewFallback)
}
