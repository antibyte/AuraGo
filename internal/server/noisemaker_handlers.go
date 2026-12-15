package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
	"aurago/internal/security"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

// Noisemaker is the virtual desktop music studio ("Suno-style"). These handlers
// expose the existing music/image generation backends plus one-shot LLM helpers
// to the desktop app. All endpoints require desktop scopes.

const (
	noisemakerEnhanceBodyLimit   = int64(64 * 1024)
	noisemakerGenerateBodyLimit  = int64(64 * 1024)
	noisemakerEnhanceTimeout     = 45 * time.Second
	noisemakerMaxIdeaLength      = 2000
	noisemakerMaxStyleLength     = 500
	noisemakerMaxLyricsLength    = 8000
	noisemakerMaxTitleLength     = 200
	noisemakerMaxContextLength   = 4000
	noisemakerTracksDefaultLimit = 60
	noisemakerTracksMaxLimit     = 200
	noisemakerPatchBodyLimit     = int64(4 * 1024)

	noisemakerMaxInstructionLength = 500
)

// noisemakerFavoriteTag marks a song as favorite in the media registry tags.
const noisemakerFavoriteTag = "favorite"

var (
	errNoisemakerNothingToFix = errors.New("no tag problems to fix")
	errNoisemakerUnreadable   = errors.New("unreadable song suggestion")
	errNoisemakerTruncated    = errors.New("llm answer was cut off")
	noisemakerVocalLanguageRe = regexp.MustCompile(`^[a-z]{2,3}(-[A-Za-z]{2,4})?$`)
)

// noisemakerLyricsGuide returns the lyric guide of the active music provider and
// whether managed local ACE-Step is active. Callers hold CfgMu.
func noisemakerLyricsGuide(cfg *config.Config) (tools.LyricsGuide, bool) {
	if cfg == nil {
		return tools.LyricsGuideFor(""), false
	}
	if cfg.UsesLocalMusic() {
		return tools.LyricsGuideFor("acestep"), true
	}
	return tools.LyricsGuideFor(cfg.MusicGeneration.ProviderType), false
}

var noisemakerCoverMonthlyMu sync.Mutex
var noisemakerCoverMonthlyReservationMonth string
var noisemakerCoverMonthlyReservations int

func noisemakerHasTag(item tools.MediaItem, tag string) bool {
	for _, t := range item.Tags {
		if t == tag {
			return true
		}
	}
	return false
}

// noisemakerTrackJSON serializes a registry item for the library list, the
// PATCH response and the generate response so every surface sees the same shape.
func noisemakerTrackJSON(item tools.MediaItem) map[string]interface{} {
	title := strings.TrimSpace(item.Description)
	if title == "" {
		title = limitNoisemakerText(item.Prompt, 100)
	}
	tags := item.Tags
	if tags == nil {
		tags = []string{}
	}
	return map[string]interface{}{
		"id":           item.ID,
		"title":        title,
		"prompt":       item.Prompt,
		"style":        item.Style,
		"lyrics":       item.Lyrics,
		"tags":         tags,
		"favorite":     noisemakerHasTag(item, noisemakerFavoriteTag),
		"instrumental": noisemakerHasTag(item, "instrumental"),
		"duration_ms":  item.DurationMs,
		"file_size":    item.FileSize,
		"format":       item.Format,
		"web_path":     item.WebPath,
		"cover_url":    item.SourceImage,
		"provider":     item.Provider,
		"model":        item.Model,
		"created_at":   item.CreatedAt,
	}
}

// noisemakerPersistTrackText stores the style and lyrics of a freshly generated
// song and returns the serialized registry item, or nil when no registry entry exists.
func noisemakerPersistTrackText(s *Server, mediaID int64, style, lyrics string) map[string]interface{} {
	if s.MediaRegistryDB == nil || mediaID <= 0 {
		return nil
	}
	if err := tools.UpdateMediaText(s.MediaRegistryDB, mediaID, style, lyrics); err != nil && s.Logger != nil {
		s.Logger.Warn("Noisemaker: failed to store track text", "media_id", mediaID, "error", err)
	}
	item, err := tools.GetMedia(s.MediaRegistryDB, mediaID)
	if err != nil {
		return nil
	}
	return noisemakerTrackJSON(*item)
}

type noisemakerEnhanceRequest struct {
	Kind         string                `json:"kind"`         // idea | style | lyrics | title | revise | song | variation
	Text         string                `json:"text"`         // current field content (may be empty for random/from-scratch)
	Context      string                `json:"context"`      // supporting context (idea/style of the other field)
	Lang         string                `json:"lang"`         // UI language hint for from-scratch generation
	Action       string                `json:"action"`       // revise: catchier_chorus | shorten | rhymes | add_bridge | fix_tags | custom
	Instruction  string                `json:"instruction"`  // revise custom: the user's own request
	Instrumental bool                  `json:"instrumental"` // song/variation: no lyrics
	Mode         string                `json:"mode"`         // variation: style | verses | sequel
	Base         *noisemakerSongFields `json:"base"`         // variation: the library song
}

type noisemakerSongFields struct {
	Title  string `json:"title"`
	Idea   string `json:"idea"`
	Style  string `json:"style"`
	Lyrics string `json:"lyrics"`
}

type noisemakerSongSuggestion struct {
	Idea          string `json:"idea"`
	Style         string `json:"style"`
	Title         string `json:"title"`
	Lyrics        string `json:"lyrics"`
	BPM           int    `json:"bpm,omitempty"`
	VocalLanguage string `json:"vocal_language,omitempty"`
}

type noisemakerTrackPatchRequest struct {
	Favorite *bool `json:"favorite"`
}

type noisemakerGenerateRequest struct {
	Prompt          string  `json:"prompt"`
	Style           string  `json:"style"`
	Lyrics          string  `json:"lyrics"`
	Instrumental    bool    `json:"instrumental"`
	Title           string  `json:"title"`
	Cover           bool    `json:"cover"`
	Lang            string  `json:"lang"`
	DurationSeconds float64 `json:"duration_seconds"`
	BPM             int     `json:"bpm"`
	VocalLanguage   string  `json:"vocal_language"`
	Seed            *int64  `json:"seed"`
}

// handleNoisemakerState returns GET /api/desktop/noisemaker/state — capabilities
// and quota so the app can render onboarding, hide AI helpers, or show the cover option.
func handleNoisemakerState(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		s.CfgMu.RLock()
		mg := s.Cfg.MusicGeneration
		ig := s.Cfg.ImageGeneration
		configured := s.Cfg.MusicConfigured()
		local := s.Cfg.UsesLocalMusic()
		guide, _ := noisemakerLyricsGuide(s.Cfg)
		s.CfgMu.RUnlock()
		var localStatus any
		var localTimeout int
		if local {
			localTimeout = mg.Local.Defaults().TimeoutSeconds
		}
		if local && s.LocalMusic != nil {
			localStatus = s.LocalMusic.Status()
		}

		providerType := strings.ToLower(strings.TrimSpace(mg.ProviderType))
		model := mg.ResolvedModel
		if local && mg.Local.Model == config.LocalMusicFlash {
			// Publish constraints before the first on-demand qualification.
			model = config.LocalMusicFlash
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":                "ok",
			"enabled":               configured,
			"local":                 localStatus,
			"local_timeout_seconds": localTimeout,
			"supports_controls":     local,
			"configured":            mg.Enabled,
			"provider_type":         providerType,
			"model":                 model,
			"supports_lyrics":       providerType == "minimax" || local,
			"daily_used":            tools.MusicCounterGet(),
			"daily_max":             mg.MaxDaily,
			"llm_available":         s.LLMClient != nil,
			"lyrics_guide":          guide,
			"covers_enabled":        ig.Enabled && strings.TrimSpace(ig.APIKey) != "",
			"cover_provider":        strings.ToLower(strings.TrimSpace(ig.ProviderType)),
			"registry_enabled":      s.MediaRegistryDB != nil,
		})
	}
}

// handleNoisemakerEnhance returns POST /api/desktop/noisemaker/enhance — one-shot
// LLM helpers: expand an idea, refine a style, write or revise lyrics, suggest a
// title, a whole song or a variation of a library song. They run only on an
// explicit request, also in local ACE-Step mode; generation itself never calls
// the LLM in local mode.
func handleNoisemakerEnhance(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s == nil {
			jsonError(w, "LLM is not available", http.StatusServiceUnavailable)
			return
		}
		s.CfgMu.RLock()
		cfg, client := s.Cfg, s.LLMClient
		guide, local := noisemakerLyricsGuide(cfg)
		s.CfgMu.RUnlock()
		if client == nil || cfg == nil {
			jsonError(w, "LLM is not available", http.StatusServiceUnavailable)
			return
		}
		var body noisemakerEnhanceRequest
		if err := decodeDesktopJSON(w, r, &body, noisemakerEnhanceBodyLimit); err != nil {
			jsonError(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		body.Kind = strings.ToLower(strings.TrimSpace(body.Kind))
		rawText := body.Text
		if body.Kind == "revise" && utf8.RuneCountInString(strings.TrimSpace(rawText)) > noisemakerMaxLyricsLength {
			jsonError(w, "lyrics are too long to revise", http.StatusBadRequest)
			return
		}
		body.Text = limitNoisemakerText(body.Text, noisemakerMaxLyricsLength)
		body.Context = limitNoisemakerText(body.Context, noisemakerMaxContextLength)
		body.Lang = limitNoisemakerText(body.Lang, 16)
		body.Action = strings.ToLower(strings.TrimSpace(body.Action))
		body.Mode = strings.ToLower(strings.TrimSpace(body.Mode))
		body.Instruction = limitNoisemakerText(body.Instruction, noisemakerMaxInstructionLength)
		if body.Base != nil {
			body.Base.Title = limitNoisemakerText(body.Base.Title, noisemakerMaxTitleLength)
			body.Base.Idea = limitNoisemakerText(body.Base.Idea, noisemakerMaxIdeaLength)
			body.Base.Style = limitNoisemakerText(body.Base.Style, noisemakerMaxStyleLength)
			body.Base.Lyrics = limitNoisemakerText(body.Base.Lyrics, noisemakerMaxLyricsLength)
		}

		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		systemPrompt, userPrompt, maxTokens, err := noisemakerEnhancePrompts(body, guide, local)
		if errors.Is(err, errNoisemakerNothingToFix) {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "text": rawText, "unchanged": true})
			return
		}
		if err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), noisemakerEnhanceTimeout)
		defer cancel()
		text, err := noisemakerRunEnhance(budget.WithTracking(ctx, s.budgetTrackerSnapshot(), "music_prompt"), client, cfg, systemPrompt, userPrompt, maxTokens)
		if errors.Is(err, errNoisemakerTruncated) && body.Kind != "revise" && body.Kind != "idea" {
			err = nil
		}
		songRequest := body.Kind == "song" || body.Kind == "variation"
		if err == nil && !songRequest {
			if body.Kind == "idea" {
				text = security.StripThinkingTags(text)
			}
			text = stripNoisemakerFence(text)
			if text == "" || (body.Kind == "idea" && utf8.RuneCountInString(text) > noisemakerMaxIdeaLength) {
				err = errNoisemakerUnreadable
			}
		}
		if err != nil {
			if s.Logger != nil && !llm.IsContextError(err) {
				s.Logger.Warn("Noisemaker enhance failed", "kind", body.Kind, "error", err)
			}
			status, code, message := http.StatusBadGateway, "ai_failed", "The language model could not complete the request."
			switch {
			case errors.Is(err, budget.ErrCompletionBudgetBlocked):
				status, code, message = http.StatusTooManyRequests, "ai_budget", "The AI budget is exhausted."
			case errors.Is(err, context.DeadlineExceeded), errors.Is(ctx.Err(), context.DeadlineExceeded):
				status, code, message = http.StatusGatewayTimeout, "ai_timeout", "The language model timed out."
			case errors.Is(err, errNoisemakerUnreadable), errors.Is(err, errNoisemakerTruncated):
				code, message = "ai_unreadable", "The language model returned no usable text."
			}
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "code": code, "message": message})
			return
		}
		if songRequest {
			song, perr := parseNoisemakerSong(text, guide, body.Instrumental, local)
			if perr != nil {
				w.WriteHeader(http.StatusBadGateway)
				_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "code": "ai_unreadable", "message": "The AI answer could not be read. Try again."})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "song": song})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok", "text": text})
	}
}

// noisemakerRunEnhance executes the one-shot LLM call shared by the enhance
// endpoint and the automatic lyrics writer in the generate flow.
func noisemakerRunEnhance(ctx context.Context, client llm.ChatClient, cfg *config.Config, systemPrompt, userPrompt string, maxTokens int) (string, error) {
	route := llm.ModelRoute{ProviderID: cfg.LLM.Provider, ProviderType: cfg.LLM.ProviderType, BaseURL: cfg.LLM.BaseURL, Model: cfg.LLM.Model, Primary: true}
	for i := range cfg.Providers {
		p := &cfg.Providers[i]
		if p.ID != "" && p.ID == route.ProviderID && p.Model == route.Model && strings.EqualFold(p.Type, route.ProviderType) &&
			strings.TrimRight(p.BaseURL, "/") == strings.TrimRight(route.BaseURL, "/") {
			route.ContextWindowOverride, route.MaxOutputTokensOverride = p.ContextWindow, p.MaxOutputTokens
			break
		}
	}
	request := openai.ChatCompletionRequest{
		Model: route.Model,
		Messages: []openai.ChatCompletionMessage{
			{Role: openai.ChatMessageRoleSystem, Content: systemPrompt},
			{Role: openai.ChatMessageRoleUser, Content: userPrompt},
		},
		Temperature: 0.8,
	}
	// CompleteChat treats the requested output as inclusive of reasoning.
	// Fit the full prompt on every eligible route, including failover.
	routes := []llm.ModelRoute{route}
	if routed, ok := client.(llm.RequestRouteProvider); ok {
		if candidates := routed.CandidateRoutes(request); len(candidates) > 0 {
			routes = candidates
		}
	}
	room := llm.ReasoningOutputTokens
	for _, candidate := range routes {
		limits := llm.ResolveModelLimitsCached(candidate, cfg.Agent.ContextWindow)
		physical := request
		physical.Model = candidate.Model
		room = min(room, budget.CompletionOutputRoom(ctx, physical, limits, prompts.CountTokensForModelContext))
		if limits.Reasoning {
			maxTokens = max(maxTokens, llm.ReasoningOutputTokens)
		}
	}
	if room <= 0 {
		return "", budget.ErrCompletionBudgetUnavailable
	}
	request.MaxTokens = min(maxTokens, room)
	resp, err := budget.CompleteChat(ctx, client, request, route, "music_prompt", request.MaxTokens, prompts.CountTokensForModelContext)
	if err != nil {
		return "", err
	}
	text := ""
	if len(resp.Choices) > 0 {
		text = strings.TrimSpace(resp.Choices[0].Message.Content)
	}
	if text == "" {
		return "", errNoisemakerUnreadable
	}
	if len(resp.Choices) > 0 && resp.Choices[0].FinishReason == openai.FinishReasonLength {
		return text, errNoisemakerTruncated
	}
	return text, nil
}

// noisemakerEnhancePrompts builds system/user prompts per enhancement kind. Every prompt that writes lyrics or a style carries the active provider's rules.
func noisemakerEnhancePrompts(body noisemakerEnhanceRequest, guide tools.LyricsGuide, local bool) (string, string, int, error) {
	langRule := ""
	if strings.TrimSpace(body.Lang) != "" {
		langRule = fmt.Sprintf(" Write in the language with ISO code %q.", strings.TrimSpace(body.Lang))
	}
	switch body.Kind {
	case "idea":
		sys := "You are a creative music producer helping a user describe a song for an AI music generator. " +
			"Expand the user's rough idea into a vivid, concrete song description of 2-4 sentences: subject, mood, " +
			"story, tempo and instrumentation hints. Return ONLY the description, no explanations, no quotes, no markdown. " +
			"Keep the user's original language." + langRule
		usr := strings.TrimSpace(body.Text)
		if usr == "" {
			usr = "Invent one surprising, specific song idea on your own (pick an unusual theme or genre combination)."
			if body.Context != "" {
				usr += " It must fit this style: " + body.Context
			}
		} else if body.Context != "" {
			usr += "\n\nStyle direction: " + body.Context
		}
		return sys, usr, 320, nil
	case "style":
		sys := "You are a music expert. Turn the user's input into a concise, comma-separated list of music style tags " +
			"for an AI music generator (genre, subgenre, mood, era, instrumentation, vocals, tempo, production style). " +
			"Return ONLY the tag list, at most 12 tags, no explanations, no markdown. Answer in English unless the user input is clearly not English." +
			guide.StyleRules() + langRule
		usr := strings.TrimSpace(body.Text)
		if usr == "" {
			return "", "", 0, fmt.Errorf("text is required for style enhancement")
		}
		if body.Context != "" {
			usr += "\n\nSong idea for context: " + body.Context
		}
		return sys, usr, 200, nil
	case "lyrics":
		sys := "You are a professional songwriter. Write complete song lyrics with a clear structure that match the mood and story " +
			"of the given idea and style. Return ONLY the lyrics, no explanations, no markdown. Keep the language of the user's input." +
			langRule + "\n\n" + guide.PromptRules()
		usr := ""
		if strings.TrimSpace(body.Text) != "" {
			usr = "Continue, improve and complete these lyrics:\n" + strings.TrimSpace(body.Text)
		} else {
			usr = "Write full lyrics from scratch."
		}
		if body.Context != "" {
			usr += "\n\nSong idea / style:\n" + body.Context
		}
		return sys, usr, 1400, nil
	case "revise":
		return noisemakerRevisePrompts(body, guide)
	case "song":
		return noisemakerSongPrompts(body, guide, local, noisemakerSongSeed(body))
	case "variation":
		task, err := noisemakerVariationTask(body)
		if err != nil {
			return "", "", 0, err
		}
		return noisemakerSongPrompts(body, guide, local, task)
	case "title":
		sys := "You are a music branding expert. Suggest a single short, memorable song title (1-5 words) fitting the " +
			"given song idea and style. Return ONLY the title, no quotes, no explanations. Keep the language of the user's input." + langRule
		usr := strings.TrimSpace(body.Context)
		if strings.TrimSpace(body.Text) != "" {
			usr = "Current title draft: " + strings.TrimSpace(body.Text) + "\n\n" + usr
		}
		if usr == "" {
			return "", "", 0, fmt.Errorf("context is required for title suggestions")
		}
		return sys, usr, 60, nil
	default:
		return "", "", 0, fmt.Errorf("unknown kind %q (expected idea, style, lyrics, title, revise, song or variation)", body.Kind)
	}
}

var noisemakerReviseActions = map[string]string{
	"catchier_chorus": "Make the chorus catchier: a short, memorable hook line, simple repeated words and a strong rhythm. Change the verses only where needed to lead into it.",
	"shorten":         "Shorten the lyrics by about a third: drop weaker lines and repeated sections, keep the story, the chorus and the structure.",
	"rhymes":          "Improve the rhymes and the flow: natural end rhymes or near rhymes, even syllable counts within each section, no forced words.",
	"add_bridge":      "Add a bridge before the last chorus that brings a new perspective or an emotional turn. Keep the rest unchanged.",
}

func noisemakerRevisePrompts(body noisemakerEnhanceRequest, guide tools.LyricsGuide) (string, string, int, error) {
	text := strings.TrimSpace(body.Text)
	if text == "" {
		return "", "", 0, fmt.Errorf("text is required for lyric revision")
	}
	instruction := ""
	switch body.Action {
	case "custom":
		if body.Instruction == "" {
			return "", "", 0, fmt.Errorf("instruction is required for a custom revision")
		}
		instruction = "Apply this request from the user: " + body.Instruction
	case "fix_tags":
		fixes := noisemakerTagFixes(tools.LintSong(guide, "", text))
		if len(fixes) == 0 {
			return "", "", 0, errNoisemakerNothingToFix
		}
		instruction = "Fix only these problems and change nothing else:\n- " + strings.Join(fixes, "\n- ")
	default:
		preset, ok := noisemakerReviseActions[body.Action]
		if !ok {
			return "", "", 0, fmt.Errorf("unknown action %q (expected catchier_chorus, shorten, rhymes, add_bridge, fix_tags or custom)", body.Action)
		}
		instruction = preset
	}
	sys := "You are a professional songwriter and lyric editor. Revise the user's song lyrics as instructed. Keep everything the " +
		"instruction does not ask to change, keep valid section tags, and keep the language of the lyrics unless the instruction asks " +
		"for another language. Return ONLY the complete revised lyrics, no explanations, no markdown.\n\n" + guide.PromptRules()
	usr := "Instruction: " + instruction + "\n\nLyrics:\n" + text
	if body.Context != "" {
		usr += "\n\nSong idea / style for context:\n" + body.Context
	}
	maxTokens := utf8.RuneCountInString(text) + 400
	if maxTokens < 1600 {
		maxTokens = 1600
	}
	if maxTokens > 4096 {
		maxTokens = 4096
	}
	return sys, usr, maxTokens, nil
}

// noisemakerTagFixes turns lint findings into instructions for the LLM.
func noisemakerTagFixes(issues []tools.LyricsIssue) []string {
	fixes := []string{}
	for _, issue := range issues {
		if issue.Severity == "info" && issue.Code != "no_section_tags" {
			continue
		}
		p := issue.Params
		line := ""
		if issue.Line > 0 {
			line = fmt.Sprintf("Line %d: ", issue.Line)
		}
		switch issue.Code {
		case "lyrics_too_long":
			fixes = append(fixes, fmt.Sprintf("The lyrics have %s characters; shorten them to under %s characters.", p["length"], p["max"]))
		case "unknown_tag":
			if p["suggestion"] != "" {
				fixes = append(fixes, fmt.Sprintf("%sreplace the tag %s with %s.", line, p["tag"], p["suggestion"]))
			} else {
				fixes = append(fixes, fmt.Sprintf("%sreplace the unsupported tag %s with one of the allowed tags or remove it.", line, p["tag"]))
			}
		case "tag_numbered", "tag_modifier_unsupported":
			fixes = append(fixes, fmt.Sprintf("%swrite %s instead of %s.", line, p["suggestion"], p["tag"]))
		case "tag_too_many_modifiers":
			fixes = append(fixes, fmt.Sprintf("%sshorten %s to at most two modifiers.", line, p["tag"]))
		case "heading_not_tag":
			fixes = append(fixes, fmt.Sprintf("%sturn the heading %q into the tag %s.", line, p["text"], p["suggestion"]))
		case "repeat_marker":
			fixes = append(fixes, line+"remove the repeat note and write the repeated lines out.")
		case "no_section_tags":
			fixes = append(fixes, "Add section tags on their own lines.")
		}
	}
	return fixes
}

func noisemakerSongSeed(body noisemakerEnhanceRequest) string {
	parts := []string{}
	if idea := strings.TrimSpace(body.Text); idea != "" {
		parts = append(parts, "Build the song around this idea: "+idea)
	}
	if body.Context != "" {
		parts = append(parts, "Style direction: "+body.Context)
	}
	if len(parts) == 0 {
		return "Invent one surprising, specific song (an unusual theme or genre blend)."
	}
	return strings.Join(parts, "\n")
}

var noisemakerVariationModes = map[string]string{
	"style":  "Keep the theme and the story but move the song into a clearly different genre and mood. Adapt the lyrics only where the new genre needs it. Write a new style and a new title.",
	"verses": "Keep the style, the theme and the chorus. Write new verses and a new bridge that tell the story differently. Keep the title or vary it slightly.",
	"sequel": "Write a sequel: same style and characters, the story continues after the original ends. New title, new lyrics and a new chorus that echoes the original.",
}

func noisemakerVariationTask(body noisemakerEnhanceRequest) (string, error) {
	base := body.Base
	if base == nil || (base.Idea == "" && base.Style == "" && base.Lyrics == "") {
		return "", fmt.Errorf("base song is required for a variation")
	}
	task, ok := noisemakerVariationModes[body.Mode]
	if !ok {
		return "", fmt.Errorf("unknown mode %q (expected style, verses or sequel)", body.Mode)
	}
	var b strings.Builder
	b.WriteString("Original song:\n")
	fmt.Fprintf(&b, "Title: %s\nIdea: %s\nStyle: %s\n", base.Title, base.Idea, base.Style)
	if base.Lyrics != "" {
		b.WriteString("Lyrics:\n" + base.Lyrics + "\n")
	}
	b.WriteString("\nTask: " + task)
	return b.String(), nil
}

func noisemakerSongPrompts(body noisemakerEnhanceRequest, guide tools.LyricsGuide, local bool, userPrompt string) (string, string, int, error) {
	withLyrics := !body.Instrumental && guide.SupportsLyrics
	keys := `{"idea": "...", "style": "...", "title": "...", "lyrics": "..."`
	if local {
		keys += `, "bpm": 100, "vocal_language": "en"`
	}
	keys += "}"
	var b strings.Builder
	b.WriteString("You are a creative songwriter and music producer. Create one complete song for an AI music generator. " +
		"Answer with ONE JSON object only, no markdown, no code fences, with exactly these keys:\n" + keys + "\n")
	b.WriteString("- idea: 2-3 vivid sentences about subject, mood and story.\n")
	b.WriteString("- style: comma-separated style tags (genre, subgenre, mood, era, instruments, vocals, production), at most 12, in English." + guide.StyleRules() + "\n")
	b.WriteString("- title: 1-5 words.\n")
	if withLyrics {
		b.WriteString("- lyrics: complete lyrics with section tags: two verses, a memorable chorus and a bridge. Encode line breaks as JSON newlines.\n")
	} else {
		b.WriteString("- lyrics: always an empty string (instrumental).\n")
	}
	if local {
		b.WriteString("- bpm: a fitting tempo as a number from 60 to 180.\n- vocal_language: ISO code of the lyrics language, e.g. en or de.\n")
	}
	if lang := strings.TrimSpace(body.Lang); lang != "" {
		fmt.Fprintf(&b, "Write idea, title and lyrics in the language with ISO code %q unless the user's input is clearly in another language.\n", lang)
	}
	if withLyrics {
		b.WriteString("\n" + guide.PromptRules())
	}
	return b.String(), userPrompt, 2000, nil
}

// parseNoisemakerSong reads the JSON object of a song/variation answer. It
// tolerates code fences and prose around the object and caps every field.
func parseNoisemakerSong(raw string, guide tools.LyricsGuide, instrumental, local bool) (noisemakerSongSuggestion, error) {
	text := strings.TrimSpace(raw)
	start, end := strings.Index(text, "{"), strings.LastIndex(text, "}")
	if start < 0 || end <= start {
		return noisemakerSongSuggestion{}, errNoisemakerUnreadable
	}
	var payload struct {
		Idea          string      `json:"idea"`
		Style         string      `json:"style"`
		Title         string      `json:"title"`
		Lyrics        string      `json:"lyrics"`
		BPM           interface{} `json:"bpm"`
		VocalLanguage string      `json:"vocal_language"`
	}
	if err := json.Unmarshal([]byte(text[start:end+1]), &payload); err != nil {
		return noisemakerSongSuggestion{}, errNoisemakerUnreadable
	}
	song := noisemakerSongSuggestion{
		Idea:   limitNoisemakerText(payload.Idea, noisemakerMaxIdeaLength),
		Style:  limitNoisemakerText(payload.Style, noisemakerMaxStyleLength),
		Title:  limitNoisemakerText(payload.Title, noisemakerMaxTitleLength),
		Lyrics: limitNoisemakerText(payload.Lyrics, noisemakerMaxLyricsLength),
	}
	if song.Idea == "" && song.Style == "" {
		return noisemakerSongSuggestion{}, errNoisemakerUnreadable
	}
	if instrumental || !guide.SupportsLyrics {
		song.Lyrics = ""
	}
	if local {
		if bpm := noisemakerBPMValue(payload.BPM); bpm >= 30 && bpm <= 300 {
			song.BPM = bpm
		}
		if lang := strings.TrimSpace(payload.VocalLanguage); noisemakerVocalLanguageRe.MatchString(lang) {
			song.VocalLanguage = lang
		}
	}
	return song, nil
}

func noisemakerBPMValue(v interface{}) int {
	switch value := v.(type) {
	case float64:
		return int(value)
	case string:
		if n, err := strconv.Atoi(strings.TrimSpace(value)); err == nil {
			return n
		}
	}
	return 0
}

// stripNoisemakerFence returns the inner content of the first fenced block of
// an answer, or the trimmed answer when it has no fence.
func stripNoisemakerFence(text string) string {
	t := strings.TrimSpace(text)
	start := strings.Index(t, "```")
	if start < 0 {
		return t
	}
	rest := t[start+3:]
	if nl := strings.IndexByte(rest, '\n'); nl >= 0 {
		rest = rest[nl+1:]
	} else {
		rest = ""
	}
	if end := strings.Index(rest, "```"); end >= 0 {
		rest = rest[:end]
	}
	return strings.TrimSpace(rest)
}

// handleNoisemakerLyricsCheck returns POST /api/desktop/noisemaker/lyrics/check —
// a deterministic check of lyrics (and style) against the active provider's tags.
func handleNoisemakerLyricsCheck(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var body struct {
			Lyrics string `json:"lyrics"`
			Style  string `json:"style"`
		}
		if err := decodeDesktopJSON(w, r, &body, noisemakerEnhanceBodyLimit); err != nil {
			jsonError(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		s.CfgMu.RLock()
		guide, _ := noisemakerLyricsGuide(s.Cfg)
		s.CfgMu.RUnlock()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":    "ok",
			"issues":    tools.LintSong(guide, body.Style, body.Lyrics),
			"length":    utf8.RuneCountInString(strings.TrimSpace(body.Lyrics)),
			"max_chars": guide.MaxLyricsChars,
			"provider":  guide.Provider,
		})
	}
}

// handleNoisemakerGenerate returns POST /api/desktop/noisemaker/generate — runs
// music generation synchronously and optionally renders an AI cover afterwards.
func handleNoisemakerGenerate(s *Server) http.HandlerFunc {
	return noisemakerGenerateHandler(s, func(ctx context.Context, cfg *config.Config, params tools.MusicGenParams) tools.MusicGenResult {
		return tools.GenerateMusicResult(ctx, cfg, s.MediaRegistryDB, s.Logger, params)
	})
}

func noisemakerGenerateHandler(s *Server, generate func(context.Context, *config.Config, tools.MusicGenParams) tools.MusicGenResult) http.HandlerFunc {
	var attempts noisemakerAttempts
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		var body noisemakerGenerateRequest
		if err := decodeDesktopJSON(w, r, &body, noisemakerGenerateBodyLimit); err != nil {
			jsonError(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		body.Prompt = limitNoisemakerText(body.Prompt, noisemakerMaxIdeaLength)
		body.Style = limitNoisemakerText(body.Style, noisemakerMaxStyleLength)
		body.Lyrics = limitNoisemakerText(body.Lyrics, noisemakerMaxLyricsLength)
		body.Title = limitNoisemakerText(body.Title, noisemakerMaxTitleLength)
		if body.Prompt == "" && body.Style == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "prompt or style is required"})
			return
		}

		s.CfgMu.RLock()
		cfg, client := s.Cfg, s.LLMClient
		s.CfgMu.RUnlock()

		if !cfg.MusicConfigured() {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "Music generation is not enabled. Enable it in Settings > Music Generation."})
			return
		}
		if !cfg.UsesLocalMusic() && s.BudgetTracker != nil && s.BudgetTracker.IsBlocked("music_generation") {
			w.WriteHeader(http.StatusTooManyRequests)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "Music generation blocked: daily budget exceeded."})
			return
		}

		finish, previous, code := attempts.begin(r.Header.Get("X-AuraGo-Generation-ID"))
		if previous != nil {
			if response := previous.response(s, cfg.Directories.DataDir, r, body); response != nil {
				_ = json.NewEncoder(w).Encode(response)
				return
			}
			code = "noisemaker_duplicate"
		}
		if code != "" {
			if s.Logger != nil {
				s.Logger.Warn("Noisemaker generation rejected", "code", code)
			}
			writeNoisemakerAttemptError(w, code)
			return
		}
		// Record a terminal outcome before writing it to a transport that can
		// immediately replay the POST. Other early exits remain non-retryable.
		complete := func(outcome noisemakerAttempt) {
			if finish != nil {
				finish(outcome)
				finish = nil
			}
		}
		defer complete(noisemakerAttempt{})

		composed := body.Prompt
		if body.Style != "" {
			if composed != "" {
				composed = body.Style + " — " + composed
			} else {
				composed = body.Style
			}
		}

		// MiniMax requires lyrics for non-instrumental songs (API error 2013).
		// Suno-style: write them automatically with the main LLM when missing.
		lyrics := body.Lyrics
		autoLyrics := false
		providerType := strings.ToLower(strings.TrimSpace(cfg.MusicGeneration.ProviderType))
		if !body.Instrumental && lyrics == "" && providerType == "minimax" {
			if client == nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "code": "lyrics_required", "message": "The music provider requires lyrics for songs with vocals. Add lyrics or enable instrumental."})
				return
			}
			sys, usr, maxTokens, perr := noisemakerEnhancePrompts(noisemakerEnhanceRequest{
				Kind:    "lyrics",
				Context: strings.TrimSpace(body.Prompt + "\n" + body.Style),
				Lang:    body.Lang,
			}, tools.LyricsGuideFor(providerType), false)
			if perr == nil {
				llmCtx, cancel := context.WithTimeout(r.Context(), noisemakerEnhanceTimeout)
				generated, lerr := noisemakerRunEnhance(budget.WithTracking(llmCtx, s.budgetTrackerSnapshot(), "music_prompt"), client, cfg, sys, usr, maxTokens)
				cancel()
				if lerr != nil && !errors.Is(lerr, errNoisemakerTruncated) {
					if s.Logger != nil && !llm.IsContextError(lerr) {
						s.Logger.Warn("Noisemaker auto-lyrics failed", "error", lerr)
					}
					w.WriteHeader(http.StatusBadGateway)
					_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "code": "lyrics_required", "message": "Could not write lyrics automatically. Add lyrics yourself or enable instrumental."})
					return
				}
				lyrics = limitNoisemakerText(stripNoisemakerFence(generated), noisemakerMaxLyricsLength)
				autoLyrics = true
			}
		}

		if s.Logger != nil {
			s.Logger.Info("Noisemaker generation requested", "prompt_len", len(composed), "instrumental", body.Instrumental, "cover", body.Cover, "auto_lyrics", autoLyrics, "duration_seconds", body.DurationSeconds)
		}
		result := generate(r.Context(), cfg, tools.MusicGenParams{
			Prompt:          composed,
			Lyrics:          lyrics,
			Instrumental:    body.Instrumental,
			Title:           body.Title,
			DurationSeconds: body.DurationSeconds,
			BPM:             body.BPM,
			VocalLanguage:   body.VocalLanguage,
			Seed:            body.Seed,
		})
		if result.Status != "ok" {
			if cfg.UsesLocalMusic() && (result.Error == "acestep_timeout" || strings.HasSuffix(result.Error, context.DeadlineExceeded.Error())) {
				complete(noisemakerAttempt{timedOut: true})
				if s.Logger != nil {
					s.Logger.Warn("Noisemaker local generation timed out", "duration_seconds", body.DurationSeconds, "limit_seconds", cfg.MusicGeneration.Local.Defaults().TimeoutSeconds)
				}
				writeNoisemakerAttemptError(w, "acestep_timeout")
				return
			}
			status := http.StatusBadGateway
			if result.Error == "acestep_busy" || result.Error == "acestep_vram_busy" {
				status = http.StatusConflict
			}
			if result.Error == "lyrics_required" || strings.HasPrefix(result.Error, "invalid_") {
				status = http.StatusBadRequest
			}
			message := result.Error
			if result.Message != "" {
				message = result.Message
			}
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "code": result.Error, "message": message})
			return
		}
		if s.BudgetTracker != nil && result.CostEstimate > 0 {
			s.BudgetTracker.RecordCostForCategory("music_generation", result.CostEstimate)
		}

		coverURL := ""
		coverError := ""
		if body.Cover && cfg.ImageGeneration.Enabled && strings.TrimSpace(cfg.ImageGeneration.APIKey) != "" {
			title := result.Title
			if title == "" {
				title = body.Title
			}
			coverURL, coverError = s.noisemakerGenerateCover(r.Context(), cfg, title, body.Style, body.Prompt, result.MediaID)
			if coverError != "" && s.Logger != nil {
				s.Logger.Warn("Noisemaker cover generation failed", "error", coverError)
			}
		}

		response := map[string]interface{}{
			"status":        "ok",
			"title":         result.Title,
			"filename":      result.Filename,
			"web_path":      result.WebPath,
			"duration_ms":   result.DurationMs,
			"provider":      result.Provider,
			"model":         result.Model,
			"format":        result.Format,
			"file_size":     result.FileSize,
			"media_id":      result.MediaID,
			"cost_estimate": result.CostEstimate,
			"daily_used":    tools.MusicCounterGet(),
			"lyrics":        lyrics,
			"auto_lyrics":   autoLyrics,
			"cover_url":     coverURL,
			"cover_error":   coverError,
		}
		if err := publishDesktopResult(r.Context(), func() error {
			if track := noisemakerPersistTrackText(s, result.MediaID, body.Style, lyrics); track != nil {
				response["track"] = track
			}
			if finish != nil {
				complete(noisemakerAttempt{song: &noisemakerReceipt{
					request: noisemakerRequestHash(r, body), mediaID: result.MediaID, filename: result.Filename,
					autoLyrics: autoLyrics, coverFailed: coverError != "", cost: result.CostEstimate,
				}})
			}
			return nil
		}); err != nil {
			writeDesktopPolicyError(w, "desktop_readonly", "The desktop action was revoked.")
			return
		}
		_ = json.NewEncoder(w).Encode(response)
	}
}

// noisemakerGenerateCover renders a square album cover and links it to the track's
// media registry entry (source_image). Failures are non-fatal for the generation.
func (s *Server) noisemakerGenerateCover(ctx context.Context, cfg *config.Config, title, style, idea string, mediaID int64) (string, string) {
	ig := cfg.ImageGeneration
	if ig.MaxMonthly > 0 {
		// ponytail: this lock/reservation covers Noisemaker only; shared image admission is the upgrade path for cross-entry-point races.
		noisemakerCoverMonthlyMu.Lock()
		defer noisemakerCoverMonthlyMu.Unlock()
		month := time.Now().Format("2006-01")
		if noisemakerCoverMonthlyReservationMonth != month {
			noisemakerCoverMonthlyReservationMonth = month
			noisemakerCoverMonthlyReservations = 0
		}
		if s.ImageGalleryDB == nil {
			return "", "Monthly image generation limit cannot be verified."
		}
		count, err := tools.ImageGalleryMonthlyCount(s.ImageGalleryDB)
		if err != nil {
			return "", fmt.Sprintf("Monthly image generation limit cannot be verified: %v", err)
		}
		count += noisemakerCoverMonthlyReservations
		if count >= ig.MaxMonthly {
			return "", fmt.Sprintf("Monthly image generation limit reached (%d/%d).", count, ig.MaxMonthly)
		}
	}
	if s.BudgetTracker != nil && s.BudgetTracker.IsBlocked("image_generation") {
		return "", "Image generation blocked: daily budget exceeded."
	}
	if err := ctx.Err(); err != nil {
		return "", err.Error()
	}
	if ig.MaxDaily > 0 {
		count, allowed := tools.ImageGenCounterIncrement(ig.MaxDaily)
		if !allowed {
			return "", fmt.Sprintf("Daily image generation limit reached (%d/%d).", count, ig.MaxDaily)
		}
	}
	coverTitle := strings.TrimSpace(title)
	if coverTitle == "" {
		coverTitle = "Untitled"
	}
	coverStyle := strings.TrimSpace(style)
	if coverStyle == "" {
		coverStyle = "music"
	}
	prompt := fmt.Sprintf("Square album cover art for a %s song titled %q. Bold, high-quality digital artwork, atmospheric, no text, no letters, no words, no typography.", coverStyle, coverTitle)
	if mood := limitNoisemakerText(idea, 200); mood != "" {
		prompt += " Mood: " + mood
	}

	genCfg := tools.ImageGenConfig{
		ProviderType: ig.ProviderType,
		BaseURL:      ig.BaseURL,
		APIKey:       ig.APIKey,
		Model:        ig.ResolvedModel,
		DataDir:      cfg.Directories.DataDir,
	}
	opts := tools.ImageGenOptions{
		Size:    ig.DefaultSize,
		Quality: ig.DefaultQuality,
		Style:   ig.DefaultStyle,
	}
	img, err := tools.GenerateImageContext(ctx, genCfg, prompt, opts)
	if err != nil {
		return "", err.Error()
	}
	if s.BudgetTracker != nil && img.CostEstimate > 0 {
		s.BudgetTracker.RecordCostForCategory("image_generation", img.CostEstimate)
	}
	err = publishDesktopResult(ctx, func() error {
		if _, err := tools.SaveGeneratedImage(s.ImageGalleryDB, img); err != nil {
			if ig.MaxMonthly > 0 {
				return fmt.Errorf("failed to save cover to image gallery: %w", err)
			}
			if s.Logger != nil {
				s.Logger.Warn("Noisemaker: failed to save cover to gallery", "error", err)
			}
		}

		// Register the cover in the media registry (visible in the media browser)
		// and link it to the track via source_image.
		if s.MediaRegistryDB != nil {
			coverPath := filepath.Join(cfg.Directories.DataDir, "generated_images", img.Filename)
			fileSize := int64(0)
			if info, statErr := os.Stat(coverPath); statErr == nil {
				fileSize = info.Size()
			}
			fileHash, _ := tools.ComputeMediaFileHash(coverPath)
			if _, _, regErr := tools.RegisterMedia(s.MediaRegistryDB, tools.MediaItem{
				MediaType:  "image",
				SourceTool: "generate_image",
				Filename:   img.Filename,
				FilePath:   coverPath,
				WebPath:    img.WebPath,
				FileSize:   fileSize,
				Format:     strings.TrimPrefix(filepath.Ext(img.Filename), "."),
				Provider:   img.Provider,
				Model:      img.Model,
				Prompt:     prompt,
				Tags:       []string{"auto-generated", "cover", "noisemaker"},
				Hash:       fileHash,
			}); regErr != nil && s.Logger != nil {
				s.Logger.Warn("Noisemaker: failed to register cover in media registry", "error", regErr)
			}
			if mediaID > 0 {
				if _, err := s.MediaRegistryDB.Exec("UPDATE media_items SET source_image = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", img.WebPath, mediaID); err != nil && s.Logger != nil {
					s.Logger.Warn("Noisemaker: failed to link cover to track", "media_id", mediaID, "error", err)
				}
			}
		}
		return nil
	})
	if err != nil {
		if ig.MaxMonthly > 0 {
			month := time.Now().Format("2006-01")
			if noisemakerCoverMonthlyReservationMonth != month {
				noisemakerCoverMonthlyReservationMonth = month
				noisemakerCoverMonthlyReservations = 0
			}
			noisemakerCoverMonthlyReservations++
		}
		return "", err.Error()
	}
	return img.WebPath, ""
}

// handleNoisemakerTracks returns GET /api/desktop/noisemaker/tracks — the generated
// song library from the media registry, newest first (created_at DESC), paginated
// via ?limit=&offset= and searchable via ?q=.
func handleNoisemakerTracks(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		if s.MediaRegistryDB == nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "items": []interface{}{}, "total": 0, "registry_enabled": false})
			return
		}

		limit := noisemakerTracksDefaultLimit
		if v, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && v > 0 && v <= noisemakerTracksMaxLimit {
			limit = v
		}
		offset := 0
		if v, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil && v >= 0 {
			offset = v
		}

		query := strings.TrimSpace(r.URL.Query().Get("q"))
		var tags []string
		if fav := r.URL.Query().Get("favorites"); fav == "1" || fav == "true" {
			tags = []string{noisemakerFavoriteTag}
		}
		items, err := searchAllMediaForServerWithTags(s.MediaRegistryDB, query, "music", tags)
		if err != nil {
			s.Logger.Error("Noisemaker: failed to list tracks", "error", err)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "Failed to load tracks"})
			return
		}

		s.CfgMu.RLock()
		dataDir := s.Cfg.Directories.DataDir
		s.CfgMu.RUnlock()

		items, total := filterDisplayableMediaItems(dataDir, items, limit, offset)

		tracks := make([]map[string]interface{}, 0, len(items))
		for _, item := range items {
			tracks = append(tracks, noisemakerTrackJSON(item))
		}

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":           "ok",
			"items":            tracks,
			"total":            total,
			"limit":            limit,
			"offset":           offset,
			"registry_enabled": true,
			"daily_used":       tools.MusicCounterGet(),
		})
	}
}

// handleNoisemakerTrackDelete handles DELETE /api/desktop/noisemaker/tracks/{id}.
// Only media items of type "music" can be removed through this route.
func handleNoisemakerTrackDelete(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
			return
		}
		if r.Method != http.MethodDelete {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		s.CfgMu.RLock()
		readonly := s.Cfg.VirtualDesktop.ReadOnly
		dataDir := s.Cfg.Directories.DataDir
		s.CfgMu.RUnlock()
		if readonly {
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "read-only mode"})
			return
		}

		id, ok := noisemakerTrackIDFromPath(w, r)
		if !ok {
			return
		}
		if s.MediaRegistryDB == nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "media registry is not available"})
			return
		}
		item, err := tools.GetMedia(s.MediaRegistryDB, id)
		if err != nil {
			w.WriteHeader(http.StatusNotFound)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "track not found"})
			return
		}
		if item.MediaType != "music" {
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "only music tracks can be deleted here"})
			return
		}
		if err := s.deleteMediaItemByID(id, dataDir); err != nil {
			s.Logger.Error("Noisemaker: failed to delete track", "track_id", id, "error", err)
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "Failed to delete track"})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok", "message": "Track deleted"})
	}
}

// noisemakerTrackIDFromPath parses the {id} segment of /api/desktop/noisemaker/tracks/{id}
// and writes a 400 response when it is missing or not a positive integer.
func noisemakerTrackIDFromPath(w http.ResponseWriter, r *http.Request) (int64, bool) {
	idStr := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/desktop/noisemaker/tracks/"), "/")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "invalid track ID"})
		return 0, false
	}
	return id, true
}

// handleNoisemakerTrackItem routes /api/desktop/noisemaker/tracks/{id}:
// DELETE removes a song, PATCH updates its favorite flag.
func handleNoisemakerTrackItem(s *Server) http.HandlerFunc {
	del := handleNoisemakerTrackDelete(s)
	patch := handleNoisemakerTrackPatch(s)
	return func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodDelete:
			del(w, r)
		case http.MethodPatch:
			patch(w, r)
		default:
			if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
				return
			}
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

// handleNoisemakerTrackPatch handles PATCH /api/desktop/noisemaker/tracks/{id}
// with body {"favorite": true|false}. Only music items can be updated.
func handleNoisemakerTrackPatch(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
			return
		}
		if r.Method != http.MethodPatch {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		s.CfgMu.RLock()
		readonly := s.Cfg.VirtualDesktop.ReadOnly
		s.CfgMu.RUnlock()
		if readonly {
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "read-only mode"})
			return
		}
		id, ok := noisemakerTrackIDFromPath(w, r)
		if !ok {
			return
		}
		if s.MediaRegistryDB == nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "media registry is not available"})
			return
		}
		var body noisemakerTrackPatchRequest
		if err := decodeDesktopJSON(w, r, &body, noisemakerPatchBodyLimit); err != nil || body.Favorite == nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "favorite (true or false) is required"})
			return
		}
		item, err := tools.GetMedia(s.MediaRegistryDB, id)
		if err != nil || item.MediaType != "music" {
			w.WriteHeader(http.StatusNotFound)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "track not found"})
			return
		}
		mode := "remove"
		if *body.Favorite {
			mode = "add"
		}
		if err := tools.TagMedia(s.MediaRegistryDB, id, []string{noisemakerFavoriteTag}, mode); err != nil {
			s.Logger.Error("Noisemaker: failed to update favorite", "track_id", id, "error", err)
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "Failed to update favorite"})
			return
		}
		updated, err := tools.GetMedia(s.MediaRegistryDB, id)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "Failed to reload track"})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "track": noisemakerTrackJSON(*updated)})
	}
}

// limitNoisemakerText trims and caps user-supplied text.
func limitNoisemakerText(value string, max int) string {
	value = strings.TrimSpace(value)
	if max > 0 && utf8.RuneCountInString(value) > max {
		value = strings.TrimSpace(string([]rune(value)[:max]))
	}
	return value
}
