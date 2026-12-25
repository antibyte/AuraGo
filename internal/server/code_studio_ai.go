package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/budget"
	"aurago/internal/codehistory"
)

// AI routes of Code Studio. They need the write scope because every call costs money;
// review and pull request text change nothing and stay usable on a read-only desktop.
// Nothing here writes to the workspace: the answer is a suggestion the page shows.

const (
	codeStudioAIPrefixMax      = 6000
	codeStudioAISuffixMax      = 2000
	codeStudioAIRelatedMax     = 3
	codeStudioAIExcerptMax     = 1500
	codeStudioAISelectionMax   = 40_000
	codeStudioAIAroundMax      = 8000
	codeStudioAIInstructionMax = 4000
	codeStudioAIProblemsMax    = 20
	codeStudioAICommitDiffMax  = 60_000
	codeStudioAIReviewDiffMax  = 120_000
	codeStudioAIPullDiffMax    = 80_000
)

// codeStudioAIModel is the choice every AI request may carry.
type codeStudioAIModel struct {
	ProviderID string `json:"provider_id"`
	Model      string `json:"model"`
}

func (m codeStudioAIModel) chosen() codeStudioAIModel { return m }

// codeStudioAIBody is a decoded request.
type codeStudioAIBody interface {
	chosen() codeStudioAIModel
	check() error // before anything runs or is counted
}

var errCodeStudioAISecret = codeStudioAIError(http.StatusUnprocessableEntity, "ai_secret_file", "This file can hold secrets and is not sent to a model.")

// codeStudioAIFilePath checks the path of a file in a request, absolute or relative to the
// workspace, and returns it without the root. A file that was never saved has none.
func codeStudioAIFilePath(raw string) (string, error) {
	if strings.TrimSpace(raw) == "" {
		return "", nil
	}
	if !strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, `\`) {
		raw = codeStudioWorkspaceRoot + "/" + raw
	}
	full, err := sanitizeCodeStudioPath(raw)
	if err != nil || full == codeStudioWorkspaceRoot || strings.ContainsAny(full, "\r\n") {
		return "", errCodeStudioGitInvalidPath
	}
	path := strings.TrimPrefix(full, codeStudioWorkspaceRoot+"/")
	if codehistory.IsSensitivePath(path) {
		return path, errCodeStudioAISecret
	}
	return path, nil
}

// codeStudioTail and codeStudioHead cut text to a number of characters and then to whole
// lines, if there is one.
func codeStudioTail(text string, limit int) (string, bool) {
	n := utf8.RuneCountInString(text)
	if n <= limit {
		return text, false
	}
	text = string([]rune(text)[n-limit:])
	if _, rest, ok := strings.Cut(text, "\n"); ok {
		text = rest
	}
	return text, true
}

func codeStudioHead(text string, limit int) (string, bool) {
	if utf8.RuneCountInString(text) <= limit {
		return text, false
	}
	text = string([]rune(text)[:limit])
	if end := strings.LastIndexByte(text, '\n'); end >= 0 {
		text = text[:end+1]
	}
	return text, true
}

// serveAI is the frame of all AI routes. When the page is gone, the model call ends, the
// slot is free and nothing is written or logged.
func (h codeStudioHandlers) serveAI(w http.ResponseWriter, r *http.Request, task codeStudioAITask, op desktopOperation,
	body codeStudioAIBody, work func(run *codeStudioAIRun) (any, error)) {
	page := r.Context() // permit adds the end of the permission to the context of r
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, op) {
		return
	}
	codeStudioRequestOf(r.Context()).changesNothing()
	w.Header().Set("Cache-Control", "no-store")
	answer, err := h.runAI(w, r, task, body, work)
	switch {
	case page.Err() != nil:
	case r.Context().Err() != nil:
		workspace, _ := codeStudioWorkspaceID(r)
		writeCodeStudioRemoteError(w, h.server.codeStudioAccessOf(r, workspace).interruption())
	case err != nil:
		h.writeAIError(w, r, err)
	default:
		writeJSON(w, answer)
	}
}

func (h codeStudioHandlers) runAI(w http.ResponseWriter, r *http.Request, task codeStudioAITask, body codeStudioAIBody,
	work func(run *codeStudioAIRun) (any, error)) (any, error) {
	// Reading the body to its end is also what lets the server notice a closed connection.
	if err := decodeJSONRequest(w, r, body, h.server); err != nil {
		if jsonDecodeStatus(err) == http.StatusRequestEntityTooLarge {
			return nil, codeStudioAIError(http.StatusRequestEntityTooLarge, "request_too_large", "The request is too large.")
		}
		return nil, codeStudioAIError(http.StatusBadRequest, "invalid_request", "Invalid JSON")
	}
	if err := body.check(); err != nil {
		return nil, err
	}
	tracker := h.server.budgetTrackerSnapshot()
	if tracker.IsBlocked(task.category) {
		return nil, errCodeStudioAIBudget
	}
	caller := homeDashPrincipal(h.server.ConfigSnapshot(), r).Key
	leave, err := codeStudioAILimiterOf(h.server).enter(task.allowed, caller, time.Now())
	if err != nil {
		return nil, err
	}
	run := &codeStudioAIRun{task: task, logger: h.server.Logger}
	defer func() {
		if run.stop != nil {
			run.stop()
		}
		leave(run.asked)
	}()
	ctx, cancel := context.WithTimeout(r.Context(), codeStudioAIGitTimeout+task.timeout)
	defer cancel()
	run.ctx = budget.WithTracking(ctx, tracker, task.category)
	choice := body.chosen()
	if run.cfg, run.client, run.route, err = resolveCodeStudioAIRoute(run.ctx, h.server, choice.ProviderID, choice.Model); err != nil {
		return nil, err
	}
	return work(run)
}

func (h codeStudioHandlers) writeAIError(w http.ResponseWriter, r *http.Request, err error) {
	var limited *codeStudioAIRateError
	if errors.As(err, &limited) {
		w.Header().Set("Retry-After", fmt.Sprint(limited.seconds()))
	}
	var coded *codeStudioRemoteError
	if errors.As(err, &coded) && coded.Err == nil || errors.As(err, &coded) && strings.HasPrefix(coded.Code, "ai_") {
		writeCodeStudioRemoteError(w, coded)
		return
	}
	h.writeGitError(w, r, err)
}

// ---- ghost text ----

type codeStudioAIExcerpt struct {
	Path string `json:"path"`
	Text string `json:"text"`
}

type codeStudioAICompleteRequest struct {
	codeStudioAIModel
	Path     string                `json:"path"`
	Language string                `json:"language"`
	Prefix   string                `json:"prefix"`
	Suffix   string                `json:"suffix"`
	Related  []codeStudioAIExcerpt `json:"related"`

	data    codeStudioAIData
	skipped []codeStudioAISkipped
}

func (q *codeStudioAICompleteRequest) check() (err error) {
	if q.Path, err = codeStudioAIFilePath(q.Path); err != nil {
		return err
	}
	if codeStudioShowsCredentials(q.Path, q.Prefix+q.Suffix) {
		return errCodeStudioAISecret
	}
	q.data = newCodeStudioAIData(q.Prefix, q.Suffix)
	q.Language = codeStudioOneLine(q.Language, 40)
	related := []codeStudioAIExcerpt{}
	for _, excerpt := range q.Related {
		path, err := codeStudioAIFilePath(excerpt.Path)
		switch {
		case errors.Is(err, errCodeStudioAISecret), err == nil && codeStudioShowsCredentials(path, excerpt.Text):
			q.skipped = append(q.skipped, codeStudioAISkipped{Path: path, Reason: codeStudioSkipSecret})
		case err != nil || path == "":
			return errCodeStudioGitInvalidPath
		case len(related) == codeStudioAIRelatedMax:
			q.skipped = append(q.skipped, codeStudioAISkipped{Path: path, Reason: codeStudioSkipTooLarge})
		default:
			text, cut := codeStudioHead(q.data.mask.hide(excerpt.Text)[0], codeStudioAIExcerptMax)
			if cut {
				q.skipped = append(q.skipped, codeStudioAISkipped{Path: path, Reason: codeStudioSkipTooLarge, Partial: true})
			}
			related = append(related, codeStudioAIExcerpt{Path: path, Text: text})
		}
	}
	q.Related = related
	return nil
}

type codeStudioAICompleteAnswer struct {
	Text    string                `json:"text"`
	Slow    bool                  `json:"slow,omitempty"`
	Skipped []codeStudioAISkipped `json:"skipped,omitempty"`
}

// handleAIComplete is POST /api/code-studio/ai/complete: ghost text at the cursor.
func (h codeStudioHandlers) handleAIComplete(w http.ResponseWriter, r *http.Request) {
	body := &codeStudioAICompleteRequest{}
	h.serveAI(w, r, codeStudioAIComplete, desktopWrite, body, func(run *codeStudioAIRun) (any, error) {
		if err := body.leaveOutIgnored(func(file string, paths []string) (map[string]codeStudioIgnoredState, error) {
			return h.ignoredFiles(run.ctx, r, file, paths)
		}); err != nil {
			return nil, err
		}
		if codeStudioInsideCredential(body.Prefix, body.Suffix) {
			return codeStudioAICompleteAnswer{Skipped: body.skipped}, nil // nothing sensible belongs there
		}
		data, at := body.data, codeStudioCursor{Language: body.Language}
		around := data.mask.hide(body.Prefix, body.Suffix)
		at.Prefix, at.PrefixCut = codeStudioTail(around[0], codeStudioAIPrefixMax)
		at.Suffix, _ = codeStudioHead(around[1], codeStudioAISuffixMax)
		text, cut, err := run.ask(codeStudioAIMessages(codeStudioCompletePrompt, data.completeMessage(body.Path, at, body.Related)),
			run.task.output, 32, false)
		if err != nil {
			return nil, err
		}
		text = cleanCodeStudioCompletion(at, data.answer(text), cut)
		if data.mask.in(text) {
			text = "" // it would write the name of a credential into the file
		}
		return codeStudioAICompleteAnswer{Text: text, Slow: run.slow, Skipped: body.skipped}, nil
	})
}

// ---- edit ----

type codeStudioAIEditRequest struct {
	codeStudioAIModel
	Path        string                   `json:"path"`
	Language    string                   `json:"language"`
	Before      string                   `json:"before"`
	Selection   string                   `json:"selection"`
	After       string                   `json:"after"`
	Instruction string                   `json:"instruction"`
	Diagnostics []codeStudioAIDiagnostic `json:"diagnostics"`
}

func (q *codeStudioAIEditRequest) check() (err error) {
	if q.Path, err = codeStudioAIFilePath(q.Path); err != nil {
		return err
	}
	if q.Instruction = strings.TrimSpace(q.Instruction); q.Instruction == "" {
		return codeStudioAIError(http.StatusBadRequest, "invalid_request", "An instruction is required.")
	}
	if utf8.RuneCountInString(q.Selection) > codeStudioAISelectionMax || utf8.RuneCountInString(q.Instruction) > codeStudioAIInstructionMax {
		return errCodeStudioAITooLarge
	}
	q.Language = codeStudioOneLine(q.Language, 40)
	q.Diagnostics = q.Diagnostics[:min(len(q.Diagnostics), codeStudioAIProblemsMax)]
	if codeStudioShowsCredentials(q.Path, q.Before+q.Selection+q.After) || codeStudioShowsCredentials(q.Path, q.Selection) || codeStudioShowsCredentials("", q.Instruction) {
		return errCodeStudioAISecret
	}
	return nil
}

type codeStudioAIEditAnswer struct {
	Replacement string `json:"replacement"`
	Note        string `json:"note"`
}

// handleAIEdit is POST /api/code-studio/ai/edit: rewrites one selection.
func (h codeStudioHandlers) handleAIEdit(w http.ResponseWriter, r *http.Request) {
	body := &codeStudioAIEditRequest{}
	h.serveAI(w, r, codeStudioAIEdit, desktopWrite, body, func(run *codeStudioAIRun) (any, error) {
		data := newCodeStudioAIData(body.Before, body.Selection, body.After)
		code := data.mask.hide(body.Before, body.Selection, body.After)
		spot := codeStudioEditSpot{Language: body.Language, Selection: code[1], Instruction: data.mask.hide(body.Instruction)[0]}
		spot.Before, _ = codeStudioTail(code[0], codeStudioAIAroundMax)
		spot.After, _ = codeStudioHead(code[2], codeStudioAIAroundMax)
		// The answer is as long as the selection. When it cannot fit, it is not paid for.
		size := run.tokens(spot.Selection)
		if size+200 > run.task.output {
			return nil, errCodeStudioAITooLarge
		}
		problems := []string{}
		for _, problem := range body.Diagnostics {
			problems = append(problems, problem.String())
		}
		answer := codeStudioAIEditAnswer{}
		err := run.answer(codeStudioAIQuestion{system: codeStudioEditPrompt, user: data.editMessage(body.Path, spot, problems),
			repair: codeStudioRepairEdit, data: data, output: min(max(2048, size*3/2+512), run.task.output), need: size + 200,
		}, func(text string) (err error) {
			if answer.Replacement, answer.Note, err = parseCodeStudioEdit(spot, text); err != nil {
				return err
			}
			answer.Note = data.mask.readable(answer.Note)
			answer.Replacement, err = data.mask.restore(answer.Replacement, spot.Selection)
			return err
		})
		return answer, err
	})
}
