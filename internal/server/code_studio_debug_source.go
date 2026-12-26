package server

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"aurago/internal/codehistory"
)

// The source of a library that a debugged program stops in. It lies outside of the workspace, so
// GET /api/code-studio/file does not read it. Here the debugger must have named it, see
// codeStudioDAPSources.

//go:embed code_studio_debug_source.sh
var codeStudioDebugSourceScript string

const (
	codeStudioDebugSourceLimit = 2 << 20
	codeStudioDebugSourceTime  = 15 * time.Second
	// codeStudioDebugSourceNoise is what the shell of a host may print before the record.
	codeStudioDebugSourceNoise = 64 << 10

	// Further exit codes of the script, see codeStudioEnterError.
	codeStudioDebugSourceNoFile = 94
	codeStudioDebugSourceMoved  = 95
)

var (
	errCodeStudioDebugSession = &codeStudioRemoteError{Status: http.StatusNotFound, Code: "debug_session_unknown", Message: "This program is not being debugged."}
	errCodeStudioSourceHere   = &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "debug_source_in_workspace", Message: "This file is in the workspace, where /api/code-studio/file reads it."}
	errCodeStudioSourceName   = &codeStudioRemoteError{Status: http.StatusNotFound, Code: "debug_source_unknown", Message: "The debugger has not named this file."}
	errCodeStudioSourceSecret = &codeStudioRemoteError{Status: http.StatusForbidden, Code: "debug_source_secret", Message: "This file can hold credentials, so it is not shown."}
	errCodeStudioSourceBinary = &codeStudioRemoteError{Status: http.StatusUnsupportedMediaType, Code: "debug_source_binary", Message: "This file is not text."}
	errCodeStudioSourceMoved  = &codeStudioRemoteError{Status: http.StatusConflict, Code: "debug_source_changed", Message: "The file was changed while it was read. Try again."}
)

type codeStudioDebugSource struct {
	Path      string `json:"path"` // as asked for
	Content   string `json:"content"`
	Truncated bool   `json:"truncated"` // always false: a larger file is refused
}

// handleDebugSource is GET /api/code-studio/debug/source?session=&path=. Who may open the
// debugger may read here, and every reason to end the debugger ends this as well.
func (h codeStudioHandlers) handleDebugSource(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.permit(w, r, http.MethodGet, desktopScopeWrite, desktopExecute) {
		return
	}
	request := codeStudioRequestOf(r.Context())
	request.changesNothing()
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	access := h.server.codeStudioAccessOf(r, workspace)
	if refused := access.refusal(); refused != nil {
		writeCodeStudioRemoteError(w, refused)
		return
	}
	request.reach(access.remote)
	id, shown := r.URL.Query().Get("session"), r.URL.Query().Get("path")
	session := h.server.codeStudioDebug.find(id, workspace, access)
	if session == nil {
		writeCodeStudioRemoteError(w, errCodeStudioDebugSession)
		return
	}
	if codeStudioDAPBelow(shown, codeStudioWorkspaceRoot) {
		writeCodeStudioRemoteError(w, errCodeStudioSourceHere)
		return
	}
	path, named := session.sources.find(shown)
	if !named {
		writeCodeStudioRemoteError(w, errCodeStudioSourceName)
		return
	}
	ctx, leave := access.hold(r.Context())
	defer leave()
	content, err := session.readSource(ctx, path)
	// It can have taken a while, and what was read is not out yet.
	if refused := access.refusal(); refused != nil {
		err = refused
	} else if h.server.codeStudioDebug.find(id, workspace, access) != session {
		err = errCodeStudioDebugSession
	}
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	writeJSON(w, codeStudioDebugSource{Path: shown, Content: content})
}

// secret reports whether the name of a file outside of the workspace says that it holds
// credentials. A link can also lead back into the workspace, where some names mean more.
func (s *codeStudioDAPSession) secret(path string) bool {
	path = strings.TrimSuffix(path, " (deleted)") // of Linux, for a file that has lost its name
	return codehistory.IsSensitivePath(path) || codehistory.IsSensitivePath(s.paths.shown(path))
}

// readSource reads a file that the debugger has named.
func (s *codeStudioDAPSession) readSource(ctx context.Context, path string) (string, error) {
	if s.secret(path) {
		return "", errCodeStudioSourceSecret
	}
	streams, err := codeStudioStreamsOf(s.processes)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, codeStudioDebugSourceTime)
	defer cancel()
	defer context.AfterFunc(s.ctx, cancel)()
	const limit = codeStudioDebugSourceLimit
	output := newCodeStudioCappedBuffer(codeStudioDebugSourceNoise + 2*codeStudioDAPSourcePathLimit + limit + 1)
	code, err := streams.Stream(ctx, codeStudioStream{Stdout: output, Stderr: io.Discard,
		Argv: []string{"sh", "-c", codeStudioProgram(codeStudioDebugSourceScript), "aurago-source", path, strconv.Itoa(limit)}})
	if err != nil {
		return "", err
	}
	switch code {
	case 0:
	case codeStudioDebugSourceNoFile:
		return "", errCodeStudioSpecialFile
	case 1, 2, codeStudioDebugSourceMoved: // the first two when the shell itself could not open it
		return "", errCodeStudioSourceMoved
	default:
		if err := codeStudioEnterError(code); err != nil {
			return "", err
		}
		return "", fmt.Errorf("read a source of the debugger: exit code %d", code)
	}
	_, record, begun := strings.Cut(output.String(), "//source\x00")
	number, record, sized := strings.Cut(record, "\x00")
	real, content, complete := strings.Cut(record, "\x00")
	size, err := strconv.ParseInt(number, 10, 64)
	switch {
	case !begun || !sized || !complete || err != nil:
		return "", errors.New("read a source of the debugger: unexpected output")
	case s.secret(real):
		return "", errCodeStudioSourceSecret
	case size > limit || len(content) > limit:
		return "", (&codeStudioRemoteError{Status: http.StatusRequestEntityTooLarge, Code: "file_too_large", Message: "The file is larger than 2 MiB."}).
			with("size", max(size, int64(len(content)))).with("limit", limit)
	case size == 0 && content != "": // of a file system whose files are none
		return "", errCodeStudioSpecialFile
	case int64(len(content)) < size:
		return "", errCodeStudioSourceMoved
	case codehistory.IsBinary([]byte(content)):
		return "", errCodeStudioSourceBinary
	case codehistory.HoldsCredentials(real, []byte(content)):
		return "", errCodeStudioSourceSecret
	}
	return content, nil
}
