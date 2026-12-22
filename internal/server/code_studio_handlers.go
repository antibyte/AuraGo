package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	pathpkg "path"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"aurago/internal/desktop"
	"aurago/internal/tools"

	"github.com/gorilla/websocket"
)

const (
	codeStudioWorkspaceRoot     = "/workspace"
	codeStudioMaxExecTime       = 300 * time.Second
	codeStudioMaxUploadSize     = int64(50 * 1024 * 1024)
	codeStudioSearchResultLimit = 200
)

type codeStudioDockerAPI interface {
	Exec(ctx context.Context, containerID string, cmd []string, timeout time.Duration) (codeStudioExecResult, error)
	PutArchive(ctx context.Context, containerID string, data []byte) error
}

type codeStudioExecResult struct {
	ExitCode int    `json:"exit_code"`
	Output   string `json:"output"`
}

type codeStudioFileEntry struct {
	Name     string    `json:"name"`
	Path     string    `json:"path"`
	Type     string    `json:"type"`
	Size     int64     `json:"size"`
	Modified time.Time `json:"modified"`
}

type codeStudioSearchOptions struct {
	Query         string
	Path          string
	CaseSensitive bool
	Regex         bool
	WholeWord     bool
	Include       string
	Exclude       string
}

type codeStudioSearchResult struct {
	Path    string `json:"path"`
	Line    int    `json:"line"`
	Preview string `json:"preview"`
}

type codeStudioHandlers struct {
	server *Server
	docker codeStudioDockerAPI
	// remote holds the SSH pool; nil = per-server default (remoteState).
	remote *codeStudioRemote
}

func newCodeStudioHandlers(s *Server) codeStudioHandlers {
	return codeStudioHandlers{
		server: s,
		docker: nil,
	}
}

func registerCodeStudioRoutes(mux *http.ServeMux, s *Server) {
	handlers := newCodeStudioHandlers(s)
	mux.HandleFunc("/api/code-studio/status", handlers.handleStatus)
	mux.HandleFunc("/api/code-studio/files", handlers.handleFiles)
	mux.HandleFunc("/api/code-studio/file", handlers.handleFile)
	mux.HandleFunc("/api/code-studio/directory", handlers.handleDirectory)
	mux.HandleFunc("/api/code-studio/upload", handlers.handleUpload)
	mux.HandleFunc("/api/code-studio/download", handlers.handleDownload)
	mux.HandleFunc("/api/code-studio/exec", handlers.handleExec)
	mux.HandleFunc("/api/code-studio/search", handlers.handleSearch)
	mux.HandleFunc("/api/code-studio/terminal", handlers.handleTerminal)
	mux.HandleFunc("/api/code-studio/lsp", handlers.handleLSP)
	mux.HandleFunc("/api/code-studio/git/status", handlers.handleGitStatus)
	mux.HandleFunc("/api/code-studio/git/diff", handlers.handleGitDiff)
	mux.HandleFunc("/api/code-studio/git/hunk", handlers.handleGitHunk)
	mux.HandleFunc("/api/code-studio/git/sync", handlers.handleGitSync)
	mux.HandleFunc("/api/code-studio/git/stash", handlers.handleGitStash)
	mux.HandleFunc("/api/code-studio/git/commit", handlers.handleGitCommit)
	mux.HandleFunc("/api/code-studio/git/branch", handlers.handleGitBranch)
	mux.HandleFunc("/api/code-studio/git/identity", handlers.handleGitIdentity)
	mux.HandleFunc("/api/code-studio/git/log", handlers.handleGitLog)
	mux.HandleFunc("/api/code-studio/git/stage", handlers.handleGitStage)
	mux.HandleFunc("/api/code-studio/git/unstage", handlers.handleGitUnstage)
	mux.HandleFunc("/api/code-studio/git/discard", handlers.handleGitDiscard)
	mux.HandleFunc("/api/code-studio/git/init", handlers.handleGitInit)
	mux.HandleFunc("/api/code-studio/git/show", handlers.handleGitShow)
	mux.HandleFunc("/api/code-studio/git/blame", handlers.handleGitBlame)
	mux.HandleFunc("/api/code-studio/git/graph", handlers.handleGitGraph)
	mux.HandleFunc("/api/code-studio/git/file", handlers.handleGitFile)
	mux.HandleFunc("/api/code-studio/git/stage-content", handlers.handleGitStageContent)
	mux.HandleFunc("/api/code-studio/git/undo-commit", handlers.handleGitUndoCommit)
	mux.HandleFunc("/api/code-studio/git/remote", handlers.handleGitRemote)
	mux.HandleFunc("/api/code-studio/git/tag", handlers.handleGitTag)
	mux.HandleFunc("/api/code-studio/git/resolve", handlers.handleGitResolve)
	mux.HandleFunc("/api/code-studio/ai/complete", handlers.handleAIComplete)
	mux.HandleFunc("/api/code-studio/ai/edit", handlers.handleAIEdit)
	mux.HandleFunc("/api/code-studio/ai/commit-message", handlers.handleAICommitMessage)
	mux.HandleFunc("/api/code-studio/ai/review", handlers.handleAIReview)
	mux.HandleFunc("/api/code-studio/ai/pull-request", handlers.handleAIPullRequest)
	mux.HandleFunc("/api/code-studio/runs", handlers.handleRuns)
	mux.HandleFunc("/api/code-studio/runs/{id}", handlers.handleRun)
	mux.HandleFunc("/api/code-studio/runs/{id}/stop", handlers.handleRunStop)
	mux.HandleFunc("/api/code-studio/runs/{id}/stream", handlers.handleRunStream)
	mux.HandleFunc("/api/code-studio/ports", handlers.handlePorts)
	mux.HandleFunc("/api/code-studio/ports/{port}/open", handlers.handlePortOpen)
	mux.HandleFunc("/api/code-studio/dap", handlers.handleDAP)
	mux.HandleFunc("/api/code-studio/tools", handlers.handleTools)
	mux.HandleFunc("/api/code-studio/projects", handlers.handleProjects)
	mux.HandleFunc("/api/code-studio/clone", handlers.handleClone)
	mux.HandleFunc("/api/code-studio/history", handlers.handleHistory)
	mux.HandleFunc("/api/code-studio/history/{id}", handlers.handleHistoryVersion)
	mux.HandleFunc("/api/code-studio/history/restore", handlers.handleHistoryRestore)
	mux.HandleFunc("/api/code-studio/checkpoints", handlers.handleCheckpoints)
	mux.HandleFunc("/api/code-studio/checkpoints/{id}", handlers.handleCheckpoint)
	mux.HandleFunc("/api/code-studio/checkpoints/{id}/restore", handlers.handleCheckpointRestore)
	registerCodeStudioPreviewRoutes(mux, handlers) // HTML preview (token route is auth-exempt, see authBypassSubtrees)
	registerCodeStudioWorkspaceRoutes(mux, handlers)
	tools.SetCodeStudioWorkspaceProvider(codeStudioAgentWorkspaces{s: s}) // agent tool code_studio_workspace (SSH workspaces)
}

func (h *codeStudioHandlers) codeContainer(ctx context.Context, start bool) (*desktop.CodeContainerService, string, error) {
	svc, _, err := h.server.getDesktopService(ctx)
	if err != nil {
		return nil, "", err
	}
	// Each handler owns its value receiver: pin the adapter to this service,
	// never to a later server snapshot or the snapshot from route registration.
	if _, concrete := h.docker.(codeStudioDockerAdapter); h.docker == nil || concrete {
		h.docker = newCodeStudioDockerAdapter(svc.Config(), h.server.Logger)
	}
	container := svc.CodeContainer()
	if container == nil {
		return nil, "", fmt.Errorf("code studio container service is not available")
	}
	var containerID string
	if start {
		containerID, err = container.EnsureContainer(ctx)
	} else {
		containerID, err = container.ContainerID(ctx)
	}
	if err != nil {
		return nil, "", err
	}
	return container, containerID, nil
}

func (h codeStudioHandlers) handleStatus(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	svc, _, err := h.server.getDesktopService(r.Context())
	if err != nil {
		jsonError(w, err.Error(), http.StatusServiceUnavailable)
		return
	}
	status := svc.CodeContainer().Status(r.Context())
	status.ReadOnly = svc.Config().ReadOnly
	writeJSON(w, map[string]interface{}{"status": "ok", "code_studio": status})
}

func (h codeStudioHandlers) handleFiles(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	path, err := sanitizeCodeStudioPath(r.URL.Query().Get("path"))
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	entries, err := b.List(r.Context(), path)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	writeJSON(w, map[string]interface{}{"status": "ok", "path": path, "files": entries})
}

func (h codeStudioHandlers) handleFile(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopMethodScope(r.Method)) {
		return
	}
	switch r.Method {
	case http.MethodGet:
		h.handleReadFile(w, r)
	case http.MethodPut:
		h.handleWriteFile(w, r)
	case http.MethodPatch:
		h.handleMoveFile(w, r)
	case http.MethodDelete:
		h.handleDeleteFile(w, r)
	default:
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func (h codeStudioHandlers) handleReadFile(w http.ResponseWriter, r *http.Request) {
	path, err := sanitizeCodeStudioPath(r.URL.Query().Get("path"))
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	probed, probeErr := b.Probe(r.Context(), path)
	if probeErr != nil {
		writeCodeStudioProbeError(w, probeErr)
		return
	}
	if probed.Size > h.maxFileSizeBytes() {
		jsonError(w, "file exceeds configured maximum size", http.StatusRequestEntityTooLarge)
		return
	}
	content, err := b.Read(r.Context(), probed.Path, h.maxFileSizeBytes())
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	writeJSON(w, map[string]interface{}{
		"status":  "ok",
		"path":    probed.Path,
		"content": string(content),
		"entry": codeStudioFileEntry{
			Name:     pathpkg.Base(probed.Path),
			Path:     probed.Path,
			Type:     "file",
			Size:     probed.Size,
			Modified: probed.Modified,
		},
	})
}

func (h codeStudioHandlers) handleWriteFile(w http.ResponseWriter, r *http.Request) {
	if h.rejectReadOnly(w) {
		return
	}
	var body struct {
		Path       string `json:"path"`
		Content    string `json:"content"`
		CreateOnly bool   `json:"create_only"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, h.maxFileSizeBytes()*6+4096)
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		jsonError(w, "Invalid JSON", http.StatusBadRequest)
		return
	}
	path, err := sanitizeCodeStudioPath(firstNonEmpty(body.Path, r.URL.Query().Get("path")))
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	if int64(len(body.Content)) > h.maxFileSizeBytes() {
		jsonError(w, "file exceeds configured maximum size", http.StatusRequestEntityTooLarge)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if err := b.Write(r.Context(), path, []byte(body.Content), body.CreateOnly); err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	h.notifyWorkspaceChange(b.Info().ID, path)
	writeJSON(w, map[string]interface{}{"status": "ok", "path": path})
}

func (h codeStudioHandlers) handleMoveFile(w http.ResponseWriter, r *http.Request) {
	if h.rejectReadOnly(w) {
		return
	}
	var body struct {
		OldPath string `json:"old_path"`
		NewPath string `json:"new_path"`
	}
	if err := decodeJSONRequest(w, r, &body, h.server); err != nil {
		jsonError(w, "Invalid JSON", jsonDecodeStatus(err))
		return
	}
	oldPath, err := sanitizeCodeStudioPath(body.OldPath)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	newPath, err := sanitizeCodeStudioPath(body.NewPath)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if err := b.Move(r.Context(), oldPath, newPath); err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	h.notifyWorkspaceChange(b.Info().ID, oldPath, newPath)
	writeJSON(w, map[string]interface{}{"status": "ok", "old_path": oldPath, "new_path": newPath})
}

func (h codeStudioHandlers) handleDeleteFile(w http.ResponseWriter, r *http.Request) {
	if h.rejectReadOnly(w) {
		return
	}
	path, err := sanitizeCodeStudioPath(r.URL.Query().Get("path"))
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	if path == codeStudioWorkspaceRoot {
		jsonError(w, "cannot delete workspace root", http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if err := b.Delete(r.Context(), path); err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	h.notifyWorkspaceChange(b.Info().ID, path)
	writeJSON(w, map[string]interface{}{"status": "ok", "path": path})
}

func (h codeStudioHandlers) handleDirectory(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeWrite) {
		return
	}
	if h.rejectReadOnly(w) {
		return
	}
	if r.Method != http.MethodPost {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		Path string `json:"path"`
	}
	if err := decodeJSONRequest(w, r, &body, h.server); err != nil {
		jsonError(w, "Invalid JSON", jsonDecodeStatus(err))
		return
	}
	path, err := sanitizeCodeStudioPath(body.Path)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if err := b.Mkdir(r.Context(), path); err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	h.notifyWorkspaceChange(b.Info().ID, path)
	writeJSON(w, map[string]interface{}{"status": "ok", "path": path})
}

func (h codeStudioHandlers) handleUpload(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeWrite) {
		return
	}
	if h.rejectReadOnly(w) {
		return
	}
	if r.Method != http.MethodPost {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	limit := h.maxFileSizeBytes()
	if limit > codeStudioMaxUploadSize {
		limit = codeStudioMaxUploadSize
	}
	r.Body = http.MaxBytesReader(w, r.Body, limit+(1<<20))
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		jsonError(w, "Invalid upload", http.StatusBadRequest)
		return
	}
	defer r.MultipartForm.RemoveAll()
	destDir, err := sanitizeCodeStudioPath(r.FormValue("path"))
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		jsonError(w, "file is required", http.StatusBadRequest)
		return
	}
	defer file.Close()
	h.writeUploadedFile(w, r, destDir, file, header)
}

func (h codeStudioHandlers) writeUploadedFile(w http.ResponseWriter, r *http.Request, destDir string, file multipart.File, header *multipart.FileHeader) {
	if header == nil || strings.TrimSpace(header.Filename) == "" {
		jsonError(w, "filename is required", http.StatusBadRequest)
		return
	}
	name := pathpkg.Base(strings.ReplaceAll(header.Filename, "\\", "/"))
	path, err := sanitizeCodeStudioPath(pathpkg.Join(destDir, name))
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	var buf bytes.Buffer
	limit := h.maxFileSizeBytes()
	if limit > codeStudioMaxUploadSize {
		limit = codeStudioMaxUploadSize
	}
	if _, err := io.CopyN(&buf, file, limit+1); err != nil && err != io.EOF {
		jsonError(w, "Failed to read upload", http.StatusBadRequest)
		return
	}
	if int64(buf.Len()) > limit {
		jsonError(w, "file exceeds configured maximum size", http.StatusRequestEntityTooLarge)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if err := b.Write(r.Context(), path, buf.Bytes(), false); err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	h.notifyWorkspaceChange(b.Info().ID, path)
	writeJSON(w, map[string]interface{}{"status": "ok", "path": path})
}

func (h codeStudioHandlers) handleDownload(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	path, err := sanitizeCodeStudioPath(r.URL.Query().Get("path"))
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	probed, probeErr := b.Probe(r.Context(), path)
	if probeErr != nil {
		writeCodeStudioProbeError(w, probeErr)
		return
	}
	if probed.Size > h.maxFileSizeBytes() {
		jsonError(w, "file exceeds configured maximum size", http.StatusRequestEntityTooLarge)
		return
	}
	content, err := b.Read(r.Context(), probed.Path, h.maxFileSizeBytes())
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", "attachment; filename="+strconv.Quote(pathpkg.Base(probed.Path)))
	_, _ = w.Write(content)
}

func (h codeStudioHandlers) handleExec(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeWrite) {
		return
	}
	if h.rejectReadOnly(w) {
		return
	}
	if r.Method != http.MethodPost {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		Command    string   `json:"command"`
		Args       []string `json:"args"`
		CWD        string   `json:"cwd"`
		TimeoutSec int      `json:"timeout_seconds"`
		Stdin      *string  `json:"stdin"`
	}
	if err := decodeJSONRequest(w, r, &body, h.server); err != nil {
		jsonError(w, "Invalid JSON", jsonDecodeStatus(err))
		return
	}
	// A stdin payload is a whole file (Format Document), so it shares the configured file size cap.
	if body.Stdin != nil && int64(len(*body.Stdin)) > h.maxFileSizeBytes() {
		jsonError(w, "stdin exceeds configured maximum size", http.StatusRequestEntityTooLarge)
		return
	}
	argv, vcwd, err := codeStudioExecArgv(body.Command, body.Args, body.CWD)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	timeout := normalizeCodeStudioExecTimeout(body.TimeoutSec)
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	var stdin []byte
	if body.Stdin != nil {
		stdin = append(make([]byte, 0, len(*body.Stdin)), *body.Stdin...) // non-nil even when empty
	}
	result, err := b.Exec(r.Context(), argv, vcwd, stdin, timeout)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	output, truncated := capCodeStudioExecOutput(result.Output, codeStudioExecOutputLimit)
	writeJSON(w, map[string]interface{}{"status": "ok", "exit_code": result.ExitCode, "output": output, "truncated": truncated})
}

func (h codeStudioHandlers) handleSearch(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	options, err := codeStudioSearchOptionsFromRequest(r)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	if _, err := buildCodeStudioSearchCommand(options); err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	results, truncated, err := b.Search(r.Context(), options)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	payload := map[string]interface{}{"status": "ok", "results": results}
	if truncated {
		payload["truncated"] = true
	}
	writeJSON(w, payload)
}

func (h codeStudioHandlers) handleTerminal(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeWrite) {
		return
	}
	if h.rejectReadOnly(w) {
		return
	}
	done, admitted := h.server.admitDockerTerminal(w, r)
	if !admitted {
		return
	}
	defer done()
	if !h.isAuthenticated(r) {
		jsonError(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	if !desktop.SameHostWebSocketOrigin(r) {
		jsonError(w, "forbidden websocket origin", http.StatusForbidden)
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if local, ok := b.(*codeStudioLocalBackend); ok {
		release, err := local.container.HoldTerminal(local.containerID)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		defer release()
		conn, err := codeStudioWSUpgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		h.serveCodeStudioTerminal(r.Context(), conn, local.containerID)
		return
	}
	cols, rows := codeStudioTerminalSize(r)
	session, err := b.OpenTerminal(r.Context(), cols, rows)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	conn, err := codeStudioWSUpgrader.Upgrade(w, r, nil)
	if err != nil {
		_ = session.Close()
		return
	}
	serveContainerTerminalSession(r.Context(), conn, session)
}

func (h codeStudioHandlers) handleGitStatus(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	statusResult, err := b.Git(r.Context(), 15*time.Second, "status", "--porcelain=v1", "-z", "--branch", "--untracked-files=all")
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	changes := []map[string]string{}
	tracking := codeStudioGitTracking{Remotes: []string{}}
	statusFailed := false
	logEntries := []map[string]string{}
	// Only git's own "not a git repository" answer clears is_repo, so another failure
	// (for example dubious ownership) never offers to initialize over a repository.
	isRepo := true
	if statusResult.ExitCode == 0 {
		records := statusResult.Output
		if header, rest, ok := strings.Cut(records, "\x00"); ok && strings.HasPrefix(header, "## ") {
			records = rest
			tracking.parseHeader(header)
			if remotes, err := codeStudioGitRemotes(r.Context(), b); err == nil {
				tracking.Remotes = remotes
			}
		} else if result, err := b.Git(r.Context(), 10*time.Second, "branch", "--show-current"); err == nil && result.ExitCode == 0 {
			tracking.Branch = strings.TrimSpace(result.Output)
		}
		changes = parseGitPorcelain(records)
		statusFailed = records != "" && !strings.HasSuffix(records, "\x00")
		// A new repository has no log yet. Neither that error nor a missing
		// repository should appear as a branch, file change or commit.
		if result, err := b.Git(r.Context(), 10*time.Second, codeStudioGitLogArgs(10)...); err == nil && result.ExitCode == 0 {
			logEntries = parseGitLog(result.Output)
		}
	} else if codeStudioGitNotRepository(statusResult.Output) {
		isRepo = false
	} else {
		statusFailed = true
	}

	writeJSON(w, map[string]interface{}{
		"status":        "ok",
		"branch":        tracking.Branch,
		"tracking":      tracking,
		"status_failed": statusFailed,
		"changes":       changes,
		"log":           logEntries,
		"is_repo":       isRepo,
	})
}

func (h codeStudioHandlers) handleGitDiff(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	file := r.URL.Query().Get("file")
	staged := r.URL.Query().Get("staged") == "true"
	if file != "" {
		rel, err := codeStudioGitAddPath(file)
		if err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		file = rel
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if file != "" && !staged && r.URL.Query().Get("untracked") == "true" {
		h.previewGitUntracked(w, r, b, file)
		return
	}
	patch, err := readCodeStudioGitPatch(r.Context(), b, file, staged)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	writeJSON(w, patch)
}

func (h codeStudioHandlers) handleGitCommit(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeWrite) {
		return
	}
	if h.rejectReadOnly(w) {
		return
	}
	if r.Method != http.MethodPost {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		Message    string   `json:"message"`
		AddAll     bool     `json:"add_all"`
		StagedOnly bool     `json:"staged_only"`
		Paths      []string `json:"paths"`
	}
	if err := decodeJSONRequest(w, r, &body, h.server); err != nil {
		jsonError(w, "Invalid JSON", jsonDecodeStatus(err))
		return
	}
	message := strings.TrimSpace(body.Message)
	if message == "" || strings.ContainsRune(message, 0) {
		jsonError(w, "commit message is required", http.StatusBadRequest)
		return
	}
	if body.AddAll && body.StagedOnly {
		jsonError(w, "add_all and staged_only exclude each other", http.StatusBadRequest)
		return
	}
	rels := []string{}
	// staged_only commits the index as it is: no path is added first.
	if !body.AddAll && !body.StagedOnly {
		for _, raw := range body.Paths {
			rel, err := codeStudioGitAddPath(raw)
			if err != nil {
				jsonError(w, err.Error(), http.StatusBadRequest)
				return
			}
			rels = append(rels, rel)
		}
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if body.AddAll {
		result, err := b.Git(r.Context(), 30*time.Second, "add", "-A")
		if err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		if result.ExitCode != 0 {
			jsonError(w, codeStudioGitExecError(result.Output, "git add failed"), http.StatusBadRequest)
			return
		}
	} else {
		for _, rel := range rels {
			result, err := b.Git(r.Context(), 30*time.Second, "add", "--", rel)
			if err != nil {
				writeCodeStudioOpError(w, err)
				return
			}
			if result.ExitCode != 0 {
				jsonError(w, codeStudioGitExecError(result.Output, "git add failed"), http.StatusBadRequest)
				return
			}
		}
	}
	result, err := b.Git(r.Context(), 30*time.Second, "commit", "-m", message)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if result.ExitCode != 0 {
		if codeStudioGitIdentityMissing(result.Output) {
			jsonError(w, "git_identity_required", http.StatusConflict)
			return
		}
		jsonError(w, codeStudioGitExecError(result.Output, "commit failed"), http.StatusBadRequest)
		return
	}
	hashResult, _ := b.Git(r.Context(), 5*time.Second, "rev-parse", "--short", "HEAD")
	writeJSON(w, map[string]interface{}{"status": "ok", "hash": strings.TrimSpace(hashResult.Output)})
}

func (h codeStudioHandlers) handleGitBranch(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		action := strings.TrimSpace(r.URL.Query().Get("action"))
		if action == "create" || action == "switch" || action == "delete" {
			jsonError(w, "use POST", http.StatusMethodNotAllowed)
			return
		}
		if !h.requirePermission(w, r, desktopScopeRead) {
			return
		}
		b, err := h.backendFor(r)
		if err != nil {
			writeCodeStudioBackendError(w, err)
			return
		}
		h.listGitBranches(w, r, b)
	case http.MethodPost:
		if !h.requirePermission(w, r, desktopScopeWrite) {
			return
		}
		if h.rejectReadOnly(w) {
			return
		}
		h.mutateGitBranch(w, r)
	default:
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func (h codeStudioHandlers) listGitBranches(w http.ResponseWriter, r *http.Request, b codeStudioBackend) {
	listResult, err := b.Git(r.Context(), 10*time.Second, "branch", "-a")
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	branches := []string{}
	current := ""
	if listResult.ExitCode == 0 {
		branches = parseGitBranches(listResult.Output)
		if result, err := b.Git(r.Context(), 5*time.Second, "branch", "--show-current"); err == nil && result.ExitCode == 0 {
			current = strings.TrimSpace(result.Output)
		}
	}
	writeJSON(w, map[string]interface{}{
		"status":   "ok",
		"branches": branches,
		"current":  current,
	})
}

func (h codeStudioHandlers) mutateGitBranch(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Action string `json:"action"`
		Name   string `json:"name"`
	}
	if err := decodeJSONRequest(w, r, &body, h.server); err != nil {
		jsonError(w, "Invalid JSON", jsonDecodeStatus(err))
		return
	}
	action := strings.TrimSpace(body.Action)
	if action != "create" && action != "switch" && action != "delete" {
		jsonError(w, "action must be create, switch or delete", http.StatusBadRequest)
		return
	}
	name, err := sanitizeGitRef(body.Name)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	args := []string{"switch", name}
	fallback := "git switch failed"
	switch action {
	case "create":
		args = []string{"switch", "-c", name}
	case "delete":
		current, err := b.Git(r.Context(), 5*time.Second, "branch", "--show-current")
		if err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		if current.ExitCode == 0 && strings.TrimSpace(current.Output) == name {
			jsonError(w, "the current branch cannot be deleted", http.StatusConflict)
			return
		}
		// -d (not -D) lets git refuse a branch whose commits are not merged.
		args = []string{"branch", "-d", name}
		fallback = "git branch -d failed"
	}
	result, err := b.Git(r.Context(), 15*time.Second, args...)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if result.ExitCode != 0 {
		jsonError(w, codeStudioGitExecError(result.Output, fallback), http.StatusBadRequest)
		return
	}
	if action == "create" || action == "switch" {
		h.notifyWorkspaceChange(b.Info().ID)
	}
	h.listGitBranches(w, r, b)
}

func (h codeStudioHandlers) handleGitIdentity(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeWrite) {
		return
	}
	if h.rejectReadOnly(w) {
		return
	}
	if r.Method != http.MethodPost {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		Name  string `json:"name"`
		Email string `json:"email"`
	}
	if err := decodeJSONRequest(w, r, &body, h.server); err != nil {
		jsonError(w, "Invalid JSON", jsonDecodeStatus(err))
		return
	}
	name, err := sanitizeGitIdentity(body.Name)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	email, err := sanitizeGitIdentity(body.Email)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	for _, args := range [][]string{
		{"config", "--local", "user.name", name},
		{"config", "--local", "user.email", email},
	} {
		result, err := b.Git(r.Context(), 10*time.Second, args...)
		if err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		if result.ExitCode != 0 {
			jsonError(w, codeStudioGitExecError(result.Output, "git config failed"), http.StatusBadRequest)
			return
		}
	}
	writeJSON(w, map[string]interface{}{"status": "ok"})
}

func (h codeStudioHandlers) execGit(ctx context.Context, containerID string, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	cmd := make([]string, 0, len(args)+4)
	cmd = append(cmd, "git", "-C", codeStudioWorkspaceRoot, "--literal-pathspecs")
	cmd = append(cmd, args...)
	return h.docker.Exec(ctx, containerID, cmd, timeout)
}

func codeStudioGitAddPath(raw string) (string, error) {
	raw = strings.ReplaceAll(raw, "\\", "/")
	if raw == "" {
		return "", fmt.Errorf("code studio path is empty")
	}
	if !strings.HasPrefix(raw, "/") {
		raw = codeStudioWorkspaceRoot + "/" + strings.TrimPrefix(raw, "./")
	}
	cleaned, err := sanitizeCodeStudioPath(raw)
	if err != nil {
		return "", err
	}
	if cleaned == codeStudioWorkspaceRoot {
		return "", fmt.Errorf("code studio path must name a file")
	}
	return strings.TrimPrefix(cleaned, codeStudioWorkspaceRoot+"/"), nil
}

func sanitizeGitRef(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" || len([]rune(name)) > 200 || strings.HasPrefix(name, "-") {
		return "", fmt.Errorf("invalid git ref")
	}
	if strings.Contains(name, "..") || strings.Contains(name, "@{") || strings.Contains(name, "//") {
		return "", fmt.Errorf("invalid git ref")
	}
	if strings.HasSuffix(name, "/") || strings.HasSuffix(name, ".") || strings.HasSuffix(name, ".lock") {
		return "", fmt.Errorf("invalid git ref")
	}
	for _, r := range name {
		if r < 0x20 || r == 0x7f {
			return "", fmt.Errorf("invalid git ref")
		}
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			continue
		}
		switch r {
		case '/', '-', '_', '.':
			continue
		default:
			return "", fmt.Errorf("invalid git ref")
		}
	}
	return name, nil
}

func sanitizeGitIdentity(raw string) (string, error) {
	value := strings.TrimSpace(raw)
	if value == "" || len([]rune(value)) > 200 || strings.HasPrefix(value, "-") {
		return "", fmt.Errorf("invalid git identity")
	}
	for _, r := range value {
		if r < 0x20 || r == 0x7f {
			return "", fmt.Errorf("invalid git identity")
		}
	}
	return value, nil
}

func codeStudioGitIdentityMissing(output string) bool {
	text := strings.ToLower(output)
	return strings.Contains(text, "please tell me who you are") ||
		strings.Contains(text, "author identity unknown") ||
		strings.Contains(text, "unable to auto-detect email") ||
		strings.Contains(text, "empty ident name")
}

func codeStudioGitExecError(output, fallback string) string {
	errMsg := strings.TrimSpace(output)
	if errMsg == "" {
		return fallback
	}
	return errMsg
}

func (h codeStudioHandlers) handleGitLog(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	count := parsePositiveInt(r.URL.Query().Get("count"), 20)
	if count > 100 {
		count = 100
	}
	args := codeStudioGitLogArgs(count)
	if file := r.URL.Query().Get("path"); file != "" {
		rel, err := codeStudioGitAddPath(file)
		if err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		args = append(args, "--", rel)
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	result, err := b.Git(r.Context(), 15*time.Second, args...)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	entries := []map[string]string{}
	if result.ExitCode == 0 {
		entries = parseGitLog(result.Output)
	}
	writeJSON(w, map[string]interface{}{"status": "ok", "log": entries})
}

func parseGitPorcelain(output string) []map[string]string {
	lines := strings.Split(output, "\x00")
	changes := make([]map[string]string, 0, len(lines))
	for i := 0; i < len(lines)-1; i++ {
		line := lines[i]
		if len(line) < 4 || line[2] != ' ' {
			continue
		}
		statusCode := strings.TrimSpace(line[:2])
		path := line[3:]
		if statusCode == "" || path == "" {
			continue
		}
		change := map[string]string{"path": path, "index": line[:1], "worktree": line[1:2]}
		if strings.ContainsAny(line[:2], "RC") {
			// Porcelain -z emits destination first, followed by the original path.
			i++
			if i >= len(lines)-1 || lines[i] == "" {
				break
			}
			change["original_path"] = lines[i]
		}
		status := statusCode
		if statusCode != "??" {
			status = string(statusCode[0])
		}
		staged := "false"
		if line[0] != ' ' && line[0] != '?' {
			staged = "true"
		}
		change["status"], change["staged"] = status, staged
		changes = append(changes, change)
	}
	return changes
}

func parseGitBranches(output string) []string {
	output = strings.TrimSpace(output)
	if output == "" {
		return []string{}
	}
	lines := strings.Split(output, "\n")
	branches := make([]string, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		line = strings.TrimPrefix(line, "* ")
		if strings.Contains(line, " -> ") {
			continue
		}
		branches = append(branches, line)
	}
	return branches
}

func (h codeStudioHandlers) isAuthenticated(r *http.Request) bool {
	if h.server == nil || h.server.Cfg == nil {
		return false
	}
	if rawToken, isBearer := bearerCredential(r.Header.Get("Authorization")); isBearer {
		return rawToken != "" && desktopTokenHasScope(h.server, rawToken, desktopScopeWrite)
	}
	h.server.CfgMu.RLock()
	enabled := h.server.Cfg.Auth.Enabled
	secret := h.server.Cfg.Auth.SessionSecret
	h.server.CfgMu.RUnlock()
	if !enabled {
		return true
	}
	return IsAuthenticated(r, secret)
}

func (h codeStudioHandlers) requirePermission(w http.ResponseWriter, r *http.Request, scope string) bool {
	return requireDesktopPermission(h.server, w, r, scope)
}

func (h codeStudioHandlers) rejectReadOnly(w http.ResponseWriter) bool {
	if h.server == nil || h.server.Cfg == nil {
		return false
	}
	h.server.CfgMu.RLock()
	readonly := h.server.Cfg.VirtualDesktop.ReadOnly
	h.server.CfgMu.RUnlock()
	if !readonly {
		return false
	}
	jsonError(w, "virtual desktop is read-only", http.StatusForbidden)
	return true
}

func (h codeStudioHandlers) maxFileSizeBytes() int64 {
	if h.server == nil || h.server.Cfg == nil {
		return 1024 * 1024
	}
	h.server.CfgMu.RLock()
	maxMB := h.server.Cfg.VirtualDesktop.MaxFileSizeMB
	h.server.CfgMu.RUnlock()
	if maxMB <= 0 {
		maxMB = 1
	}
	return int64(maxMB) * 1024 * 1024
}

var codeStudioWSUpgrader = websocket.Upgrader{
	CheckOrigin: desktop.SameHostWebSocketOrigin,
}

func sanitizeCodeStudioPath(raw string) (string, error) {
	p := strings.ReplaceAll(raw, "\\", "/")
	if strings.ContainsRune(p, 0) {
		return "", fmt.Errorf("code studio path contains a null byte")
	}
	if p == "" {
		p = codeStudioWorkspaceRoot
	}
	for _, segment := range strings.Split(p, "/") {
		if segment == ".." {
			return "", fmt.Errorf("code studio path escapes workspace")
		}
	}
	cleaned := pathpkg.Clean(p)
	if !strings.HasPrefix(cleaned, "/") {
		cleaned = "/" + cleaned
	}
	if cleaned != codeStudioWorkspaceRoot && !strings.HasPrefix(cleaned, codeStudioWorkspaceRoot+"/") {
		return "", fmt.Errorf("code studio path must be inside /workspace")
	}
	return cleaned, nil
}

func parseCodeStudioFindOutput(output string) ([]codeStudioFileEntry, error) {
	lines := strings.Split(strings.TrimSuffix(output, "\x00"), "\x00")
	if output == "" {
		return []codeStudioFileEntry{}, nil
	}
	entries := make([]codeStudioFileEntry, 0, len(lines))
	for _, line := range lines {
		parts := strings.SplitN(line, "|", 4)
		if len(parts) != 4 {
			return nil, fmt.Errorf("invalid find output line")
		}
		entryType := "file"
		if parts[0] == "d" {
			entryType = "directory"
		}
		size, err := strconv.ParseInt(parts[1], 10, 64)
		if err != nil {
			return nil, fmt.Errorf("invalid find size: %w", err)
		}
		modifiedFloat, err := strconv.ParseFloat(parts[2], 64)
		if err != nil {
			return nil, fmt.Errorf("invalid find timestamp: %w", err)
		}
		path, err := sanitizeCodeStudioPath(parts[3])
		if err != nil {
			return nil, err
		}
		sec := int64(modifiedFloat)
		nsec := int64((modifiedFloat - float64(sec)) * 1e9)
		entries = append(entries, codeStudioFileEntry{
			Name:     pathpkg.Base(path),
			Path:     path,
			Type:     entryType,
			Size:     size,
			Modified: time.Unix(sec, nsec).UTC(),
		})
	}
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].Type != entries[j].Type {
			return entries[i].Type == "directory"
		}
		return strings.ToLower(entries[i].Name) < strings.ToLower(entries[j].Name)
	})
	return entries, nil
}

type codeStudioFileProbe struct {
	Path     string
	Size     int64
	Modified time.Time
}

type codeStudioProbeRejection struct {
	message string
}

func (e codeStudioProbeRejection) Error() string { return e.message }

func codeStudioProbeHTTPError(err error) (int, string, bool) {
	if err == nil {
		return 0, "", false
	}
	var rejected codeStudioProbeRejection
	if errors.As(err, &rejected) {
		message := strings.TrimSpace(rejected.message)
		if message == "" {
			message = "file is outside the workspace or unavailable"
		}
		return http.StatusBadRequest, message, true
	}
	return http.StatusBadGateway, err.Error(), true
}

func (h codeStudioHandlers) probeCodeStudioFile(ctx context.Context, containerID, lexical string) (codeStudioFileProbe, error) {
	result, err := h.docker.Exec(ctx, containerID, codeStudioPathCommand("probe", lexical), 30*time.Second)
	if err != nil {
		return codeStudioFileProbe{}, fmt.Errorf("probe code studio file: %w", err)
	}
	if result.ExitCode != 0 {
		message := strings.TrimSpace(result.Output)
		if message == "" {
			message = "file is outside the workspace or unavailable"
		}
		return codeStudioFileProbe{}, codeStudioProbeRejection{message: message}
	}
	lines := strings.SplitN(strings.TrimSuffix(result.Output, "\x00"), "\n", 2)
	if len(lines) != 2 {
		return codeStudioFileProbe{}, codeStudioProbeRejection{message: "invalid file probe"}
	}
	size, modified, err := parseCodeStudioStatLine(strings.TrimSpace(lines[0]))
	if err != nil {
		return codeStudioFileProbe{}, codeStudioProbeRejection{message: err.Error()}
	}
	physical, err := sanitizeCodeStudioPath(lines[1])
	if err != nil {
		return codeStudioFileProbe{}, codeStudioProbeRejection{message: err.Error()}
	}
	return codeStudioFileProbe{Path: physical, Size: size, Modified: modified}, nil
}

func (h codeStudioHandlers) readCodeStudioFileBytes(ctx context.Context, containerID, physical string, max int64) ([]byte, error) {
	result, err := h.docker.Exec(ctx, containerID, codeStudioPathCommand("read", physical, strconv.FormatInt(max, 10)), 30*time.Second)
	if err != nil {
		return nil, fmt.Errorf("read code studio file: %w", err)
	}
	if result.ExitCode != 0 {
		message := strings.TrimSpace(result.Output)
		if message == "" {
			message = "read code studio file failed"
		}
		return nil, errors.New(message)
	}
	content, err := base64.StdEncoding.DecodeString(strings.TrimSpace(result.Output))
	if err != nil {
		return nil, fmt.Errorf("invalid file content encoding")
	}
	return content, nil
}

func parseCodeStudioStatLine(line string) (int64, time.Time, error) {
	parts := strings.Split(line, "|")
	if len(parts) != 2 {
		return 0, time.Time{}, fmt.Errorf("invalid stat response")
	}
	size, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		return 0, time.Time{}, fmt.Errorf("invalid stat size: %w", err)
	}
	modified, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil {
		return 0, time.Time{}, fmt.Errorf("invalid stat timestamp: %w", err)
	}
	return size, time.Unix(modified, 0).UTC(), nil
}

func codeStudioSearchOptionsFromRequest(r *http.Request) (codeStudioSearchOptions, error) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if query == "" {
		return codeStudioSearchOptions{}, fmt.Errorf("search query is required")
	}
	path, err := sanitizeCodeStudioPath(r.URL.Query().Get("path"))
	if err != nil {
		return codeStudioSearchOptions{}, err
	}
	return codeStudioSearchOptions{
		Query:         query,
		Path:          path,
		CaseSensitive: r.URL.Query().Get("case") == "true",
		Regex:         r.URL.Query().Get("regex") == "true",
		WholeWord:     r.URL.Query().Get("whole") == "true",
		Include:       strings.TrimSpace(r.URL.Query().Get("include")),
		Exclude:       strings.TrimSpace(r.URL.Query().Get("exclude")),
	}, nil
}

func buildCodeStudioSearchCommand(options codeStudioSearchOptions) ([]string, error) {
	path, err := sanitizeCodeStudioPath(options.Path)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(options.Query) == "" {
		return nil, fmt.Errorf("search query is required")
	}
	args := []string{"grep", "-n", "-I"}
	if options.Regex {
		args = append(args, "-E")
	} else {
		args = append(args, "-F")
	}
	if !options.CaseSensitive {
		args = append(args, "-i")
	}
	if options.WholeWord {
		args = append(args, "-w")
	}
	args = append(args, "-e", options.Query, "--")
	payload, _ := json.Marshal(map[string]interface{}{"args": args, "include": sanitizeCodeStudioGlob(options.Include), "exclude": sanitizeCodeStudioExclude(options.Exclude), "limit": codeStudioSearchResultLimit + 1})
	return codeStudioPathCommand("search", path, string(payload)), nil
}

func parseCodeStudioGrepOutput(output string) ([]codeStudioSearchResult, bool, error) {
	results := make([]codeStudioSearchResult, 0)
	for output != "" {
		if len(results) >= codeStudioSearchResultLimit {
			return results, true, nil
		}
		filename, rest, ok := strings.Cut(output, "\x00")
		if !ok {
			return nil, false, fmt.Errorf("invalid search filename record")
		}
		line, tail, ended := strings.Cut(rest, "\n")
		if !ended {
			tail = ""
		}
		output = tail
		lineNumber, preview, ok := strings.Cut(line, ":")
		if !ok {
			return nil, false, fmt.Errorf("invalid search output line")
		}
		path, err := sanitizeCodeStudioPath(filename)
		if err != nil {
			return nil, false, err
		}
		lineNo, err := strconv.Atoi(lineNumber)
		if err != nil || lineNo <= 0 {
			return nil, false, fmt.Errorf("invalid search line number")
		}
		results = append(results, codeStudioSearchResult{Path: path, Line: lineNo, Preview: preview})
	}
	return results, false, nil
}

func sanitizeCodeStudioGlob(raw string) string {
	raw = strings.TrimSpace(strings.ReplaceAll(raw, "\\", "/"))
	if raw == "" || strings.Contains(raw, "/") || strings.Contains(raw, "\x00") {
		return ""
	}
	return raw
}

func sanitizeCodeStudioExclude(raw string) string {
	raw = strings.Trim(strings.ReplaceAll(raw, "\\", "/"), " /")
	if raw == "" || strings.Contains(raw, "\x00") {
		return ""
	}
	if strings.Contains(raw, "..") {
		return ""
	}
	if strings.Contains(raw, "/") {
		parts := strings.Split(raw, "/")
		raw = parts[len(parts)-1]
	}
	return raw
}

func normalizeCodeStudioExecCommand(command string, args []string, cwd string) ([]string, error) {
	if len(args) > 0 {
		if strings.TrimSpace(args[0]) == "" {
			return nil, fmt.Errorf("command is required")
		}
		return args, nil
	}
	command = strings.TrimSpace(command)
	if command == "" {
		return nil, fmt.Errorf("command is required")
	}
	if strings.TrimSpace(cwd) == "" {
		return []string{"sh", "-c", command}, nil
	}
	path, err := sanitizeCodeStudioPath(cwd)
	if err != nil {
		return nil, err
	}
	return []string{"sh", "-c", "cd " + shellQuote(path) + " && " + command}, nil
}

func normalizeCodeStudioExecTimeout(seconds int) time.Duration {
	if seconds <= 0 {
		return 30 * time.Second
	}
	timeout := time.Duration(seconds) * time.Second
	if timeout > codeStudioMaxExecTime {
		return codeStudioMaxExecTime
	}
	return timeout
}

type dockerAttachFrame struct {
	Stream  byte
	Payload []byte
}

func demuxDockerAttachStream(r io.Reader) ([]dockerAttachFrame, error) {
	var frames []dockerAttachFrame
	for {
		header := make([]byte, 8)
		if _, err := io.ReadFull(r, header); err != nil {
			if err == io.EOF {
				return frames, nil
			}
			if err == io.ErrUnexpectedEOF {
				return nil, err
			}
			return nil, err
		}
		size := binary.BigEndian.Uint32(header[4:8])
		if size == 0 {
			frames = append(frames, dockerAttachFrame{Stream: header[0]})
			continue
		}
		payload := make([]byte, size)
		if _, err := io.ReadFull(r, payload); err != nil {
			return nil, err
		}
		frames = append(frames, dockerAttachFrame{Stream: header[0], Payload: payload})
	}
}

func shellQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "'\"'\"'") + "'"
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

func parsePositiveInt(raw string, fallback int) int {
	value, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || value <= 0 {
		return fallback
	}
	return value
}

func (a codeStudioDockerAdapter) Exec(ctx context.Context, containerID string, cmd []string, timeout time.Duration) (codeStudioExecResult, error) {
	return a.exec(ctx, containerID, cmd, "", timeout)
}

func (a codeStudioDockerAdapter) exec(ctx context.Context, containerID string, cmd []string, user string, timeout time.Duration) (codeStudioExecResult, error) {
	if timeout <= 0 || timeout > codeStudioMaxExecTime {
		timeout = codeStudioMaxExecTime
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	payload := map[string]interface{}{
		"AttachStdout": true,
		"AttachStderr": true,
		"Cmd":          cmd,
		"Tty":          false,
	}
	if strings.TrimSpace(user) != "" {
		payload["User"] = strings.TrimSpace(user)
	}
	body, _ := json.Marshal(payload)
	data, code, err := tools.DockerRequestContext(ctx, a.cfg, http.MethodPost, "/containers/"+url.PathEscape(containerID)+"/exec", string(body))
	if err != nil {
		return codeStudioExecResult{}, err
	}
	if code != http.StatusCreated {
		return codeStudioExecResult{}, fmt.Errorf("docker exec create failed: %s", strings.TrimSpace(string(data)))
	}
	var created struct {
		ID string `json:"Id"`
	}
	if err := json.Unmarshal(data, &created); err != nil || created.ID == "" {
		return codeStudioExecResult{}, fmt.Errorf("parse docker exec id: %w", err)
	}
	startData, startCode, err := tools.DockerRequestContext(ctx, a.cfg, http.MethodPost, "/exec/"+url.PathEscape(created.ID)+"/start", `{"Detach":false,"Tty":false}`)
	if err != nil {
		return codeStudioExecResult{}, err
	}
	if startCode != http.StatusOK {
		return codeStudioExecResult{}, fmt.Errorf("docker exec start failed: %s", strings.TrimSpace(string(startData)))
	}
	frames, err := demuxDockerAttachStream(bytes.NewReader(startData))
	output := string(startData)
	if err == nil {
		var buf bytes.Buffer
		for _, frame := range frames {
			buf.Write(frame.Payload)
		}
		output = buf.String()
	}
	exitCode := -1
	inspectData, inspectCode, inspectErr := tools.DockerRequestContext(context.Background(), a.cfg, http.MethodGet, "/exec/"+url.PathEscape(created.ID)+"/json", "")
	if inspectErr == nil && inspectCode == http.StatusOK {
		var inspect struct {
			ExitCode int `json:"ExitCode"`
		}
		if json.Unmarshal(inspectData, &inspect) == nil {
			exitCode = inspect.ExitCode
		}
	}
	return codeStudioExecResult{ExitCode: exitCode, Output: output}, nil
}
