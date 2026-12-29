package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"net/mail"
	"regexp"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
	"aurago/internal/security"
	"aurago/internal/tools"
	"aurago/internal/tubewatch"

	openai "github.com/sashabaranov/go-openai"
)

// tubeWatchPipeline fills the Plan C callbacks of the TubeWatch options: the transcript chain in its
// fixed order (yt-dlp captions, YepAPI, audio + speech-to-text), the summarizer and the delivery adapter.
func (s *Server) tubeWatchPipeline(opts *tubewatch.Options) {
	opts.Transcripts = []tubewatch.TranscriptSource{twCaptionSource{s}, twYepSource{s}, twSTTSource{s}}
	opts.Summarize = s.twSummarize
	opts.Deliver = twDeliverer(s.twSenders())
}

// yt-dlp seams; tests replace them (yt-dlp is not installed on every development machine).
var (
	twFetchSubtitles = tools.FetchYouTubeSubtitles
	twProbeVideo     = tools.ProbeYouTubeVideo
	twTranscribe     = tools.TranscribeYouTubeAudio
)

const (
	twFreshWindow   = 12 * time.Hour // a video without captions after this is assumed never to get them
	twYepAPICost    = 0.01           // per-call estimate of yepapi_youtube (internal/agent/dispatch_yepapi.go:55)
	twMaxOutput     = 4096
	twTelegramUnits = 4096 // Telegram text limit in UTF-16 units (internal/tools/telegram_document.go:52)
	twDiscordRunes  = 2000
	twNtfyBytes     = 4000 // ntfy turns larger bodies into attachments at 4096 bytes
	twPushoverRunes = 1024
	twPushoverTitle = 250
	twTitleRunes    = 200
)

var twLangRe = regexp.MustCompile(`^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})?$`)

func (s *Server) twLog() *slog.Logger {
	if s.Logger != nil {
		return s.Logger
	}
	return slog.Default()
}

// twSubLangs returns plain fallback language preferences (summary language, then English). They are
// used only when yt-dlp does not report the video's original language.
func twSubLangs(summaryLang string) []string {
	var langs []string
	if l := strings.ToLower(strings.TrimSpace(summaryLang)); l != "" && l != "en" && twLangRe.MatchString(l) {
		langs = append(langs, l)
	}
	return append(langs, "en")
}

func twFresh(v tubewatch.Video, now time.Time) bool {
	ref := v.PublishedAt
	if ref.IsZero() {
		ref = v.DetectedAt
	}
	return now.Sub(ref) < twFreshWindow
}

func twLive(status string) bool {
	return status == "is_upcoming" || status == "is_live" || status == "post_live"
}

func twYtDlpErr(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, tools.ErrYouTubeUpcoming):
		return tubewatch.ErrUpcoming
	case errors.Is(err, tools.ErrYouTubeUnavailable):
		return tubewatch.ErrNoTranscript
	}
	return err
}

type twCaptionSource struct{ s *Server }

func (twCaptionSource) Name() string { return "captions" }

func (c twCaptionSource) Available(ctx context.Context) bool {
	return tools.YtDlpAvailable(ctx, c.s.ConfigSnapshot())
}

func (c twCaptionSource) Fetch(ctx context.Context, v tubewatch.Video, set tubewatch.Settings) (tubewatch.Transcript, error) {
	cfg := c.s.ConfigSnapshot()
	if cfg == nil {
		return tubewatch.Transcript{}, tubewatch.ErrDisabled
	}
	res, err := twFetchSubtitles(ctx, cfg, v.ID, twSubLangs(set.SummaryLanguage), c.s.twLog())
	if err = twYtDlpErr(err); err != nil {
		if !errors.Is(err, tubewatch.ErrUpcoming) && !errors.Is(err, tubewatch.ErrNoTranscript) {
			c.s.twLog().Warn("[TubeWatch] Caption fetch failed; the job will retry", "video", v.ID, "error", security.Scrub(twClip(err.Error(), 300)))
		}
		return tubewatch.Transcript{}, err
	}
	if twLive(res.Meta.LiveStatus) {
		return tubewatch.Transcript{}, tubewatch.ErrUpcoming
	}
	if len(res.VTT) > 0 {
		if t, perr := tubewatch.ParseVTT(res.VTT); perr == nil && strings.TrimSpace(t.Text) != "" {
			t.Language, t.Source, t.Duration = res.Language, "captions", res.Meta.Duration
			return t, nil
		}
	}
	if twFresh(v, c.s.tubeWatchNow()) {
		return tubewatch.Transcript{}, tubewatch.ErrNotYetAvailable
	}
	return tubewatch.Transcript{}, tubewatch.ErrNoTranscript
}

type twYepSource struct{ s *Server }

func (twYepSource) Name() string { return "yepapi" }

func (y twYepSource) Available(context.Context) bool { return y.s.twYepReady(y.s.ConfigSnapshot()) }

// client applies the same gates as the agent's YepAPI dispatch: enable switches, budget, key.
func (y twYepSource) client() (*tools.YepAPIClient, error) {
	return y.s.twYepClient(y.s.ConfigSnapshot())
}

func (s *Server) twYepClient(cfg *config.Config) (*tools.YepAPIClient, error) {
	if cfg == nil || !cfg.YepAPI.Enabled || !cfg.YepAPI.YouTube.Enabled {
		return nil, tubewatch.ErrDisabled
	}
	if bt := s.BudgetTracker; bt != nil && (bt.IsBlocked("yepapi") || bt.IsCategoryQuotaBlocked("yepapi", cfg.YepAPI.BudgetQuotaPercent)) {
		return nil, errors.New("YepAPI budget exhausted")
	}
	var secrets config.SecretReader
	if s.Vault != nil {
		secrets = s.Vault
	}
	key, err := tools.ResolveYepAPIKey(cfg, secrets)
	if err != nil {
		return nil, err
	}
	return tools.GetYepAPIClient(key, cfg.YepAPI.BaseURL), nil
}

// twYepReady is the predicate of the transcript chain itself; the capability list uses it as well, so the
// settings dialog shows what the chain will really do instead of only the two enable switches.
func (s *Server) twYepReady(cfg *config.Config) bool {
	_, err := s.twYepClient(cfg)
	return err == nil
}

func (y twYepSource) Fetch(ctx context.Context, v tubewatch.Video, _ tubewatch.Settings) (tubewatch.Transcript, error) {
	client, err := y.client()
	if err != nil {
		return tubewatch.Transcript{}, err
	}
	out, err := tools.DispatchYepAPIYouTube(tools.WithYepAPILogger(ctx, y.s.twLog()), client, "transcript", map[string]interface{}{"video_id": v.ID})
	if bt := y.s.BudgetTracker; bt != nil && (err == nil || twYepBilled(err)) {
		bt.RecordCostForCategory("yepapi", twYepAPICost)
	}
	if err != nil {
		return tubewatch.Transcript{}, err
	}
	t, err := twParseYepTranscript(out)
	if errors.Is(err, tubewatch.ErrNoTranscript) && twFresh(v, y.s.tubeWatchNow()) {
		return tubewatch.Transcript{}, tubewatch.ErrNotYetAvailable
	}
	return t, err
}

func twYepBilled(err error) bool {
	var callErr *tools.YepAPICallError
	return errors.As(err, &callErr) && callErr.RequestSent && !callErr.RejectedByProvider
}

// twParseYepTranscript reads the YepAPI envelope tolerantly: timed items ({text, start|offset|startMs})
// become ~30 s segments, plain strings become text. The live response shape is confirmed in Plan D.
func twParseYepTranscript(out string) (tubewatch.Transcript, error) {
	var env struct {
		Status  string          `json:"status"`
		Message string          `json:"message"`
		Data    json.RawMessage `json:"data"`
	}
	if json.Unmarshal([]byte(out), &env) != nil {
		return tubewatch.Transcript{}, errors.New("unexpected YepAPI response")
	}
	if env.Status != "success" {
		msg := strings.ToLower(newspaperUnwrap(env.Message))
		for _, p := range []string{"not found", "no transcript", "disabled", "unavailable", "not available"} {
			if strings.Contains(msg, p) {
				return tubewatch.Transcript{}, tubewatch.ErrNoTranscript
			}
		}
		return tubewatch.Transcript{}, fmt.Errorf("YepAPI transcript failed: %s", security.Scrub(twClip(msg, 200)))
	}
	var data any
	if json.Unmarshal(env.Data, &data) != nil {
		return tubewatch.Transcript{}, tubewatch.ErrNoTranscript
	}
	var cues []tubewatch.Cue
	var plain []string
	lang := ""
	twWalkYep(data, &cues, &plain, &lang, 0)
	if !twLangRe.MatchString(lang) {
		lang = ""
	}
	if len(cues) > 0 {
		if t := tubewatch.TranscriptFromCues(cues); t.Text != "" {
			t.Language, t.Source = lang, "yepapi"
			return t, nil
		}
	}
	text := strings.TrimSpace(strings.Join(plain, "\n"))
	if text == "" {
		return tubewatch.Transcript{}, tubewatch.ErrNoTranscript
	}
	return tubewatch.Transcript{Text: text, Language: lang, Source: "yepapi"}, nil
}

func twWalkYep(v any, cues *[]tubewatch.Cue, plain *[]string, lang *string, depth int) {
	if depth > 4 {
		return
	}
	switch x := v.(type) {
	case string:
		if s := strings.TrimSpace(x); s != "" {
			*plain = append(*plain, s)
		}
	case []any:
		for _, item := range x {
			if m, ok := item.(map[string]any); ok {
				if text, ok := m["text"].(string); ok {
					if start, ok := twYepStart(m); ok {
						*cues = append(*cues, tubewatch.Cue{Start: start, Text: text})
					} else {
						*plain = append(*plain, text)
					}
					continue
				}
			}
			twWalkYep(item, cues, plain, lang, depth+1)
		}
	case map[string]any:
		for _, k := range []string{"language", "lang", "languageCode"} {
			if s, ok := x[k].(string); ok && *lang == "" {
				*lang = s
			}
		}
		for _, k := range []string{"segments", "transcript", "captions", "items", "content", "text", "subtitles", "data"} {
			if val, ok := x[k]; ok {
				twWalkYep(val, cues, plain, lang, depth+1)
				if len(*cues) > 0 || len(*plain) > 0 {
					return
				}
			}
		}
	}
}

func twYepStart(m map[string]any) (float64, bool) {
	for _, k := range []string{"start", "offset", "startTime", "start_time"} {
		if n, ok := m[k].(float64); ok {
			return n, true
		}
	}
	for _, k := range []string{"startMs", "start_ms", "offsetMs"} {
		if n, ok := m[k].(float64); ok {
			return n / 1000, true
		}
	}
	return 0, false
}

type twSTTSource struct{ s *Server }

func (twSTTSource) Name() string { return "stt" }

func (t twSTTSource) Available(ctx context.Context) bool {
	cfg := t.s.ConfigSnapshot()
	return twSTTReady(cfg, tools.YtDlpAvailable(ctx, cfg))
}

// Fetch respects Settings.STTFallback, tools.video_download.allow_transcribe and Settings.STTMaxMinutes;
// a longer or unknown-length video is ErrNoTranscript so the chain ends instead of spending STT.
func (t twSTTSource) Fetch(ctx context.Context, v tubewatch.Video, set tubewatch.Settings) (tubewatch.Transcript, error) {
	cfg := t.s.ConfigSnapshot()
	if cfg == nil || !set.STTFallback || !cfg.Tools.VideoDownload.AllowTranscribe || cfg.Tools.VideoDownload.ReadOnly {
		return tubewatch.Transcript{}, tubewatch.ErrNoTranscript
	}
	meta, err := twProbeVideo(ctx, cfg, v.ID, t.s.twLog())
	if err = twYtDlpErr(err); err != nil {
		return tubewatch.Transcript{}, err
	}
	if twLive(meta.LiveStatus) {
		return tubewatch.Transcript{}, tubewatch.ErrUpcoming
	}
	if limit := set.STTMaxMinutes * 60; meta.Duration <= 0 || limit <= 0 || meta.Duration > limit {
		return tubewatch.Transcript{}, tubewatch.ErrNoTranscript
	}
	text, err := twTranscribe(ctx, cfg, v.ID, t.s.twLog())
	if err = twYtDlpErr(err); err != nil {
		return tubewatch.Transcript{}, err
	}
	if text = strings.TrimSpace(newspaperUnwrap(text)); text == "" {
		return tubewatch.Transcript{}, tubewatch.ErrNoTranscript
	}
	return tubewatch.Transcript{Text: text, Language: meta.Language, Source: "stt", Duration: meta.Duration}, nil
}

// twSummarize wraps title, channel, description and transcript with Guardian.ProtectWeb and calls
// the main LLM, or the helper LLM when selected and available.
func (s *Server) twSummarize(ctx context.Context, req tubewatch.SummaryRequest) (tubewatch.Summary, error) {
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return tubewatch.Summary{}, tubewatch.ErrDisabled
	}
	client, route, label := s.twModel(cfg, req.Model)
	if client == nil {
		return tubewatch.Summary{}, tubewatch.ErrDisabled
	}
	limits := llm.ResolveModelLimitsCached(route, cfg.Agent.ContextWindow)
	chunk := min(tubewatch.DefaultChunkTokens, max(1500, (limits.ContextWindow-twMaxOutput-3000)/2))
	guardian := s.Guardian
	req.Model = label
	return tubewatch.SummarizeTranscript(ctx, req,
		func(ctx context.Context, system, user string) (string, error) {
			return s.twCompletion(ctx, cfg, client, route, label == "main", system, user)
		},
		func(ctx context.Context, field, text string) string {
			return guardian.ProtectWeb(ctx, "tubewatch:"+field, text)
		},
		chunk)
}

func (s *Server) twModel(cfg *config.Config, want string) (llm.ChatClient, llm.ModelRoute, string) {
	if want == "helper" && llm.IsHelperLLMAvailable(cfg) {
		h := llm.ResolveHelperLLM(cfg)
		if client, model := llm.ResolveHelperBackedClient(cfg, nil, ""); client != nil && model != "" {
			route := llm.ModelRoute{ProviderID: h.ProviderID, ProviderType: h.ProviderType, BaseURL: h.BaseURL, Model: model}
			if p := cfg.FindProvider(h.ProviderID); p != nil && strings.TrimSpace(p.Model) == model {
				route.ContextWindowOverride, route.MaxOutputTokensOverride = p.ContextWindow, p.MaxOutputTokens
			}
			return client, route, "helper"
		}
	}
	route := llm.ModelRoute{ProviderID: cfg.LLM.Provider, ProviderType: cfg.LLM.ProviderType, BaseURL: cfg.LLM.BaseURL, Model: cfg.LLM.Model, Primary: true}
	if p := cfg.FindProvider(cfg.LLM.Provider); p != nil {
		route.ContextWindowOverride, route.MaxOutputTokensOverride = p.ContextWindow, p.MaxOutputTokens
	}
	return s.LLMClient, route, "main"
}

// twCompletion follows newspaperCompletion (internal/server/newspaper_model.go:80): spending gate,
// JSON mode when supported, output budget, CompleteChat with tracking. The raw answer is returned so
// tubewatch.parseSummary decides validity (an invalid answer counts as an attempt).
func (s *Server) twCompletion(ctx context.Context, cfg *config.Config, client llm.ChatClient, route llm.ModelRoute, main bool, system, user string) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if s.BudgetTracker != nil && s.BudgetTracker.IsBlocked("tubewatch") {
		return "", fmt.Errorf("TubeWatch summary blocked by the spending policy: %w", budget.ErrCompletionBudgetBlocked)
	}
	format := llm.JSONResponseFormatForModel(route.ProviderType, route.Model)
	if main {
		format = llm.JSONResponseFormat(llm.ResolveConfigProviderCapabilities(cfg).StructuredOutputs)
	}
	request := openai.ChatCompletionRequest{Model: route.Model, Temperature: 0.2, ResponseFormat: format, Messages: []openai.ChatCompletionMessage{
		{Role: openai.ChatMessageRoleSystem, Content: system}, {Role: openai.ChatMessageRoleUser, Content: user},
	}}
	limits := llm.ResolveModelLimitsCached(route, cfg.Agent.ContextWindow)
	wanted := twMaxOutput
	if limits.Reasoning {
		wanted = min(llm.ReasoningOutputTokens, 8192)
	}
	inputTokens := prompts.CountTokensForModel(system, route.Model) + prompts.CountTokensForModel(user, route.Model) + 32
	reserve, err := llm.JSONCompletionOutputBudget(limits, min(wanted, limits.ContextWindow-inputTokens-256), inputTokens)
	if err != nil {
		return "", fmt.Errorf("budget TubeWatch output: %w: %w", budget.ErrCompletionBudgetUnavailable, err)
	}
	request.MaxTokens = min(wanted, reserve)
	response, err := budget.CompleteChat(budget.WithTracking(ctx, s.BudgetTracker, "tubewatch"), client, request, route, "tubewatch", request.MaxTokens, prompts.CountTokensForModelContext)
	if err != nil {
		return "", fmt.Errorf("complete TubeWatch summary: %w", err)
	}
	if len(response.Choices) == 0 {
		return "", nil
	}
	return response.Choices[0].Message.Content, nil
}

// twSenders are the channel senders; destinations come only from the configuration (Telegram user,
// WhatsApp owners, Discord default channel, ntfy topic, Pushover user, the TubeWatch email setting).
type twSenders struct {
	notify   func(ctx context.Context, channel, title, body string) error
	telegram func(ctx context.Context, text string) error
	email    func(ctx context.Context, accountID, to, subject, plain, rich string) error
}

func (s *Server) twSenders() twSenders {
	return twSenders{
		notify: func(ctx context.Context, channel, title, body string) error {
			cfg := s.ConfigSnapshot()
			if cfg == nil || !twChannelReady(s, cfg, channel) {
				return fmt.Errorf("%s is not configured, not linked or read-only", channel)
			}
			logger := s.twLog()
			return twSendOutcome(tools.SendNotificationContext(ctx, cfg, logger, channel, title, body, "normal", personAlertDiscordSender(cfg, logger)))
		},
		telegram: func(ctx context.Context, text string) error {
			cfg := s.ConfigSnapshot()
			if cfg == nil || cfg.Telegram.ReadOnly || !personAlertTelegramReady(cfg) {
				return errors.New("Telegram destination unavailable")
			}
			if err := ctx.Err(); err != nil {
				return err
			}
			bot, err := newspaperTelegramBot(cfg.Telegram.BotToken)
			if err != nil {
				return fmt.Errorf("Telegram client failed: %s", security.Scrub(err.Error()))
			}
			// The Telegram client takes no context: a hung request would hold the worker's delivery slot, and with
			// it Service.Close, for the client's whole timeout. The answer is awaited only while the caller's
			// context lives; the send itself may still finish in the background.
			sent := make(chan error, 1)
			go func() {
				_, err := bot.Send(newspaperTelegramText(cfg.Telegram.UserID, text))
				sent <- err
			}()
			select {
			case err := <-sent:
				if err != nil {
					return fmt.Errorf("Telegram send failed: %s", security.Scrub(err.Error()))
				}
				return nil
			case <-ctx.Done():
				return fmt.Errorf("Telegram send cancelled: %w", ctx.Err())
			}
		},
		email: func(ctx context.Context, accountID, to, subject, plain, rich string) error {
			if strings.TrimSpace(accountID) == "" || strings.TrimSpace(to) == "" {
				return errors.New("email delivery needs an account and a recipient in the TubeWatch settings")
			}
			// newspaperSendEmail works with its own two-minute deadline, so a closing service can wait that long
			// for a delivery that is in flight.
			_, err := s.newspaperSendEmail(ctx, accountID, to, subject, plain, rich)
			return err
		},
	}
}

func twChannelReady(s *Server, cfg *config.Config, channel string) bool {
	switch channel {
	case "discord":
		return personAlertDiscordReady(cfg)
	case "whatsapp":
		return s.whatsAppOwnerReady(cfg)
	case "ntfy":
		return twNtfyReady(cfg)
	case "pushover":
		return twPushoverReady(cfg)
	}
	return false
}

// twSendOutcome reads the JSON answer of tools.SendNotificationContext (pattern: personAlertOutcome).
func twSendOutcome(raw string) error {
	var out struct {
		Status  string `json:"status"`
		Message string `json:"message"`
		Results []struct {
			Channel string `json:"channel"`
			Status  string `json:"status"`
			Detail  string `json:"detail"`
		} `json:"results"`
	}
	if json.Unmarshal([]byte(raw), &out) != nil {
		return errors.New("unexpected notification result")
	}
	if out.Status != "success" {
		if out.Message == "" {
			out.Message = "notification failed"
		}
		return errors.New(personAlertDetail(out.Message))
	}
	var failures []string
	for _, r := range out.Results {
		if r.Status == "sent" {
			return nil
		}
		failures = append(failures, r.Channel+": "+personAlertDetail(r.Detail))
	}
	if len(failures) == 0 {
		return errors.New("notification was not sent")
	}
	return errors.New(strings.Join(failures, "; "))
}

// twValidEmailTo accepts exactly one plain address: no list, no display name, no line breaks
// (a header-injection guard that also holds when the setting was written outside the API).
func twValidEmailTo(to string) bool {
	if to == "" || to != strings.TrimSpace(to) || strings.ContainsAny(to, string([]rune{0x0d, 0x0a, ',', ';'})) {
		return false
	}
	a, err := mail.ParseAddress(to)
	return err == nil && a.Address == to
}

func twDeliverer(send twSenders) tubewatch.DeliverFunc {
	return func(ctx context.Context, d tubewatch.Delivery) error { return deliverTW(ctx, d, send) }
}

// deliverTW formats one delivery for its channel and trims it to that channel's limit; the link
// stays near the top so trimming never removes it.
func deliverTW(ctx context.Context, d tubewatch.Delivery, send twSenders) error {
	if !strings.HasPrefix(d.VideoURL, "https://www.youtube.com/watch?v=") {
		return errors.New("invalid video link")
	}
	title := twOneLine(twClip(d.Video.Title, twTitleRunes))
	if title == "" {
		title = "YouTube"
	}
	body := twBody(d)
	runes := utf8.RuneCountInString
	switch d.Channel {
	case "telegram":
		return send.telegram(ctx, twTrim(title+"\n"+body, twTelegramUnits, twUTF16))
	case "discord":
		t, b := twDiscordSafe(title), twDiscordSafe(body)
		return send.notify(ctx, "discord", t, twTrim(b, twDiscordRunes-runes(t)-8, runes))
	case "whatsapp":
		return send.notify(ctx, "whatsapp", title, twTrim(body, tools.WhatsAppMaxMessageRunes-runes(title)-1, runes))
	case "ntfy":
		return send.notify(ctx, "ntfy", title, twTrim(body, twNtfyBytes, func(s string) int { return len(s) }))
	case "pushover":
		return send.notify(ctx, "pushover", twClip(title, twPushoverTitle), twTrim(body, twPushoverRunes, runes))
	case "email":
		if !twValidEmailTo(d.Settings.EmailTo) {
			return errors.New("invalid email destination")
		}
		return send.email(ctx, d.Settings.EmailAccountID, d.Settings.EmailTo, "TubeWatch: "+title, title+"\n"+body, twHTML(d, title))
	}
	return fmt.Errorf("unsupported TubeWatch delivery channel %q", d.Channel)
}

// twBody is the plain text: channel name, link, then for summaries the TL;DR and the points.
func twBody(d tubewatch.Delivery) string {
	var b strings.Builder
	if ch := twOneLine(twClip(d.ChannelTitle, 120)); ch != "" {
		b.WriteString(ch + "\n")
	}
	b.WriteString(d.VideoURL)
	if d.Kind != "summary" || d.Summary == nil {
		return b.String()
	}
	b.WriteString("\n\nTL;DR: " + d.Summary.TLDR + "\n")
	for _, p := range d.Summary.Points {
		b.WriteString("\n- " + p.Text)
		if p.Seconds != nil {
			b.WriteString(" (" + twClock(*p.Seconds) + ")")
		}
	}
	return b.String()
}

func twHTML(d tubewatch.Delivery, title string) string {
	var b strings.Builder
	b.WriteString(`<!doctype html><html><body style="font-family:sans-serif">`)
	fmt.Fprintf(&b, "<h2>%s</h2>", html.EscapeString(title))
	if d.ChannelTitle != "" {
		fmt.Fprintf(&b, "<p>%s</p>", html.EscapeString(d.ChannelTitle))
	}
	link := html.EscapeString(d.VideoURL)
	fmt.Fprintf(&b, `<p><a href="%s">%s</a></p>`, link, link)
	if d.Kind == "summary" && d.Summary != nil {
		fmt.Fprintf(&b, "<p><strong>TL;DR:</strong> %s</p><ul>", html.EscapeString(d.Summary.TLDR))
		for _, p := range d.Summary.Points {
			b.WriteString("<li>" + html.EscapeString(p.Text))
			if p.Seconds != nil {
				at := html.EscapeString(fmt.Sprintf("%s&t=%ds", d.VideoURL, *p.Seconds))
				fmt.Fprintf(&b, ` (<a href="%s">%s</a>)`, at, twClock(*p.Seconds))
			}
			b.WriteString("</li>")
		}
		b.WriteString("</ul>")
	}
	b.WriteString("</body></html>")
	return b.String()
}

// twTrim keeps the longest prefix whose count fits, prefers a line break, and marks the cut.
func twTrim(text string, limit int, count func(string) int) string {
	if count(text) <= limit {
		return text
	}
	const more = "\n..."
	room := limit - count(more)
	if room <= 0 {
		return ""
	}
	r := []rune(text)
	lo, hi := 0, len(r)
	for lo < hi {
		mid := (lo + hi + 1) / 2
		if count(string(r[:mid])) <= room {
			lo = mid
		} else {
			hi = mid - 1
		}
	}
	cut := string(r[:lo])
	if i := strings.LastIndexByte(cut, '\n'); i > len(cut)/2 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, " \n") + more
}

func twUTF16(s string) int { return len(utf16.Encode([]rune(s))) }

func twClip(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) > n {
		r = r[:n]
	}
	return strings.TrimSpace(string(r))
}

func twOneLine(s string) string { return strings.Join(strings.Fields(s), " ") }

// twDiscordSafe stops a video title or summary from pinging (@everyone, @here, user mentions).
func twDiscordSafe(s string) string { return strings.ReplaceAll(s, "@", "@"+string(rune(0x200B))) }

func twClock(sec int) string {
	if sec >= 3600 {
		return fmt.Sprintf("%d:%02d:%02d", sec/3600, sec%3600/60, sec%60)
	}
	return fmt.Sprintf("%d:%02d", sec/60, sec%60)
}
