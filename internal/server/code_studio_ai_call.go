package server

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
)

// codeStudioAITask is one kind of AI request and what it may cost.
type codeStudioAITask struct {
	category string // in the budget and in the log
	allowed  codeStudioAIAllowance
	timeout  time.Duration // for the model, repair attempt included
	output   int           // tokens of the visible answer
	quick    bool          // little thought is enough
	once     bool          // a second try after a network error would come too late
}

// codeStudioAIGitTimeout bounds everything a request does before it asks a model. Together
// with the longest task it stays below the five minutes a Tailscale listener has for an
// answer. A variable only for the tests that run real commands.
var codeStudioAIGitTimeout = 3 * time.Minute

var (
	codeStudioAIComplete    = codeStudioAITask{"code_studio_complete", codeStudioAICompletions, 8 * time.Second, 256, true, true}
	codeStudioAIEdit        = codeStudioAITask{"code_studio_edit", codeStudioAIOthers, 90 * time.Second, 8192, false, false}
	codeStudioAICommit      = codeStudioAITask{"code_studio_commit", codeStudioAIOthers, 60 * time.Second, 600, true, false}
	codeStudioAIReview      = codeStudioAITask{"code_studio_review", codeStudioAIOthers, 110 * time.Second, 4096, false, false}
	codeStudioAIPullRequest = codeStudioAITask{"code_studio_pr", codeStudioAIOthers, 90 * time.Second, 1500, false, false}
)

func codeStudioAIError(status int, code, message string) *codeStudioRemoteError {
	return &codeStudioRemoteError{Status: status, Code: code, Message: message}
}

// codeStudioAIFailure is a call that the provider did not answer. The page chooses its
// words by the reason: auth, quota, rate_limit, refused or no_answer.
func codeStudioAIFailure(reason, message string) *codeStudioRemoteError {
	failure := codeStudioAIError(http.StatusBadGateway, "ai_failed", message)
	failure.Reason = reason
	return failure
}

var (
	errCodeStudioAIBudget   = codeStudioAIError(http.StatusTooManyRequests, "ai_budget", "The budget for AI requests is used up.")
	errCodeStudioAITimeout  = codeStudioAIError(http.StatusGatewayTimeout, "ai_timeout", "The model took too long.")
	errCodeStudioAITooLarge = codeStudioAIError(http.StatusRequestEntityTooLarge, "ai_too_large", "This is too much text for one AI request.")
	errCodeStudioAINoSense  = codeStudioAIError(http.StatusBadGateway, "ai_unreadable", "The answer of the model could not be read.")
	errCodeStudioAICut      = codeStudioAIError(http.StatusBadGateway, "ai_truncated", "The answer of the model is not complete.")
)

// codeStudioAIRun is one admitted AI request with its model.
type codeStudioAIRun struct {
	task   codeStudioAITask
	ctx    context.Context
	cfg    config.Config
	client llm.ChatClient
	route  llm.ModelRoute
	logger *slog.Logger
	stop   context.CancelFunc // ends the time of the model, nil before it is asked
	asked  bool               // a model was called
	slow   bool               // the model thinks before it answers
}

// limits are those of every model that may answer: the client can change to another one.
func (run *codeStudioAIRun) limits(request openai.ChatCompletionRequest) []llm.ModelLimits {
	routes := []llm.ModelRoute{run.route}
	if routed, ok := run.client.(llm.RequestRouteProvider); ok {
		if candidates := routed.CandidateRoutes(request); len(candidates) > 0 {
			routes = candidates
		}
	}
	limits := make([]llm.ModelLimits, len(routes))
	for i, route := range routes {
		limits[i] = llm.ResolveModelLimitsCached(route, run.cfg.Agent.ContextWindow)
		limits[i].Route = route
		run.slow = run.slow || limits[i].Reasoning
	}
	return limits
}

func (run *codeStudioAIRun) tokens(text string) int {
	return prompts.CountTokensForModelContext(run.ctx, text, run.cfg.LLM.Model)
}

// fitDiff cuts a diff to what every candidate model takes in beside the other text.
func (run *codeStudioAIRun) fitDiff(files []codeStudioAIFile, limit int, numbers bool, beside string) codeStudioAIDiff {
	room := math.MaxInt
	for _, limits := range run.limits(openai.ChatCompletionRequest{Model: run.cfg.LLM.Model}) {
		output := run.task.output
		if limits.Reasoning {
			output += llm.ReasoningOutputTokens
		}
		// A small model keeps at least half of its window for the diff.
		room = min(room, limits.ContextWindow-min(output, limits.ContextWindow/2))
	}
	room -= run.tokens(beside) + 600 // marks around the blocks and the reserve of the budget
	for {
		diff := fitCodeStudioAIDiff(files, limit, numbers)
		size := run.tokens(diff.Text)
		if size <= room || limit <= 1000 {
			return diff
		}
		limit = max(1000, min(limit*9/10, int(float64(limit)*0.95*float64(max(room, 1))/float64(size))))
	}
}

// ask sends one request. output is the room for the visible answer and need the least of
// it that makes sense; a model without that room is not asked.
func (run *codeStudioAIRun) ask(messages []openai.ChatCompletionMessage, output, need int, json bool) (text string, cut bool, err error) {
	request := openai.ChatCompletionRequest{Model: run.cfg.LLM.Model, Messages: messages, Temperature: 0.2}
	if run.task.quick {
		request.ReasoningEffort = beyondReasoningEffort(&run.cfg, false)
	}
	if json {
		request.ResponseFormat = llm.JSONResponseFormat(llm.ResolveConfigProviderCapabilities(&run.cfg).StructuredOutputs)
	}
	room, wanted := math.MaxInt, output
	for _, limits := range run.limits(request) {
		physical := request
		physical.Model = limits.Route.Model
		room = min(room, budget.CompletionOutputRoom(run.ctx, physical, limits, prompts.CountTokensForModelContext))
		if limits.Reasoning {
			wanted = output + llm.ReasoningOutputTokens
		}
	}
	if err := run.ctx.Err(); err != nil {
		return "", false, run.failed(err)
	}
	if room < need {
		return "", false, errCodeStudioAITooLarge
	}
	request.MaxTokens = min(wanted, room)
	if run.stop == nil {
		// Only now, so that a slow repository takes no time from the model.
		run.ctx, run.stop = context.WithTimeout(run.ctx, run.task.timeout)
	}
	ctx := run.ctx
	if run.task.once {
		ctx = llm.WithSingleCompletionAttempt(ctx)
	}
	run.asked = true
	response, err := budget.CompleteChat(ctx, run.client, request, run.route, run.task.category, request.MaxTokens, prompts.CountTokensForModelContext)
	if err != nil {
		return "", false, run.failed(err)
	}
	if len(response.Choices) == 0 {
		return "", false, nil
	}
	choice := response.Choices[0]
	if choice.FinishReason == openai.FinishReasonContentFilter {
		return "", false, run.log(codeStudioAIFailure("refused", "The provider refused this request."), "content_filter")
	}
	return choice.Message.Content, strings.EqualFold(string(choice.FinishReason), string(openai.FinishReasonLength)), nil
}

// failed gives a failed call its code. The text of a provider can quote the prompt, the
// key or an address, so neither the answer nor the log shows it.
func (run *codeStudioAIRun) failed(err error) error {
	category := llm.ClassifyError(err)
	switch {
	case errors.Is(run.ctx.Err(), context.Canceled):
		return context.Canceled // nobody waits for this answer
	case errors.Is(err, budget.ErrCompletionBudgetBlocked):
		return errCodeStudioAIBudget
	case errors.Is(err, budget.ErrCompletionBudgetUnavailable), category == llm.ErrCategoryContextLimit:
		return errCodeStudioAITooLarge
	case run.ctx.Err() != nil, errors.Is(err, context.DeadlineExceeded):
		return run.log(errCodeStudioAITimeout, string(category))
	}
	failure := codeStudioAIFailure("no_answer", "The model did not answer.")
	switch category {
	case llm.ErrCategoryAuthError:
		failure = codeStudioAIFailure("auth", "The provider refused the API key.")
	case llm.ErrCategoryQuotaExceeded:
		failure = codeStudioAIFailure("quota", "The quota at the provider is used up.")
	case llm.ErrCategoryRateLimit:
		failure = codeStudioAIFailure("rate_limit", "The provider accepts no more requests at the moment.")
	case llm.ErrCategoryNonRetryableConfig: // for example an unknown model or a filter for content
		failure = codeStudioAIFailure("refused", "The provider refused this request.")
	}
	return run.log(failure, string(category))
}

func (run *codeStudioAIRun) log(err *codeStudioRemoteError, category string) error {
	if run.logger != nil {
		run.logger.Warn("code studio AI request failed", "task", run.task.category, "code", err.Code, "category", category,
			"provider", run.route.ProviderID, "model", run.cfg.LLM.Model)
	}
	return err
}

// codeStudioAIQuestion is a request whose answer has to be read.
type codeStudioAIQuestion struct {
	system, user, repair string
	data                 codeStudioAIData
	output, need         int // 0: the output of the task, and 200 tokens
	json                 bool
}

// clean takes out of an answer what only the prompt needed. JSON answers are text for
// people; an edit goes into a file and gets its credentials back there.
func (question codeStudioAIQuestion) clean(text string) string {
	text = question.data.answer(text)
	if question.json {
		text = question.data.mask.readable(text)
	}
	return text
}

// answer asks and reads the answer. An answer nobody can read goes back once: small models
// often get the form right when they see what they wrote.
func (run *codeStudioAIRun) answer(question codeStudioAIQuestion, read func(text string) error) error {
	if question.output == 0 {
		question.output, question.need = run.task.output, 200
	}
	messages := codeStudioAIMessages(question.system, question.user)
	text, cut, err := run.ask(messages, question.output, question.need, question.json)
	if err != nil {
		return err
	}
	if cut {
		return run.log(errCodeStudioAICut, "length")
	}
	first := read(question.clean(text))
	if first == nil {
		return nil
	}
	if strings.TrimSpace(text) != "" {
		// A file can make the model write control tokens. Credentials need no name here: the
		// model has written this without having seen one.
		messages = append(messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, Content: question.data.inert(text)})
	}
	messages = append(messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: question.repair})
	text, cut, err = run.ask(messages, question.output, question.need, question.json)
	switch {
	case errors.Is(err, errCodeStudioAITooLarge): // no room for the second try
	case err != nil:
		return err
	case cut:
		first = errCodeStudioAITruncated
	default:
		first = read(question.clean(text))
	}
	switch {
	case first == nil:
		return nil
	case errors.Is(first, errCodeStudioAITruncated):
		return run.log(errCodeStudioAICut, "incomplete")
	case errors.Is(first, errCodeStudioAISecretCopied):
		return run.log(errCodeStudioAISecretCopied, "credential")
	}
	return run.log(errCodeStudioAINoSense, "form")
}
