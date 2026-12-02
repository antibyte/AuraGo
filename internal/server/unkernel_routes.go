package server

import (
	"io/fs"
	"net/http"

	"aurago/internal/unkernel"
	"aurago/internal/webassets"
)

// unkernelFiles is the vendored unkernel page in the web asset set (assets/web-assets.json root ui/unkernel).
var unkernelFiles fs.FS = webassets.Namespace("ui/unkernel")

// registerUnkernelRoutes serves the browser Linux page at /unkernel/ (internal/unkernel). It is registered in
// recovery mode too: without the asset set the handler answers 503 with the usual message. The session gate is the
// generic auth middleware; /unkernel/ is in no bypass list.
func (s *Server) registerUnkernelRoutes(mux *http.ServeMux) {
	mux.Handle("/unkernel/", s.unkernelHandler(unkernelFiles))
}

func (s *Server) unkernelHandler(files fs.FS) http.Handler {
	return unkernel.NewHandler(unkernel.Options{Files: files, Enabled: s.unkernelEnabled, Logger: s.Logger})
}

// unkernelEnabled reads unkernel.enabled from the current config snapshot, so a Config UI change applies at once.
func (s *Server) unkernelEnabled() bool {
	cfg := s.ConfigSnapshot()
	return cfg != nil && cfg.Unkernel.Enabled
}
