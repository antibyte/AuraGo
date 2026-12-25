package server

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	pathpkg "path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// The names of all files below a folder, in one request. The answer goes out while the
// workspace still looks, one JSON object in a line, so that the first names are there at
// once and the page can read them in pieces.

//go:embed code_studio_enter.sh
var codeStudioEnterScript string

//go:embed code_studio_file_list.sh
var codeStudioFileListScript string

var codeStudioFileList = codeStudioProgram(codeStudioGitShell, codeStudioGitRawShell, codeStudioEnterScript, codeStudioFileListScript)

const (
	// codeStudioFileListLimit is how many names one answer has at most.
	codeStudioFileListLimit = 200000
	codeStudioFileListTime  = 2 * time.Minute
	// codeStudioFileListStall ends an answer that nobody reads.
	codeStudioFileListStall = time.Minute
	// codeStudioNamedPaths is how many paths an answer names of a larger number.
	codeStudioNamedPaths = 20
)

// Why a list is not complete.
const (
	codeStudioListLimit        = "limit"
	codeStudioListTime         = "time"
	codeStudioListRepositories = "repositories" // too many of them, or one lies too deep
	codeStudioListFailed       = "failed"
)

// codeStudioNamed counts paths and names the first of them.
type codeStudioNamed struct {
	Count int      `json:"count"`
	Paths []string `json:"paths"`
}

func (n *codeStudioNamed) add(path string) {
	n.Count++
	if len(n.Paths) < codeStudioNamedPaths && utf8.ValidString(path) {
		n.Paths = append(n.Paths, path)
	}
}

// handleFileList is GET /api/code-studio/files/list?path=&limit=.
func (h codeStudioHandlers) handleFileList(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	path, ok := codeStudioPath(w, r.URL.Query().Get("path"))
	if !ok {
		return
	}
	limit := codeStudioFileListLimit
	if raw := r.URL.Query().Get("limit"); raw != "" {
		number, err := strconv.Atoi(raw)
		if err != nil || number < 1 {
			refuseCodeStudioRequest(w, "The limit is not valid.")
			return
		}
		limit = min(number, limit)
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
	reading, done, err := h.beginCodeStudioReading(r, b)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	defer done()
	ctx, cancel := context.WithTimeout(reading, codeStudioFileListTime)
	defer cancel()

	answer := &codeStudioLines{w: w, controller: http.NewResponseController(w)}
	names := newCodeStudioFileNames(path, limit, func(paths []string) error { return answer.send(map[string]any{"paths": paths}) })
	code, err := streams.Stream(ctx, codeStudioStream{Stdout: names, Stderr: names.complaints(), Argv: []string{"sh", "-c",
		codeStudioFileList, "aurago-list", b.Info().Root, codeStudioRelativePath(path)}})
	if r.Context().Err() != nil {
		return // the page has left
	}
	last, err := names.end(code, err)
	if reading.Err() != nil {
		err = h.server.codeStudioAccessOf(r, b.Info().ID).interruption()
	}
	if err != nil {
		if !answer.begun {
			writeCodeStudioOpError(w, err)
			return
		}
		failure := codeStudioAnswerTo(err)
		logCodeStudioError(failure)
		last.Complete, last.Reason, last.Error, last.Code = false, codeStudioListFailed, failure.Message, failure.Code
	}
	_ = answer.send(last)
}

// beginCodeStudioReading admits a request that only reads, but for a long time. Its context
// ends when the settings no longer allow Code Studio.
func (h codeStudioHandlers) beginCodeStudioReading(r *http.Request, b codeStudioBackend) (context.Context, context.CancelFunc, error) {
	ctx, done, err := h.server.beginDesktopOperation(withCodeStudioWork(r.Context()), desktopRead)
	if err != nil {
		return nil, nil, h.server.codeStudioAccessOf(r, b.Info().ID).interruption()
	}
	return ctx, done, nil
}

// codeStudioLines is an answer of one JSON object in each line. The first one decides that
// the request has succeeded.
type codeStudioLines struct {
	w          http.ResponseWriter
	controller *http.ResponseController
	begun      bool
}

func (l *codeStudioLines) send(value any) error {
	if !l.begun {
		l.begun = true
		l.w.Header().Set("Content-Type", "application/x-ndjson; charset=utf-8")
		l.w.Header().Set("Cache-Control", "no-store")
		l.w.Header().Set("X-Accel-Buffering", "no")
	}
	_ = l.controller.SetWriteDeadline(time.Now().Add(codeStudioFileListStall))
	encoder := json.NewEncoder(l.w)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		return err
	}
	_ = l.controller.Flush()
	return nil
}

// codeStudioFileListEnd is the last line of the answer. Without it the answer broke off.
type codeStudioFileListEnd struct {
	Status       string          `json:"status"`
	Path         string          `json:"path"`
	Count        int             `json:"count"`
	Complete     bool            `json:"complete"`
	Reason       string          `json:"reason,omitempty"`
	Error        string          `json:"error,omitempty"`
	Code         string          `json:"code,omitempty"`
	Repositories []string        `json:"repositories"` // whose files Git has named, "" for the root
	Unreadable   codeStudioNamed `json:"unreadable"`   // folders
	InvalidNames int             `json:"invalid_names"`
}

var errCodeStudioFileListFull = errors.New("the list has as many names as were asked for")

// codeStudioFileNames reads what code_studio_file_list.sh prints. pass gets the names, from
// the workspace on, in pieces as they come.
type codeStudioFileNames struct {
	pass  func(paths []string) error
	limit int
	last  codeStudioFileListEnd

	rest       []byte // the beginning of a record
	batch      []string
	folder     string // the folder of the request, "" or with a slash at its end
	in         string // the folder of the names that follow, in the same way
	git, gone  bool   // Git has named them; they are no files
	begun      bool
	complete   bool // the script has come to its end
	leftOut    bool // a repository has no list
	before     string
	missing    map[string]bool
	repository map[string]bool

	complaint codeStudioFileComplaints
}

func newCodeStudioFileNames(path string, limit int, pass func([]string) error) *codeStudioFileNames {
	n := &codeStudioFileNames{pass: pass, limit: limit, repository: map[string]bool{},
		last: codeStudioFileListEnd{Status: "ok", Path: path, Repositories: []string{}}}
	if path != codeStudioWorkspaceRoot {
		n.folder = codeStudioRelativePath(path) + "/"
	}
	n.complaint.folder, n.complaint.in = n.folder, n.folder
	n.complaint.unreadable.Paths = []string{}
	return n
}

func (n *codeStudioFileNames) Write(p []byte) (int, error) {
	n.rest = append(n.rest, p...)
	records := n.rest
	for {
		end := bytes.IndexByte(records, 0)
		if end < 0 {
			break
		}
		if err := n.take(string(records[:end])); err != nil {
			_ = n.flush()
			return 0, err
		}
		records = records[end+1:]
	}
	if n.rest = append(n.rest[:0], records...); len(n.rest) > codeStudioRecordLimit {
		return 0, codeStudioBadRequest("the list has a name without an end")
	}
	if err := n.flush(); err != nil {
		return 0, err
	}
	return len(p), nil
}

func (n *codeStudioFileNames) flush() error {
	if len(n.batch) == 0 {
		return nil
	}
	err := n.pass(n.batch)
	n.batch = nil
	return err
}

func (n *codeStudioFileNames) take(record string) error {
	if !n.begun {
		n.begun = strings.HasSuffix(record, "//list")
		return nil
	}
	if mark, ok := strings.CutPrefix(record, "//"); ok {
		n.mark(mark)
		return nil
	}
	name := n.in + strings.TrimPrefix(record, "./")
	switch {
	case n.gone:
		n.missing[name] = true
	case n.git && strings.HasSuffix(name, "/"):
		// Git does not look into another repository.
		n.leftOut = n.leftOut || !n.repository[strings.TrimSuffix(name, "/")] && !codeStudioDependencyPath(name)
	case n.missing[name], name == n.before, strings.Contains("/"+name, "/.aurago-"):
		// A file with a conflict is in the list of Git three times.
	case !utf8.ValidString(name):
		n.last.InvalidNames++
	case n.last.Count == n.limit:
		return errCodeStudioFileListFull
	default:
		n.batch, n.before = append(n.batch, name), name
		n.last.Count++
	}
	return nil
}

func (n *codeStudioFileNames) mark(mark string) {
	what, where, _ := strings.Cut(mark, " ")
	folder := codeStudioListFolder(n.folder, where)
	n.gone, n.git, n.before = what == "gone", what == "git", ""
	switch what {
	case "repository":
		n.repository[strings.TrimSuffix(folder, "/")] = true
	case "more":
		n.leftOut = true
	case "gone":
		n.in, n.missing = folder, map[string]bool{}
	case "git":
		n.last.Repositories = append(n.last.Repositories, strings.TrimSuffix(folder, "/"))
	case "in":
		n.in, n.missing = folder, nil
	case "end":
		n.complete = true
	}
}

// codeStudioListFolder is a folder that the script names, below the one of the request.
func codeStudioListFolder(folder, where string) string {
	if where = strings.TrimPrefix(where, "./"); where == "" || where == "." {
		return folder
	}
	return folder + where + "/"
}

// complaints reads the standard error of the script.
func (n *codeStudioFileNames) complaints() io.Writer { return &n.complaint }

// end returns the last line of the answer. The error is why there is no list, or why it ends
// too early.
func (n *codeStudioFileNames) end(code int, err error) (codeStudioFileListEnd, error) {
	n.last.Unreadable = n.complaint.named()
	switch {
	case errors.Is(err, errCodeStudioFileListFull):
		n.last.Reason, err = codeStudioListLimit, nil
	case errors.Is(err, context.DeadlineExceeded) && n.begun:
		n.last.Reason, err = codeStudioListTime, nil
	case err != nil:
	case n.complete && n.leftOut:
		n.last.Reason = codeStudioListRepositories
	case n.complete:
		n.last.Complete = true
	case code == codeStudioNoTool:
		err = codeStudioToolMissing("This needs find, which is not installed in the workspace.")
	default:
		if err = codeStudioEnterError(code); err == nil {
			err = codeStudioBadRequest("the list ended with code " + strconv.Itoa(code))
		}
	}
	return n.last, err
}

// codeStudioDependencyPath reports whether a path leads through a folder that the list leaves
// out where Git does not decide.
func codeStudioDependencyPath(path string) bool {
	return slices.ContainsFunc(strings.Split(strings.TrimSuffix(path, "/"), "/"), func(part string) bool {
		return slices.Contains(codeStudioDependencyFolders, part)
	})
}

// codeStudioDependencyFolders is deps of code_studio_file_list.sh.
var codeStudioDependencyFolders = strings.Fields(`node_modules bower_components .venv venv __pycache__ .tox site-packages .cache
	.local .cargo .rustup .gradle .m2 .npm .nvm .terraform .next .nuxt .svn .hg`)

// codeStudioUnreadable is how find (GNU, BusyBox and BSD) and Git name a folder that they may
// not open.
var codeStudioUnreadable = regexp.MustCompile(`^(?:find: |warning: could not open directory )'?(.+?)/?'?: Permission denied$`)

// codeStudioFileComplaints collects the folders that could not be read.
type codeStudioFileComplaints struct {
	mu         sync.Mutex
	rest       []byte
	folder, in string
	known      map[string]bool
	unreadable codeStudioNamed
}

func (c *codeStudioFileComplaints) Write(p []byte) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.rest = append(c.rest, p...)
	for {
		line, rest, ok := bytes.Cut(c.rest, []byte("\n"))
		if !ok {
			break
		}
		c.take(string(line))
		c.rest = rest
	}
	if len(c.rest) > codeStudioLaunchNoiseLimit {
		c.rest = nil // no line of the script is that long
	}
	return len(p), nil
}

func (c *codeStudioFileComplaints) take(line string) {
	if mark, ok := strings.CutPrefix(line, "//"); ok {
		if what, where, _ := strings.Cut(mark, " "); what == "gone" || what == "in" {
			c.in = codeStudioListFolder(c.folder, where)
		}
		return
	}
	found := codeStudioUnreadable.FindStringSubmatch(line)
	if found == nil {
		return
	}
	path := pathpkg.Join(codeStudioWorkspaceRoot, c.in, found[1])
	if c.known[path] {
		return // the script looks twice
	}
	if c.known == nil {
		c.known = map[string]bool{}
	}
	c.known[path] = true
	c.unreadable.add(path)
}

func (c *codeStudioFileComplaints) named() codeStudioNamed {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.unreadable
}
