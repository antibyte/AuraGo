package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/security"
	"aurago/internal/tools"
	"aurago/internal/tubewatch"
)

// TubeWatchService is the part of *tubewatch.Service that the tubewatch tool uses.
type TubeWatchService interface {
	State(ctx context.Context) (tubewatch.State, error)
	Videos(ctx context.Context, q tubewatch.VideoQuery) (tubewatch.VideoPage, error)
	Video(ctx context.Context, id string) (tubewatch.Video, error)
	AddChannel(ctx context.Context, req tubewatch.AddChannelRequest) (tubewatch.Channel, error)
	UpdateChannel(ctx context.Context, id string, p tubewatch.ChannelPatch) (tubewatch.Channel, error)
	RemoveChannel(ctx context.Context, id string) error
	RequestSummary(ctx context.Context, videoID string) (tubewatch.Job, error)
}

var _ TubeWatchService = (*tubewatch.Service)(nil)

const (
	tubeWatchDefaultLimit = 20
	tubeWatchMaxLimit     = 50
	tubeWatchInputRunes   = 300
	tubeWatchTitleRunes   = 120
	tubeWatchChannelRunes = 60
	tubeWatchHandleRunes  = 40
	tubeWatchSummaryRunes = 3000
	// tubeWatchListBytes keeps a list reply below the smallest inline tool
	// result budget (toolResultInlineFloor), so it reaches the model whole.
	tubeWatchListBytes = 4200
)

var (
	tubeWatchChannelIDPattern = regexp.MustCompile(`^UC[A-Za-z0-9_-]{22}$`)
	tubeWatchVideoIDPattern   = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
	// tubeWatchCodePattern admits the server's own short codes (modes, states,
	// error codes, languages) as plain fields outside the isolated block.
	tubeWatchCodePattern = regexp.MustCompile(`^[a-z0-9_]{1,40}$`)
)

var tubeWatchTool struct {
	mu  sync.RWMutex
	svc TubeWatchService
}

// SetTubeWatchService publishes the server-owned TubeWatch service to the
// tubewatch tool; nil withdraws it.
func SetTubeWatchService(svc TubeWatchService) {
	tubeWatchTool.mu.Lock()
	defer tubeWatchTool.mu.Unlock()
	tubeWatchTool.svc = svc
}

// WithdrawTubeWatchService clears the published service only while it is svc.
func WithdrawTubeWatchService(svc TubeWatchService) {
	if svc == nil {
		return
	}
	tubeWatchTool.mu.Lock()
	defer tubeWatchTool.mu.Unlock()
	if tubeWatchTool.svc == svc {
		tubeWatchTool.svc = nil
	}
}

// TubeWatchToolAvailable reports whether a TubeWatch service is published.
func TubeWatchToolAvailable() bool {
	return currentTubeWatchService() != nil
}

func currentTubeWatchService() TubeWatchService {
	tubeWatchTool.mu.RLock()
	defer tubeWatchTool.mu.RUnlock()
	return tubeWatchTool.svc
}

type tubeWatchRequest struct {
	Operation     string
	Channel       string
	Limit         int
	Query         string
	Input         string
	Mode          string
	IncludeShorts *bool
	ID            string
	Video         string
}

// decodeTubeWatchArgs reads a tubewatch call from native params first and
// falls back to the shared ToolCall fields of text-mode calls.
func decodeTubeWatchArgs(tc ToolCall) tubeWatchRequest {
	return tubeWatchRequest{
		Operation:     strings.ToLower(strings.TrimSpace(firstNonEmptyToolString(tc.Operation, toolArgString(tc.Params, "operation")))),
		Channel:       strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "channel", "channel_id"), tc.Channel, tc.ChannelID)),
		Limit:         firstNonEmptyInt(toolArgInt(tc.Params, 0, "limit"), tc.Limit),
		Query:         strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "query"), tc.Query)),
		Input:         strings.TrimSpace(toolArgString(tc.Params, "input")),
		Mode:          strings.ToLower(strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "mode"), tc.Mode))),
		IncludeShorts: toolArgBoolPtr(tc.Params, "include_shorts"),
		ID:            strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "id"), tc.ID)),
		Video:         strings.TrimSpace(toolArgString(tc.Params, "video", "video_id")),
	}
}

// dispatchTubeWatch runs the tubewatch tool against the published service.
func dispatchTubeWatch(ctx context.Context, tc ToolCall, dc *DispatchContext) string {
	req := decodeTubeWatchArgs(tc)
	if dc != nil && dc.Logger != nil {
		dc.Logger.Info("LLM requested TubeWatch", "operation", req.Operation)
	}
	// The schema gate needs all three switches; a call that slipped through a stale schema is refused here.
	var cfg *config.Config
	if dc != nil {
		cfg = dc.Cfg
	}
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return "Tool Output: " + tubeWatchFailure("policy_denied", "disabled", "TubeWatch is off because the virtual desktop is disabled.")
	}
	if !cfg.VirtualDesktop.AllowAgentControl || !cfg.Tools.VirtualDesktop.Enabled {
		return "Tool Output: " + tubeWatchFailure("policy_denied", "disabled", "The user has not allowed the agent to control the desktop, so TubeWatch is not available to the agent.")
	}
	svc := currentTubeWatchService()
	if svc == nil {
		return "Tool Output: " + tubeWatchFailure("error", "unavailable", "TubeWatch is not running right now; try again shortly.")
	}
	return "Tool Output: " + executeTubeWatch(ctx, svc, req)
}

func executeTubeWatch(ctx context.Context, svc TubeWatchService, req tubeWatchRequest) string {
	switch req.Operation {
	case "list_new":
		return tubeWatchListNew(ctx, svc, req)
	case "list_channels":
		return tubeWatchListChannels(ctx, svc, req)
	case "add_channel":
		return tubeWatchAddChannel(ctx, svc, req)
	case "remove_channel":
		return tubeWatchRemoveChannel(ctx, svc, req)
	case "set_mode":
		return tubeWatchSetMode(ctx, svc, req)
	case "summarize_video":
		return tubeWatchSummarizeVideo(ctx, svc, req)
	default:
		return tubeWatchFailure("error", "invalid_input", "operation must be list_new, list_channels, add_channel, remove_channel, set_mode or summarize_video.")
	}
}

func tubeWatchListNew(ctx context.Context, svc TubeWatchService, req tubeWatchRequest) string {
	if req.Channel != "" && !tubeWatchChannelIDPattern.MatchString(req.Channel) {
		return tubeWatchFailure("error", "invalid_input", "channel must be a UC... channel ID from list_channels.")
	}
	limit := req.Limit
	if limit <= 0 {
		limit = tubeWatchDefaultLimit
	}
	if limit > tubeWatchMaxLimit {
		limit = tubeWatchMaxLimit
	}
	page, err := svc.Videos(ctx, tubewatch.VideoQuery{Filter: "new", ChannelID: req.Channel, Limit: limit})
	if err != nil {
		return tubeWatchErrorFor(err)
	}
	var lines strings.Builder
	items := []map[string]any{}
	used, more := 0, page.Next != ""
	for _, v := range page.Videos {
		if !tubeWatchVideoIDPattern.MatchString(v.ID) || !tubeWatchChannelIDPattern.MatchString(v.ChannelID) {
			continue
		}
		if len(items) == limit {
			more = true
			break
		}
		n := len(items) + 1
		line := fmt.Sprintf("%d. %s | %s", n, tubeWatchClip(v.Title, tubeWatchTitleRunes), tubeWatchClip(v.ChannelTitle, tubeWatchChannelRunes))
		item := map[string]any{"n": n, "video_id": v.ID, "channel_id": v.ChannelID, "summary": tubeWatchSummaryState(v)}
		if !v.PublishedAt.IsZero() {
			item["published_at"] = v.PublishedAt.UTC().Format(time.RFC3339)
		}
		if v.IsShort {
			item["short"] = true
		}
		if !tubeWatchFits(&used, line, item) {
			more = true
			break
		}
		lines.WriteString(line + "\n")
		items = append(items, item)
	}
	payload := map[string]any{"status": "success", "operation": "list_new", "returned": len(items), "videos": items,
		"format": "titles: n. video title | channel title"}
	if len(items) > 0 {
		payload["titles"] = security.IsolateExternalData(strings.TrimRight(lines.String(), "\n"))
	} else {
		payload["note"] = "No unseen videos."
	}
	if more {
		payload["more"] = true
	}
	return tubeWatchResult(payload)
}

func tubeWatchListChannels(ctx context.Context, svc TubeWatchService, req tubeWatchRequest) string {
	state, err := svc.State(ctx)
	if err != nil {
		return tubeWatchErrorFor(err)
	}
	query := strings.ToLower(req.Query)
	var lines strings.Builder
	items := []map[string]any{}
	matched, used, truncated := 0, 0, false
	for _, c := range state.Channels {
		if !tubeWatchChannelIDPattern.MatchString(c.ID) {
			continue
		}
		if query != "" && !strings.Contains(strings.ToLower(c.Title+" "+c.Handle), query) {
			continue
		}
		matched++
		if truncated {
			continue
		}
		n := len(items) + 1
		line := fmt.Sprintf("%d. %s", n, tubeWatchClip(c.Title, tubeWatchChannelRunes))
		if handle := tubeWatchClip(c.Handle, tubeWatchHandleRunes); handle != "" {
			line += " | " + handle
		}
		item := tubeWatchChannelFields(c)
		item["n"] = n
		if !tubeWatchFits(&used, line, item) {
			truncated = true
			continue
		}
		lines.WriteString(line + "\n")
		items = append(items, item)
	}
	payload := map[string]any{"status": "success", "operation": "list_channels", "total": matched, "returned": len(items),
		"channels": items, "unseen_total": state.Counts.New, "read_only": state.ReadOnly, "format": "titles: n. channel title | @handle"}
	if len(items) > 0 {
		payload["titles"] = security.IsolateExternalData(strings.TrimRight(lines.String(), "\n"))
	}
	if truncated {
		payload["more"] = true
		payload["note"] = "More channels match; pass query to narrow the list."
	}
	if tubeWatchCodePattern.MatchString(state.Settings.DeliveryChannel) {
		payload["delivery_channel"] = state.Settings.DeliveryChannel
	}
	if state.Pause != nil && state.Pause.Until.After(time.Now()) {
		payload["polling_paused_until"] = state.Pause.Until.UTC().Format(time.RFC3339)
		if tubeWatchCodePattern.MatchString(state.Pause.Reason) {
			payload["pause_reason"] = state.Pause.Reason
		}
	}
	return tubeWatchResult(payload)
}

func tubeWatchAddChannel(ctx context.Context, svc TubeWatchService, req tubeWatchRequest) string {
	if req.Input == "" || utf8.RuneCountInString(req.Input) > tubeWatchInputRunes {
		return tubeWatchFailure("error", "invalid_input", "input is required: an @handle, a youtube.com channel or video address, or a UC... channel ID.")
	}
	mode, ok := tubeWatchMode(req.Mode, tubewatch.ModeList)
	if !ok {
		return tubeWatchFailure("error", "invalid_input", "mode must be list, notify or summarize.")
	}
	shorts := req.IncludeShorts != nil && *req.IncludeShorts
	c, err := svc.AddChannel(ctx, tubewatch.AddChannelRequest{Input: req.Input, Mode: mode, IncludeShorts: shorts})
	if err != nil {
		if errors.Is(err, tubewatch.ErrResolveBusy) {
			return tubeWatchFailure("error", "rate_limited", "TubeWatch is already resolving other channels (two at a time); try again in a minute.")
		}
		if errors.Is(err, tubewatch.ErrRateLimited) {
			return tubeWatchFailure("error", "rate_limited", "YouTube is limiting requests right now, try again later.")
		}
		return tubeWatchErrorFor(err)
	}
	return tubeWatchChannelResult("add_channel", c, "Channel added. Its current videos are stored silently on the first check; only later uploads count as new.")
}

func tubeWatchRemoveChannel(ctx context.Context, svc TubeWatchService, req tubeWatchRequest) string {
	id := firstNonEmptyToolString(req.ID, req.Channel)
	if !tubeWatchChannelIDPattern.MatchString(id) {
		return tubeWatchFailure("error", "invalid_input", "id must be a UC... channel ID from list_channels.")
	}
	if err := svc.RemoveChannel(ctx, id); err != nil {
		return tubeWatchErrorFor(err)
	}
	return tubeWatchResult(map[string]any{"status": "success", "operation": "remove_channel", "id": id,
		"message": "Channel removed together with its videos, summaries and cached thumbnails."})
}

func tubeWatchSetMode(ctx context.Context, svc TubeWatchService, req tubeWatchRequest) string {
	id := firstNonEmptyToolString(req.ID, req.Channel)
	if !tubeWatchChannelIDPattern.MatchString(id) {
		return tubeWatchFailure("error", "invalid_input", "id must be a UC... channel ID from list_channels.")
	}
	mode, ok := tubeWatchMode(req.Mode, "")
	if !ok {
		return tubeWatchFailure("error", "invalid_input", "mode is required: list, notify or summarize.")
	}
	patch := tubewatch.ChannelPatch{Mode: &mode}
	if req.IncludeShorts != nil {
		shorts := *req.IncludeShorts
		patch.IncludeShorts = &shorts
	}
	c, err := svc.UpdateChannel(ctx, id, patch)
	if err != nil {
		return tubeWatchErrorFor(err)
	}
	message := "New uploads are only listed."
	switch mode {
	case tubewatch.ModeNotify:
		message = "New uploads are announced on the desktop and on the owner's configured TubeWatch delivery channel."
	case tubewatch.ModeSummarize:
		message = "New uploads get a summary within the owner's daily limit, delivered only to the owner's configured TubeWatch delivery channel."
	}
	return tubeWatchChannelResult("set_mode", c, message)
}

func tubeWatchSummarizeVideo(ctx context.Context, svc TubeWatchService, req tubeWatchRequest) string {
	id, ok := tubeWatchVideoID(req.Video)
	if !ok {
		return tubeWatchFailure("error", "invalid_input", "video must be a YouTube video address or an 11-character video ID.")
	}
	v, err := svc.Video(ctx, id)
	if err != nil {
		return tubeWatchErrorFor(tubeWatchListedErr(err))
	}
	if v.Summary != nil && (v.Job == nil || v.Job.State == tubewatch.JobDone) {
		return tubeWatchSummaryResult(id, v)
	}
	if v.Job != nil && v.Job.Source != "notify" {
		switch v.Job.State {
		case tubewatch.JobTranscript, tubewatch.JobSummarizing:
			payload := map[string]any{"status": "success", "operation": "summarize_video", "video_id": id, "job_state": string(v.Job.State),
				"message": "A summary is already being prepared. Call summarize_video again in a minute or two to read it."}
			if next, ok := tubeWatchNextRunAt(v.Job.NextRunAt); ok {
				payload["next_run_at"] = next
			}
			return tubeWatchResult(payload)
		}
	}
	job, err := svc.RequestSummary(ctx, id)
	if err != nil {
		if errors.Is(err, tubewatch.ErrManualLimit) {
			return tubeWatchFailure("error", "rate_limited", "The daily limit of 50 manual summaries reached, try again tomorrow.")
		}
		if errors.Is(err, tubewatch.ErrRateLimited) {
			return tubeWatchFailure("error", "rate_limited", "A summary run for this video finished less than 10 minutes ago, so it cannot be requested again yet. Try again later.")
		}
		return tubeWatchErrorFor(tubeWatchListedErr(err))
	}
	message := "Summary requested. It appears in TubeWatch and is delivered only to the owner's configured TubeWatch channel; this tool sends nothing. Call summarize_video again in a minute or two to read it."
	if v.Job != nil && v.Job.State == tubewatch.JobQueued {
		if job.Manual && !v.Job.Manual {
			message = "The waiting automatic summary job was pulled forward and starts now. Call summarize_video again in a minute or two to read it."
		} else {
			message = "A summary is already being prepared. Call summarize_video again in a minute or two to read it."
		}
	}
	payload := map[string]any{"status": "success", "operation": "summarize_video", "video_id": id, "job_state": string(job.State), "message": message}
	if next, ok := tubeWatchNextRunAt(job.NextRunAt); ok {
		payload["next_run_at"] = next
	}
	if v.Job != nil && v.Job.Source != "notify" {
		switch v.Job.State {
		case tubewatch.JobNoTranscript, tubewatch.JobFailed, tubewatch.JobSkipped:
			payload["previous_state"] = string(v.Job.State)
			if tubeWatchCodePattern.MatchString(v.Job.Reason) {
				payload["previous_reason"] = v.Job.Reason
			}
		}
	}
	return tubeWatchResult(payload)
}

// tubeWatchNextRunAt formats a job's next run only when the row really has one. The store keeps next_run_at
// as a Unix second with 0 for "not set", so neither the zero time nor 1970 may reach the agent as a date.
func tubeWatchNextRunAt(t time.Time) (string, bool) {
	if t.IsZero() || t.Unix() <= 0 {
		return "", false
	}
	return t.UTC().Format(time.RFC3339), true
}

// tubeWatchListedErr reads an unknown video as "not listed": the tool only
// summarizes videos already in TubeWatch's list.
func tubeWatchListedErr(err error) error {
	if errors.Is(err, tubewatch.ErrNotFound) {
		return tubewatch.ErrNotListed
	}
	return err
}

func tubeWatchVideoID(raw string) (string, bool) {
	raw = strings.TrimSpace(raw)
	if tubeWatchVideoIDPattern.MatchString(raw) {
		return raw, true
	}
	if raw == "" || utf8.RuneCountInString(raw) > tubeWatchInputRunes {
		return "", false
	}
	ref, err := tools.ParseYouTubeVideoURL(raw)
	if err != nil || !tubeWatchVideoIDPattern.MatchString(ref.VideoID) {
		return "", false
	}
	return ref.VideoID, true
}

func tubeWatchSummaryResult(id string, v tubewatch.Video) string {
	var text strings.Builder
	text.WriteString(tubeWatchClip(v.Title, tubeWatchTitleRunes))
	if channel := tubeWatchClip(v.ChannelTitle, tubeWatchChannelRunes); channel != "" {
		text.WriteString(" | " + channel)
	}
	text.WriteString("\nTL;DR: " + tubeWatchClip(v.Summary.TLDR, 600))
	truncated := false
	for _, p := range v.Summary.Points {
		line := "\n- "
		if p.Seconds != nil && *p.Seconds >= 0 {
			line += "[" + tubeWatchTimestamp(*p.Seconds) + "] "
		}
		line += tubeWatchClip(p.Text, 400)
		if utf8.RuneCountInString(text.String())+utf8.RuneCountInString(line) > tubeWatchSummaryRunes {
			truncated = true
			break
		}
		text.WriteString(line)
	}
	payload := map[string]any{"status": "success", "operation": "summarize_video", "video_id": id, "summary_ready": true,
		"summary": security.IsolateExternalData(text.String()),
		"format":  "summary: title | channel, TL;DR, then points with [m:ss] video timestamps"}
	if tubeWatchChannelIDPattern.MatchString(v.ChannelID) {
		payload["channel_id"] = v.ChannelID
	}
	if tubeWatchCodePattern.MatchString(v.Summary.Source) {
		payload["source"] = v.Summary.Source
	}
	if tubeWatchCodePattern.MatchString(v.Summary.Language) {
		payload["language"] = v.Summary.Language
	}
	if v.Job != nil && tubeWatchCodePattern.MatchString(string(v.Job.Delivery)) {
		payload["delivery"] = string(v.Job.Delivery)
	}
	if truncated {
		payload["truncated"] = true
	}
	return tubeWatchResult(payload)
}

// tubeWatchSummaryState names a video's summary status; a delivery-only
// notify job is not a summary.
func tubeWatchSummaryState(v tubewatch.Video) string {
	switch {
	case v.Summary != nil:
		return "ready"
	case v.Job == nil || v.Job.Source == "notify" || !tubeWatchCodePattern.MatchString(string(v.Job.State)):
		return "none"
	default:
		return string(v.Job.State)
	}
}

func tubeWatchChannelFields(c tubewatch.Channel) map[string]any {
	fields := map[string]any{"mode": string(c.Mode), "health": string(c.Status), "unseen": c.Unseen}
	if tubeWatchChannelIDPattern.MatchString(c.ID) {
		fields["id"] = c.ID
	}
	if c.IncludeShorts {
		fields["include_shorts"] = true
	}
	if c.Paused {
		fields["paused"] = true
	}
	if tubeWatchCodePattern.MatchString(c.LastError) {
		fields["last_error"] = c.LastError
	}
	return fields
}

func tubeWatchChannelResult(operation string, c tubewatch.Channel, message string) string {
	payload := map[string]any{"status": "success", "operation": operation, "channel": tubeWatchChannelFields(c), "message": message}
	if title := tubeWatchClip(c.Title, tubeWatchChannelRunes); title != "" {
		payload["title"] = security.IsolateExternalData(title)
	}
	return tubeWatchResult(payload)
}

func tubeWatchMode(raw string, fallback tubewatch.Mode) (tubewatch.Mode, bool) {
	switch tubewatch.Mode(raw) {
	case "":
		return fallback, fallback != ""
	case tubewatch.ModeList, tubewatch.ModeNotify, tubewatch.ModeSummarize:
		return tubewatch.Mode(raw), true
	}
	return "", false
}

// tubeWatchFits charges one list entry against the reply budget. The title line
// counts with its escaped size, which bounds the isolated text even when a
// title is all quotes and ampersands.
func tubeWatchFits(used *int, line string, item map[string]any) bool {
	encoded, err := json.Marshal(item)
	if err != nil {
		return false
	}
	cost := len(html.EscapeString(line)) + 1 + len(encoded) + 1
	if *used+cost > tubeWatchListBytes {
		return false
	}
	*used += cost
	return true
}

func tubeWatchTimestamp(seconds int) string {
	h, m, s := seconds/3600, seconds%3600/60, seconds%60
	if h > 0 {
		return fmt.Sprintf("%d:%02d:%02d", h, m, s)
	}
	return fmt.Sprintf("%d:%02d", m, s)
}

// tubeWatchClip puts s on one line and cuts it to at most maxRunes runes.
func tubeWatchClip(s string, maxRunes int) string {
	s = strings.Join(strings.Fields(strings.ToValidUTF8(s, "")), " ")
	if maxRunes < 4 || utf8.RuneCountInString(s) <= maxRunes {
		return s
	}
	runes := []rune(s)
	return strings.TrimSpace(string(runes[:maxRunes-3])) + "..."
}

func tubeWatchErrorFor(err error) string {
	switch {
	case errors.Is(err, tubewatch.ErrReadOnly):
		return tubeWatchFailure("policy_denied", "read_only", "The virtual desktop is read-only, so TubeWatch cannot be changed. Listing still works.")
	case errors.Is(err, tubewatch.ErrDisabled):
		return tubeWatchFailure("policy_denied", "disabled", "TubeWatch is disabled because the virtual desktop is off.")
	case errors.Is(err, tubewatch.ErrNotListed):
		return tubeWatchFailure("error", "not_listed", "This video is not in TubeWatch's list. Offer add_channel with the video address as input; after TubeWatch's first check of the channel (a few minutes) its recent videos are listed and can be summarized.")
	case errors.Is(err, tubewatch.ErrNotFound):
		return tubeWatchFailure("error", "not_found", "No such channel in TubeWatch. Call list_channels and use an id from it.")
	case errors.Is(err, tubewatch.ErrDuplicate):
		return tubeWatchFailure("error", "duplicate", "This channel is already followed. Use set_mode to change it.")
	case errors.Is(err, tubewatch.ErrInvalidInput):
		return tubeWatchFailure("error", "invalid_input", "The input was not understood. Use an @handle, a youtube.com channel or video address, or a UC... channel ID.")
	case errors.Is(err, tubewatch.ErrConsentRequired):
		return tubeWatchFailure("error", "consent_required", "YouTube answered with its consent page, so the channel could not be resolved. Try the UC... channel ID or a video address.")
	case errors.Is(err, tubewatch.ErrResolveFailed):
		return tubeWatchFailure("error", "resolve_failed", "The channel could not be resolved or its feed could not be read. Check the input or use the UC... channel ID.")
	case errors.Is(err, tubewatch.ErrTooLarge):
		return tubeWatchFailure("error", "too_large", "TubeWatch cannot take more channels (limit 1000) or the YouTube page was too large to read. Remove a channel first.")
	case errors.Is(err, tubewatch.ErrRateLimited):
		return tubeWatchFailure("error", "rate_limited", "YouTube is rate-limiting requests; TubeWatch pauses and retries on its own. Try again later.")
	default:
		// The cause goes to the log only; the agent gets the generic code.
		slog.Default().Warn("[TubeWatch] tool request failed", "error", err)
		return tubeWatchFailure("error", "internal", "TubeWatch could not answer; try again shortly.")
	}
}

func tubeWatchFailure(status, code, message string) string {
	return tubeWatchResult(map[string]any{"status": status, "code": code, "message": message})
}

// tubeWatchResult encodes without HTML escaping so the isolation tags stay
// readable; IsolateExternalData has already escaped the YouTube text.
func tubeWatchResult(payload map[string]any) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(payload); err != nil {
		return `{"status":"error","code":"internal","message":"result could not be encoded"}`
	}
	return strings.TrimRight(buf.String(), "\n")
}
