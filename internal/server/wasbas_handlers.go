package server

// The WasBas HTTP API (Part 0 section 5). check, build and format compute on the request body.
// Builds can reuse a short-lived in-memory response. Reference and examples serve embedded data. The runner page
// is the document of the sandboxed iframe (wasbas_runner.go). Every route is gated like the other
// desktop app routes. A read-only desktop can still check, build and run programs. Saving
// requires write permission. Agent generation, host calls and backend export have separate
// administrator and desktop operation checks. Disconnecting cancels ongoing computations.

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	"aurago/internal/wasbas/examples"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/service"
)

const (
	wasbasCheckPath     = "/api/wasbas/check"
	wasbasBuildPath     = "/api/wasbas/build"
	wasbasFormatPath    = "/api/wasbas/format"
	wasbasReferencePath = "/api/wasbas/reference"
	wasbasExamplesPath  = "/api/wasbas/examples"
	wasbasRunnerPath    = "/api/desktop/wasbas/runner"
)

// Request limits (P2-18).
const (
	// wasbasProjectBodyLimit bounds a check or build body.
	wasbasProjectBodyLimit = 4 << 20

	// wasbasFormatBodyLimit bounds a format body: one source of up to 2 MiB plus the JSON around it.
	wasbasFormatBodyLimit = 2<<20 + 64<<10

	// wasbasMaxRequestFiles is project.MaxFiles .bas files plus wasbas.json. The service applies
	// the .bas limit itself; this cap bounds the entries a request can carry at all.
	wasbasMaxRequestFiles = 201

	// wasbasMaxPathBytes is the longest path project.ValidatePath accepts.
	wasbasMaxPathBytes = 240
)

type wasbasCheckRequest struct {
	Files []service.File `json:"files"`
	Entry string         `json:"entry"`
}

type wasbasBuildRequest struct {
	Files   []service.File `json:"files"`
	Entry   string         `json:"entry"`
	Profile string         `json:"profile"`
	SIMD    bool           `json:"simd,omitempty"`
}

type wasbasFormatRequest struct {
	Path string `json:"path"`
	Text string `json:"text"`
}

// wasbasErrorBody is the body of every WasBas error answer: {"error":"<code>"}, plus a message
// for request errors.
type wasbasErrorBody struct {
	Error   string `json:"error"`
	Message string `json:"message,omitempty"`
}

func registerWasBasRoutes(mux *http.ServeMux, s *Server) {
	mux.Handle("/api/wasbas/install", requireAdmin(s, handleWasBasInstall(s)))
	mux.Handle("/api/wasbas/launch", requireAdmin(s, handleWasBasLaunch(s)))
	library := &wasbasLibrary{server: s}
	mux.Handle("/api/wasbas/generate/options", requireAdmin(s, handleWasBasGenerationOptions(s)))
	mux.Handle("/api/wasbas/preview", requireAdmin(s, handleWasBasPreview(s)))
	mux.Handle("/api/wasbas/generate", requireAdmin(s, handleWasBasGenerate(s, library)))
	mux.Handle("/api/wasbas/library/search", requireAdmin(s, http.HandlerFunc(library.search)))
	mux.Handle("/api/wasbas/library/file", requireAdmin(s, http.HandlerFunc(library.file)))
	mux.Handle("/api/wasbas/library/preview", requireAdmin(s, http.HandlerFunc(library.preview)))
	mux.HandleFunc(wasbasCheckPath, handleWasBasCheck(s))
	mux.HandleFunc(wasbasBuildPath, handleWasBasBuild(s))
	mux.HandleFunc(wasbasFormatPath, handleWasBasFormat(s))
	mux.HandleFunc(wasbasReferencePath, handleWasBasReference(s))
	mux.HandleFunc(wasbasExamplesPath, handleWasBasExamples(s))
	mux.HandleFunc(wasbasExamplesPath+"/", handleWasBasExample(s))
	mux.HandleFunc(wasbasRunnerPath, handleWasBasRunner(s))
	mux.HandleFunc(wasbasAssetPath, handleWasBasAsset(s))
	mux.HandleFunc(wasbasSavePath, handleWasBasSave(s))
	registerWasBasHost(mux, s)
	registerWasBasModels(mux, s)
	registerWasBasSpeech(mux, s)
}

// handleWasBasCheck serves POST /api/wasbas/check. The body is {"files":[{"path","text"}],
// "entry":"main.bas"} (entry optional); the answer is service.CheckResponse: the diagnostics and
// the symbol index of the project.
func handleWasBasCheck(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodPost) {
			return
		}
		var req wasbasCheckRequest
		if !decodeWasBasJSON(w, r, &req, wasbasProjectBodyLimit) || !wasbasFileCountOK(w, req.Files) {
			return
		}
		p, err := service.Project(req.Files, req.Entry)
		if err != nil {
			writeWasBasRequestError(w, err)
			return
		}
		writeWasBasJSON(w, http.StatusOK, service.Check(r.Context(), p))
	}
}

// handleWasBasBuild serves POST /api/wasbas/build. The body is the check body plus an optional
// "profile" (debug, ide or release, empty means ide) and an optional "simd"
// capability for Release. The answer is service.BuildResponse. A
// program with errors is a 200 answer with ok false and its diagnostics.
func handleWasBasBuild(s *Server) http.HandlerFunc {
	return newWasBasBuildCache().handler(s)
}

func (c *wasbasBuildCache) handler(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodPost) {
			return
		}
		var req wasbasBuildRequest
		if !decodeWasBasJSON(w, r, &req, wasbasProjectBodyLimit) || !wasbasFileCountOK(w, req.Files) {
			return
		}
		profile, err := service.ParseProfile(req.Profile)
		if err != nil {
			writeWasBasRequestError(w, err)
			return
		}
		p, err := service.Project(req.Files, req.Entry)
		if err != nil {
			writeWasBasRequestError(w, err)
			return
		}
		simd := req.SIMD && profile == ir.ProfileRelease
		scope, ok := wasbasBuildScope(s, r)
		if !ok {
			writeWasBasJSON(w, http.StatusOK, c.build(r.Context(), p, profile, simd))
			return
		}
		body := c.response(r.Context(), scope, p, profile, simd)
		if r.Context().Err() != nil {
			return
		}
		if body == nil {
			writeWasBasError(w, http.StatusInternalServerError, "internal", "")
			return
		}
		writeWasBasBody(w, http.StatusOK, body)
	}
}

// handleWasBasFormat serves POST /api/wasbas/format. The body is {"path":"main.bas","text":"..."}
// (path optional, it only names the file in diagnostics); the answer is service.FormatResponse.
func handleWasBasFormat(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodPost) {
			return
		}
		var req wasbasFormatRequest
		if !decodeWasBasJSON(w, r, &req, wasbasFormatBodyLimit) {
			return
		}
		if req.Path == "" {
			req.Path = "main.bas"
		}
		if !validWasBasFormatPath(req.Path) {
			writeWasBasError(w, http.StatusBadRequest, "bad_path", "The path must be valid UTF-8 without NUL and at most 240 bytes long.")
			return
		}
		writeWasBasJSON(w, http.StatusOK, service.Format(req.Path, req.Text))
	}
}

// wasbasAllow gates a WasBas route: a session or a desktop:read token with the read operation
// (P2-19), then the method. A wrong method answers 405 with Allow listing the accepted methods.
func wasbasAllow(s *Server, w http.ResponseWriter, r *http.Request, methods ...string) bool {
	if !requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead) {
		return false
	}
	for _, m := range methods {
		if r.Method == m {
			return true
		}
	}
	w.Header().Set("Allow", strings.Join(methods, ", "))
	writeWasBasError(w, http.StatusMethodNotAllowed, "method_not_allowed", "")
	return false
}

// decodeWasBasJSON reads exactly one JSON value of at most limit bytes into dst and rejects
// unknown fields. On failure it has answered already: 413 too_large when the body passed the
// limit, 400 invalid_json otherwise.
func decodeWasBasJSON(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	err := dec.Decode(dst)
	if err == nil {
		// Only white space may follow the value.
		if extra := dec.Decode(&struct{}{}); !errors.Is(extra, io.EOF) {
			err = extra
			if err == nil {
				err = errors.New("wasbas: more than one JSON value")
			}
		}
	}
	if err == nil {
		return true
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeWasBasError(w, http.StatusRequestEntityTooLarge, "too_large", "")
	} else {
		writeWasBasError(w, http.StatusBadRequest, "invalid_json", "")
	}
	return false
}

// wasbasFileCountOK answers 400 too_many_files when a request carries more entries than a
// project can hold (P2-18).
func wasbasFileCountOK(w http.ResponseWriter, files []service.File) bool {
	if len(files) <= wasbasMaxRequestFiles {
		return true
	}
	writeWasBasError(w, http.StatusBadRequest, "too_many_files", "A project sends at most 200 .bas files plus wasbas.json.")
	return false
}

// writeWasBasRequestError answers a service error: a RequestError is the client's fault (400 with
// its code); anything else breaks the service contract and answers 500.
func writeWasBasRequestError(w http.ResponseWriter, err error) {
	var reqErr *service.RequestError
	if errors.As(err, &reqErr) {
		writeWasBasError(w, http.StatusBadRequest, reqErr.Code, reqErr.Message)
		return
	}
	writeWasBasError(w, http.StatusInternalServerError, "internal", "The request could not be processed.")
}

// writeWasBasJSON answers value as JSON with Cache-Control: no-store.
func writeWasBasJSON(w http.ResponseWriter, status int, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		writeWasBasError(w, http.StatusInternalServerError, "internal", "")
		return
	}
	writeWasBasBody(w, status, body)
}

func writeWasBasError(w http.ResponseWriter, status int, code, message string) {
	body, _ := json.Marshal(wasbasErrorBody{Error: code, Message: message})
	writeWasBasBody(w, status, body)
}

func writeWasBasBody(w http.ResponseWriter, status int, body []byte) {
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

// validWasBasFormatPath reports whether a format path is short, valid UTF-8 and free of NUL. The
// path is echoed into every diagnostic, so it must stay small.
func validWasBasFormatPath(p string) bool {
	return len(p) <= wasbasMaxPathBytes && utf8.ValidString(p) && !strings.ContainsRune(p, 0)
}

// wasbasExampleList is the answer of GET /api/wasbas/examples.
type wasbasExampleList struct {
	Examples []examples.Summary `json:"examples"`
}

// wasbasExampleDetail is the answer of GET /api/wasbas/examples/<id>: the summary fields, then
// the project files (wasbas.json, src/main.bas) and, for a 3D demo, its assets (path and base64
// data, P6-15; omitted when there are none).
type wasbasExampleDetail struct {
	examples.Summary
	Files  []service.File   `json:"files"`
	Assets []examples.Asset `json:"assets,omitempty"`
}

// handleWasBasReference serves GET|HEAD /api/wasbas/reference?lang=en|de: the language reference
// the editor uses for completion and hover (any other lang is English). The ETag comes from
// reference.JSON; a matching If-None-Match answers 304 without a body.
func handleWasBasReference(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet, http.MethodHead) {
			return
		}
		body, etag := reference.JSON(r.URL.Query().Get("lang"))
		h := w.Header()
		h.Set("ETag", etag)
		h.Set("Cache-Control", "private, no-cache")
		if ecalcETagMatches(r.Header.Get("If-None-Match"), etag) {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		h.Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet {
			_, _ = w.Write(body)
		}
	}
}

// handleWasBasExamples serves GET /api/wasbas/examples?lang=: the demo gallery in Order, with
// localized titles and descriptions, falling back to English per field.
func handleWasBasExamples(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet) {
			return
		}
		list := examples.List(r.URL.Query().Get("lang"))
		if list == nil {
			list = []examples.Summary{}
		}
		writeWasBasJSON(w, http.StatusOK, wasbasExampleList{Examples: list})
	}
}

// handleWasBasExample serves GET /api/wasbas/examples/<id>?lang=: one demo with its project
// files. An unknown id answers 404 not_found.
func handleWasBasExample(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet) {
			return
		}
		id := strings.TrimPrefix(r.URL.Path, wasbasExamplesPath+"/")
		if id == "" || strings.Contains(id, "/") {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		detail, ok := examples.Get(id, r.URL.Query().Get("lang"))
		if !ok {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		files := make([]service.File, 0, len(detail.Files))
		for _, f := range detail.Files {
			files = append(files, service.File{Path: f.Path, Text: f.Text})
		}
		writeWasBasJSON(w, http.StatusOK, wasbasExampleDetail{Summary: detail.Summary, Files: files, Assets: detail.Assets})
	}
}
