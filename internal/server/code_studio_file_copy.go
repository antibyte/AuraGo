package server

import (
	"bytes"
	"context"
	_ "embed"
	"errors"
	"net/http"
	pathpkg "path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Copying a file or a folder inside the workspace. The copy is made under a hidden name and
// gets the right one in a single step, so that nobody ever finds a half of it.

//go:embed code_studio_file_copy.sh
var codeStudioFileCopyScript string

const (
	// codeStudioCopyTime is far below the age at which the script takes a copy for a dead one.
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
		writeCodeStudioOpError(w, h.server.codeStudioAccessOf(r, b.Info().ID).interruption())
	case err != nil:
		h.writeSaveError(w, err)
	default:
		writeJSON(w, result.kept.in(map[string]any{"status": "ok", "path": from, "new_path": to, "type": result.Type, "skipped": result.Skipped}))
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
	kept    codeStudioKept
}

func (h codeStudioHandlers) copyCodeStudioFile(ctx context.Context, b codeStudioStreamBackend, from, to string, replace bool) (codeStudioCopy, error) {
	mark, err := newContainerTerminalNonce()
	if err != nil {
		return codeStudioCopy{}, err
	}
	target := codeStudioRelativePath(pathpkg.Dir(to))
	occupied := "keep"
	if replace {
		occupied = "replace"
	}
	output, complaints := &codeStudioCopyOutput{from: from}, &codeStudioCopyComplaints{}
	run := func(ctx context.Context, limit time.Duration, action string, args ...string) (int, error) {
		ctx, cancel := context.WithTimeout(ctx, limit)
		defer cancel()
		return b.Stream(ctx, codeStudioStream{Stdout: output, Stderr: complaints, Long: true, Argv: append([]string{"sh", "-c",
			codeStudioProgram(codeStudioEnterScript, codeStudioFileCopyScript), "aurago-copy", action, b.Info().Root, mark}, args...)})
	}
	code, err := run(ctx, codeStudioCopyTime, "copy", codeStudioRelativePath(pathpkg.Dir(from)), pathpkg.Base(from), target, pathpkg.Base(to), occupied)
	if err == nil {
		err = output.failure(code, complaints)
	}
	var replaced *codeStudioRemoval
	if err == nil {
		// From here on it is a matter of moments, and whoever has left finds the copy.
		ctx = context.WithoutCancel(ctx)
		stage, place := output.places(to)
		if replace && place == to {
			replaced, _ = h.keepCodeStudioTarget(ctx, b, codeStudioRelativePath(to))
		}
		err = b.Move(ctx, stage, place, replace && place == to)
	}
	if err != nil {
		if output.stage != "" || code < 0 {
			if left, failed := run(context.WithoutCancel(ctx), codeStudioCopyCleanTime, "clean", "", "", target); failed != nil || left != 0 {
				h.warnCodeStudioFiles("code studio could not remove an unfinished copy", "exit_code", left, "error", failed)
			}
		}
		return codeStudioCopy{}, err
	}
	h.notifyWorkspaceChange(b.Info().ID, to)
	return codeStudioCopy{Type: output.kind, Skipped: output.skipped, kept: replaced.answer(ctx, false)}, nil
}

// codeStudioCopyOutput reads the records of code_studio_file_copy.sh.
type codeStudioCopyOutput struct {
	from string

	rest           []byte
	stage, missing string // the hidden name, and the folders that are a part of the copy
	there, kind    string
	code           int // of cp
	ended          bool
	skipped        codeStudioNamed
}

func (o *codeStudioCopyOutput) Write(p []byte) (int, error) {
	o.rest = append(o.rest, p...)
	for {
		record, rest, ok := bytes.Cut(o.rest, []byte{0})
		if !ok {
			break
		}
		o.take(string(record))
		o.rest = rest
	}
	if len(o.rest) > codeStudioRecordLimit {
		return 0, errors.New("the copy has a record without an end")
	}
	return len(p), nil
}

func (o *codeStudioCopyOutput) take(record string) {
	what, value, marked := strings.Cut(record, " ")
	switch {
	case marked && strings.HasSuffix(what, "//stage"): // the shell can say something before the first one
		o.stage, o.skipped = value, codeStudioNamed{Paths: []string{}}
	case marked && strings.HasSuffix(what, "//there"):
		o.there = value
	case marked && what == "//missing":
		o.missing = value
	case marked && what == "//kind":
		o.kind = value
	case marked && what == "//code":
		o.code, _ = strconv.Atoi(value)
		o.ended = true
	case strings.HasPrefix(record, "./"):
		o.skipped.add(o.from + record[1:])
	}
}

// failure returns why there is no complete copy.
func (o *codeStudioCopyOutput) failure(code int, complaints *codeStudioCopyComplaints) error {
	switch code {
	case codeStudioFileExists:
		return codeStudioOccupiedError{o.there}
	case codeStudioCopySpecial:
		return errCodeStudioSpecialFile
	case codeStudioCopyInside:
		return errCodeStudioCopyInside
	}
	if err := codeStudioEnterError(code); err != nil {
		return err
	}
	if complaint := complaints.serious(); complaint != "" || code != 0 || !o.ended {
		return codeStudioCopyFailure(complaint)
	}
	switch o.kind {
	case codeStudioThingFile, codeStudioThingFolder, codeStudioThingLink:
		return nil
	case codeStudioThingSpecial:
		return errCodeStudioSpecialFile
	}
	return codeStudioCopyFailure("")
}

// places returns the hidden path of the copy and the path that it gets. With new folders
// around the copy that is the outermost of them.
func (o *codeStudioCopyOutput) places(to string) (stage, place string) {
	if o.missing == "" {
		return pathpkg.Join(pathpkg.Dir(to), o.stage), to
	}
	first, _, _ := strings.Cut(o.missing, "/")
	folder := strings.TrimSuffix(strings.TrimSuffix(pathpkg.Dir(to), o.missing), "/")
	return folder + "/" + o.stage, folder + "/" + first
}

func codeStudioCopyFailure(complaint string) error {
	err := errors.New("copy: " + complaint)
	known := codeStudioAnswerTo(codeStudioBadRequest(complaint))
	switch known.Code {
	case "disk_full", "file_system_readonly":
		return &codeStudioRemoteError{Status: known.Status, Code: known.Code, Message: known.Message, Err: err}
	case "permission_denied":
		return &codeStudioRemoteError{Status: known.Status, Code: known.Code, Err: err,
			Message: "The account of the workspace may not read all of the files. Nothing was copied."}
	}
	return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "copy_failed", Message: "Not everything could be copied, so there is no copy.", Err: err}
}

// codeStudioCopyComplaints keeps what cp says. It goes on after most of its complaints.
type codeStudioCopyComplaints struct {
	mu   sync.Mutex
	rest []byte
	said []string // the serious ones, not more than a few
}

// codeStudioCopyHarmless are complaints about what belongs to no copy: special files, which
// the answer names, files that somebody has deleted meanwhile, and owners and times that this
// account may not set or the disk does not have.
var codeStudioCopyHarmless = regexp.MustCompile(`preserv|cannot create special file|create node|create fifo|socket|not copied` +
	`|(?:cannot stat|can't stat|cannot access|cannot open|can't open) .*: No such file or directory$`)

func (c *codeStudioCopyComplaints) Write(p []byte) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.rest = append(c.rest, p...)
	for {
		line, rest, ok := bytes.Cut(c.rest, []byte("\n"))
		if !ok {
			break
		}
		c.rest = rest
		c.take(string(line))
	}
	if len(c.rest) > codeStudioLaunchNoiseLimit {
		c.rest = nil
	}
	return len(p), nil
}

func (c *codeStudioCopyComplaints) take(line string) {
	program, text, ok := strings.Cut(line, ": ")
	if !ok || !slices.Contains([]string{"cp", "mkdir"}, program) || codeStudioCopyHarmless.MatchString(text) || len(c.said) == 20 {
		return
	}
	c.said = append(c.said, text)
}

// serious returns the complaint that explains the failure best: a full disk is behind many
// of the others.
func (c *codeStudioCopyComplaints) serious() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, line := range c.said {
		if codeStudioAnswerTo(codeStudioBadRequest(line)).Code == "disk_full" {
			return line
		}
	}
	return strings.Join(c.said, "\n")
}
