package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/forma"
	"aurago/internal/security"
)

var errFormaRequest = errors.New("invalid Forma request")

func formaError(err error) (int, string, string) {
	switch {
	case errors.Is(err, errFormaDisabled):
		return http.StatusServiceUnavailable, "disabled", "Forma is disabled."
	case errors.Is(err, errFormaReadonly):
		return http.StatusForbidden, "read_only", "Forma is read-only."
	case errors.Is(err, errFormaDenied):
		return http.StatusForbidden, "permission_denied", "This Forma operation needs an explicit grant."
	case errors.Is(err, errFormaRevoked), errors.Is(err, context.Canceled):
		return http.StatusConflict, "cancelled", "The operation was cancelled or its permission changed."
	case errors.Is(err, context.DeadlineExceeded):
		return http.StatusGatewayTimeout, "timeout", "The Forma operation timed out."
	case errors.Is(err, forma.ErrBusy), errors.Is(err, errFormaJobBusy):
		return http.StatusConflict, "busy", "Forma is busy. Try again shortly."
	case errors.Is(err, forma.ErrNotFound):
		return http.StatusNotFound, "not_found", "The Forma model or revision was not found."
	case errors.Is(err, forma.ErrConflict):
		return http.StatusConflict, "revision_conflict", "The model changed. Reload the latest revision and retry."
	case errors.Is(err, forma.ErrRotateUnsupported):
		return http.StatusUnprocessableEntity, "rotate_unsupported", "This model cannot be rotated as a whole."
	case errors.Is(err, forma.ErrInvalidSource):
		return http.StatusUnprocessableEntity, "invalid_source", "Forma could not build the source."
	case errors.Is(err, budget.ErrCompletionBudgetBlocked):
		return http.StatusTooManyRequests, "budget_blocked", "The model budget is exhausted."
	case errors.Is(err, budget.ErrCompletionBudgetUnavailable):
		return http.StatusServiceUnavailable, "budget_unavailable", "The model budget is unavailable."
	case errors.Is(err, forma.ErrLimit):
		return http.StatusUnprocessableEntity, "resource_limit", "The source or geometry exceeds a Forma resource limit."
	case errors.Is(err, errFormaRequest), errors.Is(err, forma.ErrInvalidRequest), errors.Is(err, forma.ErrInvalidFormat):
		return http.StatusBadRequest, "invalid_request", "Check the Forma arguments."
	case errors.Is(err, errFormaRoute):
		return http.StatusServiceUnavailable, "provider_unavailable", "The configured Forma model route is unavailable."
	case errors.Is(err, errFormaModelLimit):
		return http.StatusUnprocessableEntity, "model_limit", "The request or response exceeded the model's token limit."
	case errors.Is(err, errFormaModelResponse):
		return http.StatusBadGateway, "model_response_invalid", "The model did not return a usable, complete response."
	case errors.Is(err, errFormaModelRequest):
		return http.StatusBadGateway, "model_request_failed", "The request to the model provider failed."
	case errors.Is(err, errFormaNoBuild):
		return http.StatusUnprocessableEntity, "agent_no_build", "The model did not produce a valid Forma build."
	case errors.Is(err, errFormaOffline):
		return http.StatusServiceUnavailable, "unavailable", "The Forma library or runtime is unavailable."
	default:
		return http.StatusInternalServerError, "internal_error", "Forma could not complete this operation."
	}
}

func writeFormaJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func writeFormaError(w http.ResponseWriter, err error, inspection *forma.Inspection) {
	status, code, message := formaError(err)
	result := map[string]any{"code": code, "error": message}
	if inspection != nil && (code == "invalid_source" || code == "resource_limit" || code == "rotate_unsupported") {
		result["inspection"] = inspection
	}
	writeFormaJSON(w, status, result)
}

func decodeFormaRequest(w http.ResponseWriter, r *http.Request, dest any) bool {
	contentType, _, mediaErr := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaErr != nil || contentType != "application/json" {
		writeFormaJSON(w, http.StatusUnsupportedMediaType, map[string]string{"code": "invalid_request", "error": "Content-Type must be application/json."})
		return false
	}
	// JSON can escape each source byte to six characters (backslash, u, 00XX);
	// the rest covers the other fields.
	r.Body = http.MaxBytesReader(w, r.Body, 6*forma.MaxSourceBytes+16384)
	data, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeFormaJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"code": "resource_limit", "error": "The Forma request is too large."})
		} else {
			writeFormaError(w, errFormaRequest, nil)
		}
		return false
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if !utf8.Valid(data) || !bytes.HasPrefix(bytes.TrimSpace(data), []byte("{")) || dec.Decode(dest) != nil || dec.Decode(new(json.RawMessage)) != io.EOF {
		writeFormaError(w, errFormaRequest, nil)
		return false
	}
	return true
}

// Forma uses a signed owner session, or a direct local browser when login is
// disabled. A forwarded address or a remotely named Host never proves locality.
func (s *Server) formaBrowserOwner(r *http.Request) bool {
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return false
	}
	if cfg.Auth.Enabled {
		return IsAuthenticated(r, cfg.Auth.SessionSecret)
	}
	if cfg.Server.HTTPS.BehindProxy || cfg.SecurityProxy.Enabled {
		return false
	}
	for _, header := range []string{"Forwarded", "X-Forwarded-For", "X-Forwarded-Host", "X-Forwarded-Proto", "X-Real-IP"} {
		if r.Header.Get(header) != "" {
			return false
		}
	}
	peer, _, _ := net.SplitHostPort(r.RemoteAddr)
	local := net.ParseIP(peer).IsLoopback()
	host := r.Host
	if split, _, err := net.SplitHostPort(host); err == nil {
		host = split
	}
	return local && (strings.EqualFold(host, "localhost") || net.ParseIP(strings.Trim(host, "[]")).IsLoopback())
}

func (s *Server) formaChatOwner(r *http.Request, bearerScope string) bool {
	raw, bearer := bearerCredential(r.Header.Get("Authorization"))
	if bearer {
		if bearerScope == desktopScopeAdmin {
			return desktopTokenHasScope(s, raw, bearerScope)
		}
		return requestHasAdmin(s, r)
	}
	return s.formaBrowserOwner(r) && checkCSRFOriginWithPolicy(r, true)
}

func formaBearerScope(method, path string) string {
	if method == http.MethodPost {
		switch path {
		case "/api/forma/inspect":
			return desktopScopeRead
		case "/api/forma/selftest":
			return desktopScopeAdmin
		}
	}
	return desktopMethodScope(method)
}

func (s *Server) formaRoute(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		_, bearer := bearerCredential(r.Header.Get("Authorization"))
		if !bearer && !s.formaBrowserOwner(r) {
			writeFormaJSON(w, http.StatusUnauthorized, map[string]string{"code": "unauthorized", "error": "An authenticated owner session is required."})
			return
		}
		if !authenticateDesktopPermission(s, w, r, formaBearerScope(r.Method, r.URL.Path)) {
			return
		}
		if !bearer && !isSafeMethod(r.Method) && !checkCSRFOriginWithPolicy(r, true) {
			writeFormaJSON(w, http.StatusForbidden, map[string]string{"code": "invalid_origin", "error": "An authenticated same-origin request is required."})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		handler(w, r.WithContext(ctx))
	}
}

func (s *Server) registerFormaRoutes(mux *http.ServeMux) {
	route := func(pattern string, handler http.HandlerFunc) {
		mux.HandleFunc(pattern, s.formaRoute(handler))
	}
	write := func(pattern string, handler http.HandlerFunc) {
		route(pattern, func(w http.ResponseWriter, r *http.Request) {
			if checkDesktopOperation(s, w, r, desktopWrite) {
				handler(w, r)
			}
		})
	}
	route("GET /api/forma/status", s.handleFormaStatus)
	route("POST /api/forma/selftest", s.handleFormaSelftest)
	route("GET /api/forma/reference", s.handleFormaReference)
	route("POST /api/forma/inspect", s.handleFormaInspect)
	route("GET /api/forma/models", s.handleFormaList)
	write("POST /api/forma/models", s.handleFormaSaveModel)
	route("GET /api/forma/models/{id}", s.handleFormaReadModel)
	write("PUT /api/forma/models/{id}", s.handleFormaSaveModel)
	write("PATCH /api/forma/models/{id}", s.handleFormaRename)
	write("DELETE /api/forma/models/{id}", s.handleFormaDelete)
	route("GET /api/forma/models/{id}/revisions", s.handleFormaHistory)
	write("POST /api/forma/models/{id}/restore", s.handleFormaRestore)
	write("POST /api/forma/models/{id}/rotate", s.handleFormaRotate)
	route("GET /api/forma/models/{id}/artifacts/{format}", s.handleFormaDownload)
	write("POST /api/forma/models/{id}/save", s.handleFormaDesktopSave)
	write("POST /api/forma/jobs", s.handleFormaJobStart)
	route("GET /api/forma/jobs/{id}", s.handleFormaJobRead)
	route("GET /api/forma/jobs/{id}/preview/{format}", s.handleFormaJobPreview)
	route("DELETE /api/forma/jobs/{id}", s.handleFormaJobCancel)
}

func (s *Server) handleFormaStatus(w http.ResponseWriter, _ *http.Request) {
	cfg := s.ConfigSnapshot()
	var status config.FormaConfig
	if cfg != nil {
		status = cfg.Forma
		status.Enabled = status.Enabled && !cfg.EggMode.Enabled
		status.ReadOnly = status.ReadOnly || cfg.VirtualDesktop.ReadOnly
		status.AgentRead = formaPolicy(cfg, formaChat, false) == nil
		status.AgentWrite = formaPolicy(cfg, formaChat, true) == nil
		status.GameMakerEnabled = formaPolicy(cfg, formaGameMaker, false) == nil
		status.StorymakerEnabled = formaPolicy(cfg, formaStorymaker, false) == nil
	}
	writeFormaJSON(w, http.StatusOK, struct {
		config.FormaConfig
		StudioAvailable bool `json:"studio_available"`
	}{status, formaPolicy(cfg, formaStudio, false) == nil})
}

func (s *Server) handleFormaSelftest(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaSelftest, false)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	build, err := acc.engine.Build(ctx, formaSmokeSource)
	if err == nil {
		err = acc.check(ctx)
	}
	if err != nil {
		writeFormaError(w, err, &build.Inspection)
		return
	}
	writeFormaJSON(w, http.StatusOK, map[string]any{"status": "ok", "engine": build.EngineVersion, "parts": len(build.Parts), "triangles": build.Triangles})
}

func (s *Server) handleFormaReference(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, false)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	ref, err := acc.engine.Reference(ctx, r.URL.Query().Get("topic"))
	if err == nil {
		err = acc.check(ctx)
	}
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	writeFormaJSON(w, http.StatusOK, map[string]string{"reference": ref})
}

func (s *Server) handleFormaInspect(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Source string `json:"source"`
	}
	if !decodeFormaRequest(w, r, &body) {
		return
	}
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, false)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	inspection, err := acc.engine.Inspect(ctx, body.Source)
	if err == nil {
		err = acc.check(ctx)
	}
	if err != nil {
		writeFormaError(w, err, &inspection)
		return
	}
	writeFormaJSON(w, http.StatusOK, map[string]any{"inspection": inspection})
}

func formaQueryInt(r *http.Request, field string, fallback, maxValue int) (int, error) {
	value := r.URL.Query().Get(field)
	if value == "" {
		return fallback, nil
	}
	i, err := strconv.Atoi(value)
	if err != nil || i < 0 || i > maxValue {
		return 0, errFormaRequest
	}
	return i, nil
}

func formaRevisionQuery(r *http.Request) (int, error) {
	return formaQueryInt(r, "revision", 0, 1<<31-1)
}

func (s *Server) handleFormaList(w http.ResponseWriter, r *http.Request) {
	limit, limitErr := formaQueryInt(r, "limit", 30, 50)
	offset, offsetErr := formaQueryInt(r, "offset", 0, 100000)
	query := r.URL.Query().Get("q")
	if limitErr != nil || offsetErr != nil || len(query) > 160 {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, false)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	models, err := acc.library.List(ctx, formaOwnerScope, query, limit, offset)
	if err == nil {
		err = acc.check(ctx)
	}
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	if models == nil {
		models = []forma.Model{}
	}
	writeFormaJSON(w, http.StatusOK, map[string]any{"models": models})
}

func (s *Server) handleFormaReadModel(w http.ResponseWriter, r *http.Request) {
	revision, err := formaRevisionQuery(r)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, false)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	model, err := acc.library.Get(ctx, formaOwnerScope, r.PathValue("id"), revision)
	if err == nil {
		err = acc.check(ctx)
	}
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	writeFormaJSON(w, http.StatusOK, model)
}

type formaModelInput struct {
	Name     string `json:"name"`
	Source   string `json:"source"`
	Revision int    `json:"revision"`
}

func (s *Server) handleFormaSaveModel(w http.ResponseWriter, r *http.Request) {
	var body formaModelInput
	if !decodeFormaRequest(w, r, &body) {
		return
	}
	id := r.PathValue("id")
	if (r.Method == http.MethodPut && (id == "" || body.Revision < 1)) || (r.Method == http.MethodPost && body.Revision != 0) {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, true)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	model, inspection, err := acc.buildAndSave(ctx, id, body.Revision, body.Name, body.Source)
	if err != nil {
		writeFormaError(w, err, &inspection)
		return
	}
	status := http.StatusOK
	if id == "" {
		status = http.StatusCreated
	}
	writeFormaJSON(w, status, model)
}

func (s *Server) handleFormaHistory(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, false)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	revisions, err := acc.library.History(ctx, formaOwnerScope, r.PathValue("id"))
	if err == nil {
		err = acc.check(ctx)
	}
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	writeFormaJSON(w, http.StatusOK, map[string]any{"revisions": revisions})
}

func (s *Server) handleFormaRename(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name     string `json:"name"`
		Revision int    `json:"revision"`
	}
	if !decodeFormaRequest(w, r, &body) {
		return
	}
	s.mutateFormaRevision(w, r, func(acc formaAccess) (any, error) {
		return acc.library.Rename(r.Context(), formaOwnerScope, r.PathValue("id"), body.Name, body.Revision)
	})
}

func (s *Server) handleFormaDelete(w http.ResponseWriter, r *http.Request) {
	revision, err := formaRevisionQuery(r)
	if err != nil || revision < 1 {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	s.mutateFormaRevision(w, r, func(acc formaAccess) (any, error) {
		return map[string]string{"status": "ok"}, acc.library.Delete(r.Context(), formaOwnerScope, r.PathValue("id"), revision)
	})
}

func (s *Server) handleFormaRestore(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Revision       int `json:"revision"`
		TargetRevision int `json:"target_revision"`
	}
	if !decodeFormaRequest(w, r, &body) {
		return
	}
	s.mutateFormaRevision(w, r, func(acc formaAccess) (any, error) {
		return acc.library.Restore(r.Context(), formaOwnerScope, r.PathValue("id"), body.TargetRevision, body.Revision)
	})
}

// handleFormaRotate turns the current revision as a whole and publishes the
// result as a new revision. The stored source builds, so only a scene that
// keeps every part and reaches the rotated bounds may be saved.
func (s *Server) handleFormaRotate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Revision int    `json:"revision"`
		Axis     string `json:"axis"`
		Degrees  int    `json:"degrees"`
	}
	if !decodeFormaRequest(w, r, &body) {
		return
	}
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, true)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	current, err := acc.library.Get(ctx, formaOwnerScope, r.PathValue("id"), 0)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	if body.Revision < 1 || current.Revision != body.Revision {
		writeFormaError(w, forma.ErrConflict, nil)
		return
	}
	source, err := forma.RotateSource(current.Source, current.Inspection, body.Axis, body.Degrees)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	if security.Scrub(source) != source {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	build, err := acc.engine.Build(ctx, source)
	if err != nil {
		if errors.Is(err, forma.ErrInvalidSource) || errors.Is(err, forma.ErrLimit) {
			err = fmt.Errorf("%w: %v", forma.ErrRotateUnsupported, err)
		}
		writeFormaError(w, err, &build.Inspection)
		return
	}
	if err := forma.VerifyRotation(current.Inspection, build.Inspection, body.Axis, body.Degrees); err != nil {
		writeFormaError(w, err, &build.Inspection)
		return
	}
	model, err := acc.save(ctx, forma.SaveRequest{ID: current.ID, ExpectedRevision: current.Revision, Source: source, Build: build})
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	writeFormaJSON(w, http.StatusOK, model)
}

func (s *Server) mutateFormaRevision(w http.ResponseWriter, r *http.Request, mutate func(formaAccess) (any, error)) {
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, true)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	var result any
	err = acc.publish(ctx, func() error {
		result, err = mutate(acc)
		return err
	})
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	writeFormaJSON(w, http.StatusOK, result)
}
