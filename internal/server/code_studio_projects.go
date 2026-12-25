package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"aurago/internal/desktop"
	templates "aurago/internal/server/code_studio_templates"
)

// New projects from a template, and apps of the desktop that are written in the workspace.

const (
	// codeStudioProjectAppRun is the kind of Run for a desktop app: publish it, then open it.
	codeStudioProjectAppRun = "app"
	codeStudioAppsFolder    = "Apps/"
)

// codeStudioNewProject is the answer to POST /api/code-studio/projects. Paths are those of
// the file routes.
type codeStudioNewProject struct {
	Status   string   `json:"status"`
	Template string   `json:"template"`
	Name     string   `json:"name"`
	Dir      string   `json:"dir"`
	Open     []string `json:"open"` // the most important file first
	// Run and Test are bodies for POST /api/code-studio/runs, except for the kind app.
	Run  codeStudioProjectRun `json:"run"`
	Test codeStudioProjectRun `json:"test"`
	Git  bool                 `json:"git"` // the first commit is prepared
	// MissingTools are what Run or Test need and the workspace does not have, with the names
	// that GET /tools uses.
	MissingTools []string `json:"missing_tools"`
}

type codeStudioProjectRun struct {
	Name    string `json:"name"`
	Kind    string `json:"kind"`
	Command string `json:"command,omitempty"`
	Cwd     string `json:"cwd,omitempty"`
	AppID   string `json:"app_id,omitempty"`
}

var (
	errCodeStudioTemplateUnknown = codeStudioProjectError(http.StatusBadRequest, "template_unknown", "This project template does not exist.")
	errCodeStudioProjectName     = codeStudioProjectError(http.StatusBadRequest, "project_name_invalid", "Use up to 49 lowercase letters, digits and hyphens for the name, for example my-app. A few names are reserved.")
	errCodeStudioLocalOnly       = codeStudioProjectError(http.StatusConflict, "local_only", "Desktop apps live in the local workspace.")
	errCodeStudioAppsDisabled    = codeStudioProjectError(http.StatusConflict, "apps_disabled", "Own apps are switched off in the settings of the desktop.")
	errCodeStudioAppExists       = codeStudioProjectError(http.StatusConflict, "app_exists", "The desktop already has an app or a folder with this name. Choose another one.")
	errCodeStudioAppPermissions  = codeStudioProjectError(http.StatusConflict, "app_permissions_new", "The app asks for new permissions. Check them before you publish it.")
	errCodeStudioAppManifest     = codeStudioProjectError(http.StatusConflict, "app_manifest_changed", "manifest.json has changed since you have seen it. Look at it again.")
	errCodeStudioAppFolder       = codeStudioProjectError(http.StatusBadRequest, "invalid_path", "The folder of a desktop app is Apps/<id> in the workspace.")
)

// handleProjects is POST /api/code-studio/projects: creates a project from a template.
func (h codeStudioHandlers) handleProjects(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Template string `json:"template"`
		Name     string `json:"name"`
		Dir      string `json:"dir"` // the new folder; empty means the name
		GitInit  bool   `json:"git_init"`
	}
	if !h.readProjectRequest(w, r, desktopScopeWrite, desktopWrite, &body) {
		return
	}
	// A closed page must not leave the creation in the middle.
	ctx, done, err := h.toTheEnd(r)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	defer done()
	r = r.WithContext(ctx)
	template, files, err := templates.Create(body.Template, body.Name)
	switch {
	case errors.Is(err, templates.ErrUnknown):
		err = errCodeStudioTemplateUnknown
	case errors.Is(err, templates.ErrName):
		err = errCodeStudioProjectName
	}
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	create := h.createProject
	if template.ID == templates.DesktopApp {
		// It is signed for the desktop, which needs the same rights as a published project.
		if !authenticateDesktopPermission(h.server, w, r, desktopScopeAdmin) {
			return
		}
		create = h.createDesktopApp
	}
	project, err := create(r, body.Name, body.Dir, template, files, body.GitInit)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	writeJSON(w, project)
}

func (h codeStudioHandlers) createProject(r *http.Request, name, dir string, template templates.Template, files []templates.File, git bool) (codeStudioNewProject, error) {
	if dir == "" {
		dir = name
	}
	target, err := codeStudioNewFolderPath(dir)
	if err != nil {
		return codeStudioNewProject{}, err
	}
	b, err := h.backendFor(r)
	if err != nil {
		return codeStudioNewProject{}, err
	}
	release, err := h.reserveNewFolder(b.Info().ID, target)
	if err != nil {
		return codeStudioNewProject{}, err
	}
	defer release()
	programs := make([]string, len(template.Tools))
	for i, tool := range template.Tools {
		programs[i] = codeStudioToolProgram(tool)
	}
	missing, err := createCodeStudioFolder(r.Context(), b, target, files, git, programs)
	if err != nil {
		return codeStudioNewProject{}, err
	}
	project := newCodeStudioProject(name, target, template, git)
	for i, tool := range template.Tools {
		if slices.Contains(missing, programs[i]) {
			project.MissingTools = append(project.MissingTools, tool)
		}
	}
	h.forgetGitConsent(r.Context(), b.Info().ID, project.Dir)
	h.notifyWorkspaceChange(b.Info().ID, project.Dir)
	return project, nil
}

func newCodeStudioProject(name, target string, template templates.Template, git bool) codeStudioNewProject {
	dir := codeStudioWorkspaceRoot + "/" + target
	project := codeStudioNewProject{Status: "ok", Template: template.ID, Name: name, Dir: dir, Git: git, MissingTools: []string{},
		Run:  codeStudioProjectRun{Name: name, Kind: codeStudioRunKindRun, Command: template.Run, Cwd: dir},
		Test: codeStudioProjectRun{Name: name + " tests", Kind: codeStudioRunKindTest, Command: template.Test, Cwd: dir}}
	for _, file := range template.Open {
		project.Open = append(project.Open, dir+"/"+file)
	}
	return project
}

// createDesktopApp creates the project in Apps/<name>, the only place for an app, and adds
// it to the desktop.
func (h codeStudioHandlers) createDesktopApp(r *http.Request, name, _ string, template templates.Template, files []templates.File, git bool) (codeStudioNewProject, error) {
	svc, hub, err := h.codeStudioAppDesktop(r)
	if err != nil {
		return codeStudioNewProject{}, err
	}
	if err := svc.CheckNewAppProject(r.Context(), name); err != nil {
		return codeStudioNewProject{}, codeStudioAppError(err)
	}
	project, err := h.createProject(r, name, codeStudioAppsFolder+name, template, files, git)
	if err != nil {
		return codeStudioNewProject{}, err
	}
	agreed, err := codeStudioTemplatePermissions(files)
	if err == nil {
		_, err = h.publishDesktopApp(r.Context(), svc, hub, name, desktop.AppConsent{Permissions: agreed})
	}
	if err != nil {
		// The folder is moments old and all of it comes from this call.
		b, backendErr := h.backendFor(r)
		if backendErr == nil {
			backendErr = b.Delete(r.Context(), project.Dir)
		}
		h.notifyWorkspaceChange(codeStudioLocalWorkspaceID, project.Dir)
		return codeStudioNewProject{}, errors.Join(err, backendErr)
	}
	project.Run = codeStudioProjectRun{Name: name, Kind: codeStudioProjectAppRun, AppID: name}
	return project, nil
}

// codeStudioTemplatePermissions returns what the template of a desktop app asks for. Who
// chooses it agrees to that, but not to what a program makes of the manifest afterwards.
func codeStudioTemplatePermissions(files []templates.File) ([]string, error) {
	for _, file := range files {
		if file.Path == "manifest.json" {
			var manifest desktop.AppManifest
			err := json.Unmarshal([]byte(file.Content), &manifest)
			return manifest.Permissions, err
		}
	}
	return nil, nil
}

// codeStudioAppPublication says what an app may do. Permissions are those in its manifest,
// PreviousPermissions those of the version that was published before, null if there is none,
// and NewPermissions the difference.
type codeStudioAppPublication struct {
	Status              string   `json:"status"`
	AppID               string   `json:"app_id"`
	Name                string   `json:"name"`
	Revision            string   `json:"revision"` // of the manifest, for the POST
	Permissions         []string `json:"permissions"`
	PreviousPermissions []string `json:"previous_permissions"`
	NewPermissions      []string `json:"new_permissions"`
}

func newCodeStudioAppPublication(review desktop.AppProjectReview) codeStudioAppPublication {
	publication := codeStudioAppPublication{Status: "ok", AppID: review.Manifest.ID, Name: review.Manifest.Name, Revision: review.Revision(),
		Permissions: append([]string{}, review.Manifest.Permissions...), NewPermissions: review.NewPermissions()}
	if review.Published {
		publication.PreviousPermissions = append([]string{}, review.PublishedPermissions...)
	}
	return publication
}

// handlePublishProject is /api/code-studio/projects/publish. POST signs the files of a
// desktop app as they are now, so that the desktop opens them, and needs the same rights as
// the installation of an app. GET with ?dir= says beforehand which permissions the app asks
// for. New ones are published only if the request names them, and with a revision only the
// manifest that GET has shown.
func (h codeStudioHandlers) handlePublishProject(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Dir         string   `json:"dir"`
		Permissions []string `json:"permissions"` // the user has agreed to these
		Revision    string   `json:"revision"`    // of the manifest the user has seen
	}
	review := r.Method == http.MethodGet
	if review {
		if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
			return
		}
		body.Dir = r.URL.Query().Get("dir")
	} else if !h.readProjectRequest(w, r, desktopScopeAdmin, desktopWrite, &body) {
		return
	}
	svc, hub, err := h.codeStudioAppDesktop(r)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	dir, err := codeStudioNewFolderPath(body.Dir)
	id, inApps := strings.CutPrefix(dir, codeStudioAppsFolder)
	if err != nil || !inApps || strings.Contains(id, "/") {
		h.writeProjectError(w, r, errCodeStudioAppFolder)
		return
	}
	var app desktop.AppProjectReview
	if review {
		if app, err = svc.ReviewAppProject(r.Context(), id); err != nil {
			err = codeStudioAppError(err)
		}
	} else {
		app, err = h.publishDesktopApp(r.Context(), svc, hub, id, desktop.AppConsent{Permissions: body.Permissions, Revision: body.Revision})
	}
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	writeJSON(w, newCodeStudioAppPublication(app))
}

func (h codeStudioHandlers) publishDesktopApp(ctx context.Context, svc *desktop.Service, hub *desktop.Hub, id string, agreed desktop.AppConsent) (desktop.AppProjectReview, error) {
	app, err := svc.PublishAppProject(ctx, id, agreed, desktop.SourceUser)
	if err != nil {
		return app, codeStudioAppError(err)
	}
	broadcastDesktopEvent(h.server, hub, desktop.Event{Type: "desktop_changed", CreatedAt: time.Now().UTC(),
		Payload: map[string]any{"operation": "install_app", "app_id": id}})
	return app, nil
}

// codeStudioAppError gives the errors of an app project a code.
func codeStudioAppError(err error) error {
	var project *desktop.AppProjectError
	switch {
	case errors.Is(err, desktop.ErrAppExists):
		return errCodeStudioAppExists
	case errors.Is(err, desktop.ErrAppPermissions):
		return errCodeStudioAppPermissions
	case errors.Is(err, desktop.ErrAppManifest):
		return errCodeStudioAppManifest
	case errors.As(err, &project):
		return codeStudioAppInvalid(project)
	}
	return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "app_failed", Message: "The desktop could not add the app.", Err: err}
}

// codeStudioAppInvalid tells the page what is wrong with an app, with the facts that its
// sentence needs.
func codeStudioAppInvalid(project *desktop.AppProjectError) error {
	invalid := &codeStudioRemoteError{Status: http.StatusUnprocessableEntity, Code: "app_invalid", Message: project.Message, Reason: project.Reason}
	if project.Name != "" {
		invalid = invalid.with("name", project.Name)
	}
	if project.Count > 0 {
		invalid = invalid.with("count", project.Count)
	}
	if project.Size > 0 {
		invalid = invalid.with("size", project.Size)
	}
	return invalid
}

// codeStudioAppDesktop returns the desktop if the request may create or sign an app there.
func (h codeStudioHandlers) codeStudioAppDesktop(r *http.Request) (*desktop.Service, *desktop.Hub, error) {
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		return nil, nil, err
	}
	if workspace != codeStudioLocalWorkspaceID {
		return nil, nil, errCodeStudioLocalOnly
	}
	svc, hub, err := h.server.getDesktopService(r.Context())
	if err != nil {
		return nil, nil, codeStudioUnavailableError{err}
	}
	if !svc.Config().AllowGeneratedApps {
		return nil, nil, errCodeStudioAppsDisabled
	}
	return svc, hub, nil
}

// readProjectRequest checks the gate of a project or clone route and reads the body.
func (h codeStudioHandlers) readProjectRequest(w http.ResponseWriter, r *http.Request, scope string, operation desktopOperation, body any) bool {
	if !h.permit(w, r, http.MethodPost, scope, operation) {
		return false
	}
	if err := decodeJSONRequest(w, r, body, h.server); err != nil {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: jsonDecodeStatus(err), Code: "invalid_request", Message: "The request is not valid."})
		return false
	}
	return true
}

// writeProjectError answers with a code in every case. What a tool said goes to the log.
func (h codeStudioHandlers) writeProjectError(w http.ResponseWriter, r *http.Request, err error) {
	var coded *codeStudioRemoteError
	if !errors.As(err, &coded) {
		var unavailable codeStudioUnavailableError
		coded = &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "workspace_unavailable", Message: "The workspace did not answer.", Err: err}
		switch {
		case errors.Is(err, context.DeadlineExceeded):
			coded.Status, coded.Code = http.StatusGatewayTimeout, "workspace_timeout"
			coded.Message = "The workspace took too long. Look whether the folder is there before you try again."
		case errors.As(err, &unavailable):
			coded.Status, coded.Message = http.StatusServiceUnavailable, unavailable.Error()
		}
	}
	if coded.Status >= http.StatusInternalServerError && h.server.Logger != nil {
		h.server.Logger.Warn("Code Studio project request failed", "route", r.URL.Path, "code", coded.Code,
			"error", codeStudioGitScrub(err.Error()), "cause", codeStudioGitScrub(fmt.Sprint(coded.Err)))
	}
	writeCodeStudioRemoteError(w, coded)
}
