package server

import (
	"context"
	_ "embed"
	"errors"
	"net/http"
	pathpkg "path"
	"strings"
	"time"
)

// Copying a file or a folder inside the workspace. The copy is made in a folder with a hidden
// name and gets its place in a single step, so that nobody ever finds a half of it.

//go:embed code_studio_file_copy.sh
var codeStudioFileCopyScript string

const (
	codeStudioCopyTime      = 30 * time.Minute
	codeStudioCopyCleanTime = 2 * time.Minute

	codeStudioCopySpecial = 94
	codeStudioCopyInside  = 95
)

type codeStudioCopyRequest struct {
	Path    string `json:"path"`
	NewPath string `json:"new_path"`
	Replace bool   `json:"replace"`
}

// handleFileCopy is POST /api/code-studio/file/copy. It takes as long as the copy does. When
// the page leaves before that, there is no copy.
func (h codeStudioHandlers) handleFileCopy(w http.ResponseWriter, r *http.Request) {
	page := r.Context() // permit adds the end of the permission to the context of r
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		return
	}
	var body codeStudioCopyRequest
	if !h.codeStudioBody(w, r, &body) {
		return
	}
	from, ok := codeStudioPath(w, body.Path)
	if !ok {
		return
	}
	to, ok := codeStudioPath(w, body.NewPath)
	if !ok {
		return
	}
	if from == to || strings.HasPrefix(to, from+"/") || to == codeStudioWorkspaceRoot {
		writeCodeStudioOpError(w, errCodeStudioCopyInside)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	streams, err := codeStudioStreamsOf(b)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	defer keepCodeStudioAnswerOpen(w)()
	result, err := h.copyCodeStudioFile(r.Context(), streams, from, to, body.Replace)
	switch {
	case page.Err() != nil:
	case err != nil && r.Context().Err() != nil:
		why := h.server.codeStudioAccessOf(r, b.Info().ID).interruption()
		if len(result.Left) > 0 {
			why = why.with("left", result.Left)
		}
		writeCodeStudioRemoteError(w, why)
	case err != nil && len(result.Left) > 0:
		writeCodeStudioOpError(w, codeStudioAnswerTo(err).with("left", result.Left))
	case err != nil:
		h.writeSaveError(w, err)
	default:
		answer := map[string]any{"status": "ok", "path": from, "new_path": to, "type": result.Type, "skipped": result.Skipped, "changed": result.Changed}
		if len(result.Left) > 0 {
			answer["left"] = result.Left
		}
		writeJSON(w, result.kept.in(answer))
	}
}

var errCodeStudioCopyInside = &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "invalid_path",
	Message: "Nothing can be copied onto itself, and no folder into itself."}

// keepCodeStudioAnswerOpen moves the time limit of an answer on while its work goes on.
func keepCodeStudioAnswerOpen(w http.ResponseWriter) (stop func()) {
	controller := http.NewResponseController(w)
	extend := func() { _ = controller.SetWriteDeadline(time.Now().Add(time.Minute)) }
	extend()
	ticker, done, ended := time.NewTicker(20*time.Second), make(chan struct{}), make(chan struct{})
	go func() {
		defer close(ended)
		for {
			select {
			case <-ticker.C:
				extend()
			case <-done:
				return
			}
		}
	}()
	return func() {
		ticker.Stop()
		close(done)
		<-ended
	}
}

type codeStudioCopy struct {
	Type    string          // of what was copied, one of codeStudioThing...
	Skipped codeStudioNamed // pipes, sockets and devices
	Changed codeStudioNamed // by somebody else during the copy: the copy can have the old or the new content
	Left    []string        // hidden folders that are still there; also after an error
	kept    codeStudioKept
}

func (h codeStudioHandlers) copyCodeStudioFile(ctx context.Context, b codeStudioStreamBackend, from, to string, replace bool) (codeStudioCopy, error) {
	tag, err := newCodeStudioProcessTag(codeStudioProcessDAP)
	if err != nil {
		return codeStudioCopy{}, err
	}
	rest := h.openCodeStudioCopy(ctx, b, tag, codeStudioRelativePath(pathpkg.Dir(to)))
	occupied := "keep"
	if replace {
		occupied = "replace"
	}
	output, complaints := newCodeStudioCopyOutput(from), &codeStudioCopyComplaints{}
	code, err := runCodeStudioCopy(ctx, b, codeStudioCopyTime, codeStudioStream{Stdout: output, Stderr: complaints, Tag: tag}, "copy", tag.Nonce,
		codeStudioRelativePath(pathpkg.Dir(from)), pathpkg.Base(from), rest.Folder, pathpkg.Base(to), occupied)
	stray := errors.As(err, new(codeStudioStrayError))
	if err == nil {
		err = output.failure(code, complaints)
	}
	var replaced *codeStudioRemoval
	complete := err == nil
	if complete {
		// From here on it is a matter of moments, and whoever has left finds the copy.
		ctx = context.WithoutCancel(ctx)
		stage, place := output.places(to)
		if replace && place == to {
			replaced, _ = h.keepCodeStudioTarget(ctx, b, codeStudioRelativePath(to))
		}
		err = b.Move(ctx, stage, place, replace && place == to)
	}
	result := codeStudioCopy{Type: output.kind, Skipped: output.skipped, Changed: output.changed}
	if output.stage == "" && code >= 0 {
		h.closeCodeStudioCopy(rest) // it was refused before it began
		return result, err
	}
	lock := ""
	if output.locked {
		lock = "lock"
	}
	moved, clean := h.cleanCodeStudioCopy(context.WithoutCancel(ctx), b, rest, stray, pathpkg.Base(to), lock)
	if !clean {
		result.Left = []string{output.hidden(to, tag)}
	}
	if complete && moved {
		err = nil // the connection was lost, but only after the last step
	}
	if err != nil {
		return result, err
	}
	h.notifyWorkspaceChange(b.Info().ID, to)
	result.kept = replaced.answer(ctx, false)
	return result, nil
}

// runCodeStudioCopy runs an action of code_studio_file_copy.sh.
func runCodeStudioCopy(ctx context.Context, b codeStudioStreamBackend, limit time.Duration, program codeStudioStream, action, mark string, args ...string) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	program.Long = true
	program.Argv = append([]string{"sh", "-c", codeStudioProgram(codeStudioEnterScript, codeStudioFileCopyScript), "aurago-copy", action, b.Info().Root, mark}, args...)
	return b.Stream(ctx, program)
}
