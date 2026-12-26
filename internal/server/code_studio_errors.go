package server

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
)

// Every error of the Code Studio routes, except those of the login, is {error, code}. The
// page translates the code. The sentence is for everybody else and never what a program or
// the system has said: that goes to the log.

func refuseCodeStudio(w http.ResponseWriter, status int, code, sentence string) {
	writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: status, Code: code, Message: sentence})
}

func codeStudioInvalidRequest(sentence string) error {
	return &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "invalid_request", Message: sentence}
}

func refuseCodeStudioRequest(w http.ResponseWriter, sentence string) {
	writeCodeStudioOpError(w, codeStudioInvalidRequest(sentence))
}

func refuseCodeStudioMethod(w http.ResponseWriter) {
	refuseCodeStudio(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
}

// refuseCodeStudioUpgrade answers a request that is no handshake of a WebSocket.
func refuseCodeStudioUpgrade(w http.ResponseWriter, _ *http.Request, status int, _ error) {
	w.Header().Set("Sec-Websocket-Version", "13")
	refuseCodeStudio(w, status, "invalid_request", "This address needs a WebSocket.")
}

var errCodeStudioInvalidPath = &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "invalid_path", Message: "This path is not in the workspace."}

var (
	errCodeStudioNoCommand = codeStudioInvalidRequest("A command is required.")
	errCodeStudioNoQuery   = codeStudioInvalidRequest("A search text is required.")

	errCodeStudioSearchPattern = &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "search_pattern_invalid", Message: "This search pattern is not valid."}
)

// codeStudioBody reads the JSON body of a request.
func (h codeStudioHandlers) codeStudioBody(w http.ResponseWriter, r *http.Request, body any) bool {
	err := decodeJSONRequest(w, r, body, h.server)
	switch {
	case err == nil:
		return true
	case jsonDecodeStatus(err) == http.StatusRequestEntityTooLarge:
		refuseCodeStudio(w, http.StatusRequestEntityTooLarge, "request_too_large", "The request is too large.")
	default:
		refuseCodeStudioRequest(w, "Invalid JSON")
	}
	return false
}

// codeStudioPath checks a path of a request.
func codeStudioPath(w http.ResponseWriter, raw string) (string, bool) {
	path, err := sanitizeCodeStudioPath(raw)
	if err != nil {
		writeCodeStudioRemoteError(w, errCodeStudioInvalidPath)
		return "", false
	}
	return path, true
}

// codeStudioComplaints recognises what the scripts, the shells and the SFTP servers of the
// workspaces complain about. Pages of older versions look for some of the words.
var codeStudioComplaints = []struct {
	words          []string
	code, sentence string
	status         int // 0 keeps the one of the error
}{
	{[]string{"no such file or directory"}, "file_not_found", "There is no such file or directory.", http.StatusNotFound},
	{[]string{"not a directory", "too many levels of symbolic links"}, "file_not_found",
		"A part of this path is not a folder, or it is a link that is not followed here.", http.StatusNotFound},
	{[]string{"permission denied", "operation not permitted"}, "permission_denied", "Permission denied: the account of the workspace may not do this.", 0},
	{[]string{"not a regular file", "must be a regular file", "is a directory"}, "not_a_file", "This is not a regular file.", 0},
	{[]string{"exceeds size limit", "exceeds configured maximum size"}, "file_too_large", "The file is larger than the limit.", http.StatusRequestEntityTooLarge},
	{[]string{"no space left", "quota exceeded"}, "disk_full", "There is no space left on the disk.", http.StatusInsufficientStorage},
	{[]string{"read-only file system"}, "file_system_readonly", "This is a read-only file system.", 0},
	{[]string{"directory not empty"}, "folder_not_empty", "The folder is not empty.", 0},
	{[]string{"outside the workspace", "escapes workspace", "symlink loop", "invalid workspace path", "workspace root", "must be inside /workspace"},
		"invalid_path", "This path is not in the workspace, or it is the workspace itself.", 0},
}

// codeStudioAnswerTo gives any error of a workspace its status, code and sentence.
func codeStudioAnswerTo(err error) *codeStudioRemoteError {
	var coded *codeStudioRemoteError
	var occupied codeStudioOccupiedError
	var unavailable codeStudioUnavailableError
	if errors.As(err, &coded) {
		return coded
	}
	answer := func(status int, code, sentence string) *codeStudioRemoteError {
		return &codeStudioRemoteError{Status: status, Code: code, Message: sentence, Err: err}
	}
	switch {
	case errors.As(err, &occupied):
		return answer(http.StatusConflict, "file_exists", occupied.Error()).with("type", occupied.Type)
	case errors.Is(err, errCodeStudioExists):
		return answer(http.StatusConflict, "file_exists", "A file with this name already exists.")
	case errors.Is(err, errCodeStudioSpecialFile):
		return answer(http.StatusBadRequest, "not_a_file", "This is not a regular file.")
	case errors.Is(err, errCodeStudioFileMoved):
		return answer(http.StatusConflict, "file_unreadable", "The file keeps changing on the disk. Nothing was written.")
	case errors.Is(err, context.DeadlineExceeded):
		return answer(http.StatusGatewayTimeout, "workspace_unavailable", "The workspace took too long to answer.")
	case errors.As(err, &unavailable):
		return answer(http.StatusServiceUnavailable, "workspace_unavailable", "The workspace is not available.")
	}
	var failed *codeStudioStatusError
	status := http.StatusBadRequest
	if errors.As(err, &failed) {
		status = failed.Status
	} else if !errors.As(err, &codeStudioProbeRejection{}) {
		return answer(http.StatusBadGateway, "workspace_unavailable", "The workspace did not answer.")
	}
	text := codeStudioWithoutNames(strings.ToLower(err.Error()))
	for _, complaint := range codeStudioComplaints {
		for _, words := range complaint.words {
			if strings.Contains(text, words) {
				return answer(cmp.Or(complaint.status, status), complaint.code, complaint.sentence)
			}
		}
	}
	return answer(status, "workspace_failed", "The workspace could not do this.")
}

// All from the first quote of a line to the last one. The one in "couldn't" is none.
var (
	codeStudioDoubleQuoted = regexp.MustCompile(`(^|\PL)".*"(\PL|$)`)
	codeStudioSingleQuoted = regexp.MustCompile(`(^|\PL)'.*'(\PL|$)`)
)

// codeStudioWithoutNames leaves the names out of a complaint, because a file can be called
// "no space left". They stand in quotes or, with the whole path, at the beginning of a line.
func codeStudioWithoutNames(text string) string {
	var words strings.Builder
	for line := range strings.Lines(text) {
		line = codeStudioDoubleQuoted.ReplaceAllString(line, `${1}""${2}`)
		line = codeStudioSingleQuoted.ReplaceAllString(line, "${1}''${2}")
		if strings.HasPrefix(line, "/") {
			line = line[strings.LastIndex(line, ": ")+1:]
		}
		words.WriteString(line)
	}
	return words.String()
}

// codeStudioSearchError is the answer to a grep that failed. It names the pattern of the
// user, if it is to blame. BusyBox calls it a bad regex.
func codeStudioSearchError(output string) error {
	text := strings.ToLower(output)
	for _, words := range []string{"unmatched", "unbalanced", "invalid", "trailing backslash", "bad regex"} {
		if strings.HasPrefix(text, "grep: "+words) {
			return errCodeStudioSearchPattern
		}
	}
	return codeStudioBadRequest(strings.TrimSpace(output))
}

// logCodeStudioError notes what is behind an answer. What a user meets every day is of no
// interest to the operator.
func logCodeStudioError(answer *codeStudioRemoteError) {
	if answer.Err == nil || errors.Is(answer.Err, context.Canceled) {
		return
	}
	level := slog.LevelDebug
	if answer.Status >= http.StatusInternalServerError || answer.Code == "workspace_failed" {
		level = slog.LevelWarn
	}
	slog.Log(context.Background(), level, "code studio request failed", "code", answer.Code, "error", codeStudioGitScrub(answer.Err.Error()))
}

func writeCodeStudioOpError(w http.ResponseWriter, err error) {
	answer := codeStudioAnswerTo(err)
	logCodeStudioError(answer)
	writeCodeStudioRemoteError(w, answer)
}

func writeCodeStudioBackendError(w http.ResponseWriter, err error) { writeCodeStudioOpError(w, err) }
