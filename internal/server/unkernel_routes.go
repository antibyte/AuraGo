package server

import (
	"io/fs"
	"net/http"

	"aurago/internal/unkernel"
	"aurago/internal/webassets"
)

// unkernelFiles is the vendored unkernel page in the web asset set (assets/web-assets.json root ui/unkernel).
var unkernelFiles fs.FS = webassets.Namespace("ui/unkernel")

// registerUnkernelRoutes serves the browser Linux page at /unkernel/ (internal/unkernel). registerUIRoutes calls it
// before its recovery check, so a full server without the asset set answers 503 with the usual message; the standalone
// asset-recovery server (RunAssetRecovery) serves only its recovery UI and answers 404 here as everywhere else. The
// session gate is the generic auth middleware; /unkernel/ is in no bypass list.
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
