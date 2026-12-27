package server

import (
	"aurago/internal/fileutil"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Desktop operations are independent of token scopes: an administrator still
// observes readonly, while authenticated cleanup remains available after revocation.
type desktopOperation uint8

const (
	desktopRead desktopOperation = iota
	desktopWrite
	desktopExecute
	desktopStop
)

func desktopMethodOperation(method string) desktopOperation {
	if method == http.MethodGet || method == http.MethodHead {
		return desktopRead
	}
	return desktopWrite
}

func requireDesktopOperation(s *Server, w http.ResponseWriter, r *http.Request, scope string, operation desktopOperation) bool {
	if !authenticateDesktopPermission(s, w, r, scope) {
		return false
	}
	return checkDesktopOperation(s, w, r, operation)
}

func chibiImportPreview(method, path string) bool {
	const prefix = "/api/desktop/chibi-sensei/projects/"
	if method != http.MethodPost || !strings.HasPrefix(path, prefix) {
		return false
	}
	id, ok := strings.CutSuffix(path[len(prefix):], "/imports/preview")
	return ok && id != "" && id != "." && id != ".." && !strings.Contains(id, "/")
}

func desktopRequestOperation(r *http.Request) desktopOperation {
	if chibiImportPreview(r.Method, r.URL.Path) || (r.Method == http.MethodPost && r.URL.Path == "/api/desktop/mailer/rules/preview") {
		return desktopRead
	}
	if r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/api/desktop/fritz-deluxe/tv/sessions/") {
		return desktopStop
	}
	path := r.URL.Path
	if r.Method == http.MethodPost {
		parts := strings.Split(strings.Trim(path, "/"), "/")
		if (len(parts) == 5 && parts[0] == "api" && parts[1] == "game-maker" && parts[2] == "jobs" && parts[4] == "cancel") ||
			(len(parts) == 6 && parts[0] == "api" && parts[1] == "desktop" && parts[2] == "video-studio" && parts[3] == "jobs" && parts[5] == "cancel") ||
			(len(parts) == 6 && parts[0] == "api" && parts[1] == "desktop" && parts[2] == "storymaker" && parts[3] == "jobs" && parts[5] == "cancel") ||
			(len(parts) == 6 && parts[0] == "api" && parts[1] == "desktop" && parts[2] == "chibi-sensei" && parts[3] == "jobs" && parts[5] == "cancel") ||
			(len(parts) == 6 && parts[0] == "api" && parts[1] == "desktop" && parts[2] == "chibi-sensei" && parts[3] == "runs" && parts[5] == "cancel") ||
			(len(parts) == 6 && parts[0] == "api" && parts[1] == "desktop" && parts[2] == "personal-radio" && parts[3] == "stations" && (parts[5] == "stop" || parts[5] == "pause")) ||
			path == "/api/desktop/rtl-sdr/stop" || path == "/api/desktop/chibi-sensei/runtime/stop" {
			return desktopStop
		}
	}
	if r.Method == http.MethodDelete && path == "/api/desktop/rtl-sdr/scan" {
		return desktopStop
	}
	if r.Method == http.MethodPost && strings.HasPrefix(path, "/api/desktop/store/apps/") && strings.HasSuffix(path, "/stop") {
		return desktopStop
	}
	if r.Method == http.MethodGet && (strings.HasSuffix(path, "/terminal") || strings.HasSuffix(path, "/vnc") || strings.HasSuffix(path, "/console") || path == "/api/desktop/ssh" || path == "/api/desktop/rdp" || path == "/api/desktop/retronet/connect") {
		return desktopExecute
	}
	if r.Method == http.MethodDelete && strings.HasPrefix(path, "/api/virtual-computers/tasks/") {
		return desktopStop
	}
	switch r.URL.Path {
	case "/api/desktop/looper/stop", "/api/desktop/looper/pause":
		return desktopStop
	case "/api/desktop/ssh", "/api/desktop/vnc", "/api/desktop/rdp", "/api/desktop/rdp/ticket":
		return desktopExecute
	case "/api/desktop/embed-token", "/api/desktop/chess/commentary", "/api/desktop/noisemaker/lyrics/check", "/api/desktop/office/workbook/assist":
		return desktopRead
	}
	return desktopMethodOperation(r.Method)
}

func checkDesktopOperation(s *Server, w http.ResponseWriter, r *http.Request, operation desktopOperation) bool {
	if operation == desktopRead || operation == desktopStop {
		return true
	}
	if grant, _ := r.Context().Value(desktopRunContextKey{}).(*desktopRunGrant); grant != nil && grant.server == s {
		if r.Context().Err() == nil {
			return true
		}
		writeDesktopPolicyError(w, "desktop_readonly", "The desktop action was revoked.")
		return false
	}
	parent := r.Context()
	if strings.HasPrefix(r.URL.Path, "/api/code-studio/") {
		parent = withCodeStudioWork(parent)
	}
	ctx, _, err := s.beginDesktopRun(parent)
	if err != nil {
		writeDesktopPolicyError(w, err.Error(), "The desktop does not allow this action.")
		return false
	}
	*r = *r.WithContext(ctx)
	return true
}

type desktopRunContextKey struct{}
type desktopRunGrant struct {
	server *Server
	runs   *desktopRunRegistry
	epoch  uint64
}
type desktopRunRegistry struct {
	mu    sync.Mutex
	epoch uint64
	next  uint64
	runs  map[uint64]context.CancelFunc
}

type codeStudioWorkKey struct{}

// withCodeStudioWork marks what begins with the context as work of Code Studio: its
// requests, its programs and the turns of its agent. They have a registry of their own,
// because they end when Code Studio itself is no longer allowed (codeStudioAccess.refusal)
// and not when another feature loses a permission.
func withCodeStudioWork(ctx context.Context) context.Context {
	return context.WithValue(ctx, codeStudioWorkKey{}, true)
}

// Admission and config revocation share CfgMu -> registry.mu lock ordering.
// Request contexts end with the HTTP request. Background owners must call done.
func (s *Server) beginDesktopRun(parent context.Context) (context.Context, context.CancelFunc, error) {
	return s.beginDesktopOperation(parent, desktopWrite)
}

// beginDesktopOperation admits a desktopRead in a read-only desktop, too, but its context
// is no permission to change something.
func (s *Server) beginDesktopOperation(parent context.Context, op desktopOperation) (context.Context, context.CancelFunc, error) {
	if s == nil {
		return nil, nil, errors.New("desktop_disabled")
	}
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	if s.Cfg == nil {
		return nil, nil, errors.New("desktop_disabled")
	}
	if s.Cfg.VirtualDesktop.ReadOnly && op != desktopRead {
		return nil, nil, errors.New("desktop_readonly")
	}
	if err := parent.Err(); err != nil {
		return nil, nil, err
	}
	r := &s.desktopRuns
	if parent.Value(codeStudioWorkKey{}) != nil {
		r = &s.codeStudioWork
	}
	r.mu.Lock()
	if r.runs == nil {
		r.runs = make(map[uint64]context.CancelFunc)
	}
	r.next++
	id := r.next
	ctx, cancel := context.WithCancel(parent)
	if op != desktopRead {
		ctx = context.WithValue(ctx, desktopRunContextKey{}, &desktopRunGrant{server: s, runs: r, epoch: r.epoch})
		grantContext := ctx
		ctx = fileutil.WithPublicationGate(ctx, func(commit func() error) error {
			return publishDesktopResult(grantContext, commit)
		})
	}
	request := codeStudioRequestOf(parent)
	r.runs[id] = func() { request.end(); cancel() }
	r.mu.Unlock()
	context.AfterFunc(ctx, func() { r.mu.Lock(); delete(r.runs, id); r.mu.Unlock() })
	return ctx, cancel, nil
}

// revokeDesktopRuns ends everything that the desktop has admitted, because the desktop or
// Code Studio is no longer allowed, or at shutdown.
func (s *Server) revokeDesktopRuns() {
	s.desktopRuns.revoke()
	s.codeStudioWork.revoke()
}

// revoke is called while publishing a new configuration, without waiting for network I/O.
func (r *desktopRunRegistry) revoke() {
	r.mu.Lock()
	r.epoch++
	runs := r.runs
	r.runs = make(map[uint64]context.CancelFunc)
	r.mu.Unlock()
	for _, cancel := range runs {
		cancel()
	}
}

func (s *Server) beginDesktopBackgroundRun(timeout time.Duration) (context.Context, context.CancelFunc, error) {
	return s.beginBackgroundOperation(s.backgroundContext(), desktopWrite, timeout)
}

// backgroundContext returns the context of work that outlives its request.
func (s *Server) backgroundContext() context.Context {
	if s.integrationCtx == nil {
		return context.Background()
	}
	return s.integrationCtx
}

func (s *Server) beginBackgroundOperation(parent context.Context, op desktopOperation, timeout time.Duration) (context.Context, context.CancelFunc, error) {
	ctx, timeoutCancel := context.WithTimeout(parent, timeout)
	ctx, runCancel, err := s.beginDesktopOperation(ctx, op)
	if err != nil {
		timeoutCancel()
		return nil, nil, err
	}
	return ctx, func() { runCancel(); timeoutCancel() }, nil
}

// Use this only for bounded local publication, never network/provider work.
// Revocation waits for a publication already in progress and rejects late ones.
func publishDesktopResult(ctx context.Context, publish func() error) error {
	grant, _ := ctx.Value(desktopRunContextKey{}).(*desktopRunGrant)
	if grant == nil {
		if err := ctx.Err(); err != nil {
			return err
		}
		return publish()
	}
	r := grant.runs
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.epoch != grant.epoch {
		return context.Canceled
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	return publish()
}

func writeDesktopPolicyError(w http.ResponseWriter, code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusForbidden)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": code, "code": code, "message": message})
}
