package server

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"aurago/internal/agent"
	"aurago/internal/fileutil"
	"aurago/internal/forma"
	"aurago/internal/security"
	"aurago/internal/storymaker"
)

// Only the user can select an owner revision. Reads after import are ordinary
// project reads, so revoking the integration never breaks an existing film.
func handleStorymakerForma(s *Server, w http.ResponseWriter, r *http.Request, id string, tail []string) {
	if len(tail) == 0 && r.Method == http.MethodPost {
		s.formaRoute(func(w http.ResponseWriter, r *http.Request) {
			importStorymakerForma(s, w, r, id)
		})(w, r)
		return
	}
	if r.Method != http.MethodGet {
		writeStorymakerMethodError(w, "GET")
		return
	}
	acc, ok := storymakerAuthorize(s, w, r, desktopScopeRead, desktopRead, true)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	if len(tail) == 0 {
		models, err := acc.rt.projects.FormaModels(r.Context(), id)
		if err != nil {
			mapStorymakerError(w, err, "project_not_found")
			return
		}
		writeStorymakerJSON(w, http.StatusOK, map[string]any{"models": models})
		return
	}
	if _, err := acc.rt.projects.Get(r.Context(), id); err != nil {
		mapStorymakerError(w, err, "project_not_found")
		return
	}
	_, data, err := acc.rt.projects.LoadFormaModel(r.Context(), id, tail[0])
	if err != nil {
		writeStorymakerError(w, http.StatusNotFound, "not_found", "The project model is missing or invalid.", nil)
		return
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Type", "model/gltf-binary")
	_, _ = w.Write(data)
}

func importStorymakerForma(s *Server, w http.ResponseWriter, r *http.Request, id string) {
	acc, ok := storymakerAuthorize(s, w, r, desktopScopeWrite, desktopWrite, true)
	if !ok || refuseStorymakerWhileAgentRuns(w, acc.rt, id) {
		return
	}
	var input struct {
		ModelID  string `json:"model_id"`
		Revision int    `json:"revision"`
	}
	if !decodeFormaRequest(w, r, &input) {
		return
	}
	if input.ModelID == "" || input.Revision < 1 {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	ctx := r.Context()
	access, err := s.openForma(ctx, formaStorymaker, true)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	model, err := access.library.Get(ctx, formaOwnerScope, input.ModelID, input.Revision)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	saved, err := acc.rt.projects.SaveFormaModel(access.storymakerWriteContext(ctx, false), id, model.Name, model.ID, model.Revision, forma.BuildResult{Inspection: model.Inspection, GLB: model.GLB})
	if err != nil {
		if errors.Is(err, storymaker.ErrTooLarge) {
			writeFormaError(w, forma.ErrLimit, nil)
			return
		}
		mapStorymakerError(w, err, "project_not_found")
		return
	}
	writeStorymakerJSON(w, http.StatusOK, saved)
}

// The Desktop store already gates its atomic writes. Check both policies at
// each commit instead of taking the non-reentrant Desktop lock around the store.
func (a formaAccess) storymakerWriteContext(ctx context.Context, fromAgent bool) context.Context {
	return fileutil.WithPublicationGate(ctx, func(commit func() error) error {
		return a.publish(ctx, func() error {
			if fromAgent && !a.server.ConfigSnapshot().Storymaker.Agent.Enabled {
				return errFormaDenied
			}
			return commit()
		})
	})
}

// storymakerFormaTool has no library selector. Only the bound writable
// story project can receive a generated model.
func (s *Server) storymakerFormaTool(ctx context.Context, projects *storymaker.ProjectStore, projectID string, tc agent.ToolCall) map[string]any {
	if cfg := s.ConfigSnapshot(); cfg == nil || !cfg.Storymaker.Agent.Enabled {
		return formaChatFailure(errFormaDenied, nil)
	}
	access, err := s.openForma(ctx, formaStorymaker, true)
	if err != nil {
		return formaChatFailure(err, nil)
	}
	arg := func(key, fallback string) string {
		if v, ok := tc.Params[key].(string); ok {
			return v
		}
		return fallback
	}
	switch arg("operation", tc.Operation) {
	case "reference":
		ref, err := access.engine.Reference(ctx, "")
		if err != nil {
			return formaChatFailure(err, nil)
		}
		return map[string]any{"status": "ok", "reference": agent.Truncate(ref, 9000), "example": formaDraftExample, "guidance": "Use separate named parts. All parts export together. Use the returned item in props or show. Maximum 60,000 triangles."}
	case "generate":
		source, name := arg("source", tc.Source), strings.TrimSpace(arg("name", tc.Name))
		if security.Scrub(source) != source || security.Scrub(name) != name || len(name) > 160 {
			return formaChatFailure(errFormaRequest, nil)
		}
		if projects == nil {
			return formaChatFailure(errFormaOffline, nil)
		}
		build, err := access.engine.Build(ctx, source)
		if err != nil {
			return formaChatFailure(err, &build.Inspection)
		}
		saved, err := projects.SaveFormaModel(access.storymakerWriteContext(ctx, true), projectID, name, "", 0, build)
		if errors.Is(err, storymaker.ErrTooLarge) {
			return formaChatFailure(forma.ErrLimit, nil)
		}
		if err != nil {
			return formaChatFailure(err, nil)
		}
		return map[string]any{"status": "ok", "item": saved.Item, "name": saved.Name, "triangles": saved.Triangles}
	default:
		return formaChatFailure(errFormaRequest, nil)
	}
}
