package server

import (
	"cmp"
	"net/http"
	"strings"

	"aurago/internal/beyond"
)

// The AI routes that read Git: commit message, review and pull request text. They work in
// the repository of the request, and their paths are relative to it, like those of the Git
// routes.

func (h codeStudioHandlers) openAIRepository(run *codeStudioAIRun, r *http.Request) (codeStudioBackend, codeStudioGitRepoState, error) {
	b, err := h.gitBackendFor(r)
	if err != nil {
		return nil, codeStudioGitRepoState{}, err
	}
	state, err := codeStudioGitRootState(run.ctx, b)
	return b, state, err
}

// language is a line of the prompt: what the user reads is written in their language.
func (run *codeStudioAIRun) language(what string) string {
	return "\nWrite " + what + " in " + beyond.LanguageName(normalizeLang(cmp.Or(strings.TrimSpace(run.cfg.Server.UILanguage), "de"))) + "."
}

// ---- commit message ----

type codeStudioAICommitRequest struct{ codeStudioAIModel }

func (*codeStudioAICommitRequest) check() error { return nil }

type codeStudioAICommitAnswer struct {
	Subject   string                `json:"subject"`
	Body      string                `json:"body"`
	Truncated bool                  `json:"truncated"`
	Skipped   []codeStudioAISkipped `json:"skipped"`
}

// handleAICommitMessage is POST /api/code-studio/ai/commit-message: a message for the staged diff.
func (h codeStudioHandlers) handleAICommitMessage(w http.ResponseWriter, r *http.Request) {
	h.serveAI(w, r, codeStudioAICommit, desktopWrite, &codeStudioAICommitRequest{}, func(run *codeStudioAIRun) (any, error) {
		b, state, err := h.openAIRepository(run, r)
		if err != nil {
			return nil, err
		}
		files, err := readCodeStudioAIDiff(run.ctx, b, 3, "--cached")
		if err != nil {
			return nil, err
		}
		if len(files) == 0 {
			return nil, errCodeStudioAINothing
		}
		subjects := []string{}
		if state.Head != "" {
			if subjects, err = readCodeStudioSubjects(run.ctx, b, 10, state.Head); err != nil {
				return nil, err
			}
		}
		recent := strings.Join(subjects, "\n")
		diff := run.fitDiff(files, codeStudioAICommitDiffMax, false, codeStudioCommitPrompt+recent)
		data := newCodeStudioAIData(diff.Text, recent)
		user := data.block("Staged diff:", diff.Text)
		if recent != "" {
			user = data.block("Recent subjects, latest first:", recent) + user
		}
		answer := codeStudioAICommitAnswer{Truncated: diff.Truncated, Skipped: diff.Skipped}
		err = run.answer(codeStudioAIQuestion{system: codeStudioCommitPrompt, user: user, repair: codeStudioRepairJSON, data: data, json: true},
			func(text string) (err error) {
				answer.Subject, answer.Body, err = readCodeStudioCommitMessage(text)
				return err
			})
		return answer, err
	})
}

// ---- review ----

type codeStudioAIReviewRequest struct {
	codeStudioAIModel
	Scope string `json:"scope"`
	Base  string `json:"base"`
}

func (q *codeStudioAIReviewRequest) check() error {
	if q.Scope != "staged" && q.Scope != "worktree" && q.Scope != "branch" {
		return codeStudioAIError(http.StatusBadRequest, "invalid_request", "The scope is staged, worktree or branch.")
	}
	return nil
}

type codeStudioAIReviewAnswer struct {
	Findings  []codeStudioAIFinding `json:"findings"`
	Truncated bool                  `json:"truncated"`
	Skipped   []codeStudioAISkipped `json:"skipped"`
}

// handleAIReview is POST /api/code-studio/ai/review: findings for a diff.
func (h codeStudioHandlers) handleAIReview(w http.ResponseWriter, r *http.Request) {
	body := &codeStudioAIReviewRequest{}
	h.serveAI(w, r, codeStudioAIReview, desktopRead, body, func(run *codeStudioAIRun) (any, error) {
		b, state, err := h.openAIRepository(run, r)
		if err != nil {
			return nil, err
		}
		const contextLines = 8
		var files []codeStudioAIFile
		switch body.Scope {
		case "staged":
			files, err = readCodeStudioAIDiff(run.ctx, b, contextLines, "--cached")
		case "worktree":
			files, err = readCodeStudioAIWorktree(run.ctx, b, state, contextLines, codeStudioAIReviewDiffMax)
		default:
			var branch codeStudioAIBranch
			if branch, err = readCodeStudioAIBranch(run.ctx, b, state, body.Base); err == nil {
				files, err = readCodeStudioAIDiff(run.ctx, b, contextLines, branch.From, state.Head)
			}
		}
		if err != nil {
			return nil, err
		}
		if len(files) == 0 {
			return nil, errCodeStudioAINothing
		}
		system := codeStudioReviewPrompt + run.language("title and detail")
		diff := run.fitDiff(files, codeStudioAIReviewDiffMax, true, system)
		answer := codeStudioAIReviewAnswer{Findings: []codeStudioAIFinding{}, Truncated: diff.Truncated, Skipped: diff.Skipped}
		if !diff.shown() {
			return answer, nil // only names: there is nothing to ask a model about
		}
		data := newCodeStudioAIData(diff.Text)
		err = run.answer(codeStudioAIQuestion{system: system, user: data.block("Diff to review:", diff.Text), repair: codeStudioRepairJSON, data: data, json: true},
			func(text string) (err error) {
				answer.Findings, err = readCodeStudioFindings(text, diff.Files)
				return err
			})
		return answer, err
	})
}

// ---- pull request ----

type codeStudioAIPullRequestRequest struct {
	codeStudioAIModel
	Provider string `json:"provider"` // github, gitlab or gitea, for a host nobody can recognise
	Base     string `json:"base"`     // another branch than the default one of the remote
}

func (q *codeStudioAIPullRequestRequest) check() error {
	if q.Provider != "" && !codeStudioKnownHost(q.Provider) {
		return codeStudioAIError(http.StatusBadRequest, "invalid_request", "The provider is github, gitlab or gitea.")
	}
	return nil
}

type codeStudioAIPullRequestAnswer struct {
	Title       string                `json:"title"`
	Body        string                `json:"body"`
	CompareURL  string                `json:"compare_url"`
	CompareURLs map[string]string     `json:"compare_urls,omitempty"` // for an unknown host, by provider
	Provider    string                `json:"provider"`
	Base        string                `json:"base"`
	Head        string                `json:"head"`
	Pushed      bool                  `json:"pushed"`
	Truncated   bool                  `json:"truncated"`
	Skipped     []codeStudioAISkipped `json:"skipped"`
}

// handleAIPullRequest is POST /api/code-studio/ai/pull-request: title, body and compare link.
func (h codeStudioHandlers) handleAIPullRequest(w http.ResponseWriter, r *http.Request) {
	body := &codeStudioAIPullRequestRequest{}
	h.serveAI(w, r, codeStudioAIPullRequest, desktopRead, body, func(run *codeStudioAIRun) (any, error) {
		b, state, err := h.openAIRepository(run, r)
		if err != nil {
			return nil, err
		}
		branch, err := readCodeStudioAIBranch(run.ctx, b, state, body.Base)
		if err != nil {
			return nil, err
		}
		if branch.Head == "" || branch.Head == branch.Base {
			return nil, errCodeStudioAINoBranch
		}
		if branch.From == state.Head {
			return nil, errCodeStudioAINothing
		}
		files, err := readCodeStudioAIDiff(run.ctx, b, 3, branch.From, state.Head)
		if err != nil {
			return nil, err
		}
		list, err := readCodeStudioSubjects(run.ctx, b, codeStudioAISubjects, branch.From+".."+state.Head)
		if err != nil {
			return nil, err
		}
		subjects := strings.Join(list, "\n")
		system := codeStudioPullRequestPrompt + run.language("title and body")
		diff := run.fitDiff(files, codeStudioAIPullDiffMax, false, system+subjects)
		data := newCodeStudioAIData(diff.Text, subjects)
		answer := codeStudioAIPullRequestAnswer{Base: branch.Base, Head: branch.Head, Pushed: branch.Pushed, Truncated: diff.Truncated, Skipped: diff.Skipped}
		answer.CompareURL, answer.Provider, answer.CompareURLs = branch.compareLink(run.ctx, b, body.Provider)
		err = run.answer(codeStudioAIQuestion{system: system, repair: codeStudioRepairJSON, data: data, json: true,
			user: data.block("Commit subjects, latest first:", subjects) + data.block("Branch diff:", diff.Text)},
			func(text string) (err error) {
				answer.Title, answer.Body, err = readCodeStudioPullRequest(text)
				return err
			})
		return answer, err
	})
}
