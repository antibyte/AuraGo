package server

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/sync/singleflight"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/phonon"
	"aurago/internal/storymaker"
	"aurago/internal/tools"
	"aurago/internal/videostudio"
)

const (
	videoStudioVoiceoverMaxRunes       = 5000
	videoStudioVoiceoverPauseSplit     = 150 * time.Millisecond // after a storymaker.JoinSplit piece
	videoStudioVoiceoverPauseSentence  = 350 * time.Millisecond // after a storymaker.JoinSentence piece
	videoStudioVoiceoverPauseParagraph = 800 * time.Millisecond // at a blank line
	videoStudioVoiceoverMaxPieceBytes  = 64 << 20
	videoStudioVoiceoverMaxStagedBytes = 1 << 30
	videoStudioVoiceoverNameRunes      = 40
	videoStudioVoiceListTTL            = 30 * time.Second
	videoStudioVoiceListFailTTL        = 5 * time.Second
)

// errVideoStudioVoiceoverUnavailable: the speech provider is not ready, or changed after the job was admitted.
var errVideoStudioVoiceoverUnavailable = errors.New("voiceover_unavailable")

// videoStudioVoiceoverProviderError is a failed provider call or an answer that is not usable audio.
type videoStudioVoiceoverProviderError struct {
	provider string
	err      error
}

func (e *videoStudioVoiceoverProviderError) Error() string {
	return "voice provider " + e.provider + " failed: " + storymakerProviderMessage(e.err) // scrubbed, at most 200 runes
}

func (e *videoStudioVoiceoverProviderError) Unwrap() error { return e.err }

type videoStudioVoice struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Language string `json:"language,omitempty"`
}

type videoStudioVoiceList struct {
	Provider        string             `json:"provider"`
	Ready           bool               `json:"ready"`
	ConfiguredVoice string             `json:"configured_voice"`
	Selectable      bool               `json:"selectable"`
	Voices          []videoStudioVoice `json:"voices"`
}

type videoStudioVoicePiece struct {
	Text  string
	Pause time.Duration
}

// videoStudioVoiceoverProvider is the active provider of the video_studio route (tools.BuildTTSConfig's default branch:
// the configured provider, else piper when enabled), lower-cased; s2s and s2s-lab are speech_lab.
func videoStudioVoiceoverProvider(cfg *config.Config) string {
	id := storymaker.NormalizeProvider(tools.BuildTTSConfig(cfg, videoStudioPlanTTSRoute, "").Provider)
	if id == "s2s" || id == "s2s-lab" {
		return "speech_lab"
	}
	return id
}

// videoStudioConfiguredVoice is the voice synthesis uses for voice "", without a network call. Cloud fallbacks come
// from storymakerCloudVoiceRow (a nil cache makes no xAI call).
func videoStudioConfiguredVoice(ctx context.Context, cfg *config.Config, provider string) string {
	switch provider {
	case "phonon":
		tc := tools.BuildTTSConfig(cfg, videoStudioPlanTTSRoute, "")
		if voice := strings.TrimSpace(tc.Phonon.VoiceID); voice != "" {
			return voice
		}
		return phonon.DefaultVoice(tc.Language, tc.Phonon.Persona) // resolvePhononTTSConfig's choice
	case "piper":
		if voice := strings.TrimSpace(cfg.TTS.Piper.Voice); voice != "piper" { // "piper" is no voice
			return voice
		}
		return ""
	case "supertonic":
		return storymakerConfiguredVoice(cfg.TTS.Supertonic.Voice, "M1")
	}
	for _, id := range storymakerCloudVoiceIDs {
		if id == provider {
			return storymakerCloudVoiceRow(ctx, cfg, provider, nil).DefaultVoice
		}
	}
	return ""
}

// videoStudioVoiceoverTTSConfig is a voiceover's speech configuration: the video_studio route's active provider and
// configured language, without the silent phonon to sanotts fallback, and voice (when set) on that provider only.
// Only the providers with a voice list take a voice; admission refuses one for any other provider.
func videoStudioVoiceoverTTSConfig(cfg *config.Config, provider, voice string) tools.TTSConfig {
	tc := tools.BuildTTSConfig(cfg, videoStudioPlanTTSRoute, "")
	tc.NoProviderFallback = true
	if provider == "supertonic" {
		tc.Supertonic.ResponseFormat = "wav" // the assembly reads WAV or MP3 only (storymakerTTSConfig does the same)
	}
	if voice == "" {
		return tc
	}
	switch provider {
	case "phonon":
		tc.Phonon.VoiceID = voice
	case "piper":
		tc.Piper.Voice = voice
	case "supertonic":
		tc.Supertonic.Voice = voice
	case "openai":
		tc.OpenAI.VoiceID = voice
	}
	return tc
}

var videoStudioVoiceRows = struct {
	sync.Mutex
	byKey map[string]videoStudioVoiceRowEntry
}{byKey: map[string]videoStudioVoiceRowEntry{}}

var videoStudioVoiceFlight singleflight.Group

type videoStudioVoiceRowEntry struct {
	row     storymaker.VoiceProvider
	expires time.Time
}

// videoStudioVoiceRow is storymakerPiperRow or storymakerSupertonicRow (5 s bounded list calls), reused for
// videoStudioVoiceListTTL, a failed list for videoStudioVoiceListFailTTL. The lock is not held while the provider answers.
func videoStudioVoiceRow(ctx context.Context, cfg *config.Config, provider string) storymaker.VoiceProvider {
	key := strings.Join([]string{provider, strconv.Itoa(cfg.TTS.Piper.ContainerPort), cfg.TTS.Supertonic.URL,
		strconv.FormatBool(tools.TTSReady(cfg, videoStudioPlanTTSRoute))}, "\x00")
	now := time.Now()
	videoStudioVoiceRows.Lock()
	entry, ok := videoStudioVoiceRows.byKey[key]
	videoStudioVoiceRows.Unlock()
	if ok && now.Before(entry.expires) {
		return entry.row
	}
	// Concurrent lookups of one key share a single provider call. It runs detached from any one caller (the row
	// functions bound it to 5 s), so a caller that goes away does not fail the others.
	value, _, _ := videoStudioVoiceFlight.Do(key, func() (interface{}, error) {
		videoStudioVoiceRows.Lock()
		entry, ok := videoStudioVoiceRows.byKey[key]
		videoStudioVoiceRows.Unlock()
		if ok && time.Now().Before(entry.expires) {
			return entry.row, nil
		}
		detached := context.WithoutCancel(ctx)
		var row storymaker.VoiceProvider
		if provider == "piper" {
			row = storymakerPiperRow(detached, cfg)
		} else {
			row = storymakerSupertonicRow(detached, cfg)
		}
		ttl := videoStudioVoiceListTTL
		if !row.Ready {
			ttl = videoStudioVoiceListFailTTL
		}
		videoStudioVoiceRows.Lock()
		videoStudioVoiceRows.byKey[key] = videoStudioVoiceRowEntry{row: row, expires: time.Now().Add(ttl)}
		videoStudioVoiceRows.Unlock()
		return row, nil
	})
	return value.(storymaker.VoiceProvider)
}

// videoStudioVoices lists what a voiceover may use. Phonon lists installed voices and is ready only with its runtime and
// the configured voice installed (NoProviderFallback makes a missing one fail); piper and supertonic ask their server;
// openai has the static list. Every other provider (xAI included: its list needs a provider call) speaks its configured
// voice only.
func (s *Server) videoStudioVoices(ctx context.Context, cfg *config.Config) videoStudioVoiceList {
	provider := videoStudioVoiceoverProvider(cfg)
	list := videoStudioVoiceList{Provider: provider, Ready: tools.TTSReady(cfg, videoStudioPlanTTSRoute),
		ConfiguredVoice: videoStudioConfiguredVoice(ctx, cfg, provider), Voices: []videoStudioVoice{}}
	var row storymaker.VoiceProvider
	switch provider {
	case "phonon":
		row = storymakerPhononRow(cfg)
		root := phonon.Root()
		_, voiceErr := phonon.VoicePath(root, cfg.Directories.DataDir, list.ConfiguredVoice)
		list.Ready = list.Ready && phonon.Ready(root) == nil && voiceErr == nil
	case "piper", "supertonic":
		row = videoStudioVoiceRow(ctx, cfg, provider)
		list.Ready = list.Ready && row.Ready
	case "openai":
		row = storymakerCloudVoiceRow(ctx, cfg, provider, nil)
	}
	for _, option := range row.Voices {
		if storymakerVoiceUsable(row, option) { // phonon: installed only
			list.Voices = append(list.Voices, videoStudioVoice{ID: option.ID, Name: option.Name, Language: option.Language})
		}
	}
	list.Selectable = list.Ready && len(list.Voices) > 0
	return list
}

// videoStudioVoiceAllowed: "" (the configured voice) always; another id only when the list is selectable and names it.
func videoStudioVoiceAllowed(list videoStudioVoiceList, voice string) bool {
	if voice == "" {
		return true
	}
	if !list.Selectable {
		return false
	}
	for _, option := range list.Voices {
		if option.ID == voice {
			return true
		}
	}
	return false
}

func handleVideoStudioVoices(s *Server, w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeVideoStudioMethodError(w)
		return
	}
	_, _, cfg, ok := videoStudioReadAccess(s, w, r)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeVideoStudioJSON(w, http.StatusOK, s.videoStudioVoices(r.Context(), cfg))
}

// videoStudioParagraphs splits text at blank lines (lines of only whitespace); CRLF and CR count as LF.
func videoStudioParagraphs(text string) []string {
	text = strings.NewReplacer("\r\n", "\n", "\r", "\n").Replace(text)
	var out, current []string
	for _, line := range strings.Split(text, "\n") {
		if strings.TrimSpace(line) == "" {
			if len(current) > 0 {
				out = append(out, strings.Join(current, "\n"))
				current = nil
			}
			continue
		}
		current = append(current, line)
	}
	if len(current) > 0 {
		out = append(out, strings.Join(current, "\n"))
	}
	return out
}

// videoStudioVoiceoverPieces is one provider call per piece: each paragraph through storymaker.SplitPieces at the
// provider's chunk limit, inner whitespace collapsed. A piece pauses 150 ms after a split, 350 ms after a sentence,
// 800 ms at a paragraph end; the last piece has none.
func videoStudioVoiceoverPieces(text, provider string) []videoStudioVoicePiece {
	limit := storymaker.ChunkLimit(provider)
	var out []videoStudioVoicePiece
	for _, paragraph := range videoStudioParagraphs(text) {
		pieces := storymaker.SplitPieces(paragraph, limit)
		if len(pieces) == 0 {
			continue
		}
		if len(out) > 0 {
			out[len(out)-1].Pause = videoStudioVoiceoverPauseParagraph
		}
		for _, piece := range pieces {
			pause := videoStudioVoiceoverPauseSentence
			if piece.Join == storymaker.JoinSplit {
				pause = videoStudioVoiceoverPauseSplit
			}
			out = append(out, videoStudioVoicePiece{Text: strings.Join(strings.Fields(piece.Text), " "), Pause: pause})
		}
	}
	if len(out) > 0 {
		out[len(out)-1].Pause = 0
	}
	return out
}

// videoStudioVoiceoverAssetName: "Voiceover – <first words>….m4a" (whole words up to 40 runes; a lone longer first word is
// cut; trailing punctuation dropped). Asset names are user data, so the prefix is not localized.
func videoStudioVoiceoverAssetName(text string) string {
	text = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) && !unicode.IsSpace(r) {
			return -1
		}
		return r
	}, text)
	excerpt, cut := "", false
	for _, word := range strings.Fields(text) {
		next := word
		if excerpt != "" {
			next = excerpt + " " + word
		}
		if utf8.RuneCountInString(next) > videoStudioVoiceoverNameRunes {
			if excerpt == "" {
				excerpt = string([]rune(word)[:videoStudioVoiceoverNameRunes])
			}
			cut = true
			break
		}
		excerpt = next
	}
	excerpt = strings.TrimRight(excerpt, " .,;:!?…-–")
	if excerpt == "" {
		return "Voiceover.m4a"
	}
	if cut {
		excerpt += "…"
	}
	return "Voiceover – " + excerpt + ".m4a"
}

// videoStudioVoiceoverTextCheck is the admission's cheap part: text length, something speakable, the piece cap.
func videoStudioVoiceoverTextCheck(text, provider string) (int, string, string) {
	if n := utf8.RuneCountInString(text); n < 1 || n > videoStudioVoiceoverMaxRunes {
		return http.StatusBadRequest, "invalid_text", "The text must contain 1 to 5000 characters."
	}
	pieces := videoStudioVoiceoverPieces(text, provider)
	if len(pieces) == 0 {
		return http.StatusBadRequest, "invalid_text", "The text has nothing to read aloud."
	}
	if len(pieces) > videostudio.MaxSpeechPieces {
		return http.StatusBadRequest, "voiceover_too_long", fmt.Sprintf("The text has %d parts; one voiceover takes at most %d.", len(pieces), videostudio.MaxSpeechPieces)
	}
	return 0, "", ""
}

// videoStudioVoiceoverIsCloud: the provider bills per use (a cloud voice id), so a voiceover on it needs admin scope.
func videoStudioVoiceoverIsCloud(provider string) bool {
	for _, id := range storymakerCloudVoiceIDs {
		if id == provider {
			return true
		}
	}
	return false
}

func (s *Server) videoStudioVoiceoverAdmission(ctx context.Context, svc *desktop.Service, manager *videoStudioManager, projectID string, request *videoStudioJobRequest, voices videoStudioVoiceList) (int, string, string) {
	if request.SceneID != "" {
		// Lock order as in videoStudioPlanAgentPrepare: project lock, then the agents mutex.
		if s.videoStudioPlanAgents().Running(projectID) {
			return http.StatusConflict, "plan_agent_running", "The planning agent is working on this plan."
		}
		plan, _, _, err := readVideoStudioPlan(ctx, svc, projectID)
		switch {
		case errors.Is(err, errVideoStudioPlanNotFound):
			return http.StatusNotFound, "plan_not_found", "This project has no plan yet."
		case errors.Is(err, errVideoStudioPlanInvalid):
			return http.StatusConflict, "plan_invalid", "The stored plan is damaged. Plan again to replace it."
		case err != nil:
			return http.StatusInternalServerError, "plan_read_failed", "Plan could not be read."
		}
		index := videoStudioPlanStudioSceneIndex(plan, request.SceneID)
		if index < 0 {
			return http.StatusBadRequest, "scene_not_found", "The plan has no scene with this id."
		}
		stored := plan.Scenes[index].Narration.Text // normalized: trimmed
		if sent := strings.TrimSpace(request.Text); sent != "" && sent != stored {
			return http.StatusConflict, "plan_narration_changed", "The scene's narration changed. Save the plan and try again."
		}
		request.Text = stored
		if request.Voice == "" {
			// A plan default that is no longer selectable (provider changed) falls back to the configured voice.
			if planVoice := strings.TrimSpace(plan.Audio.Voice); videoStudioVoiceAllowed(voices, planVoice) {
				request.Voice = planVoice
			}
		}
	}
	request.Text = strings.TrimSpace(request.Text)
	if status, code, message := videoStudioVoiceoverTextCheck(request.Text, voices.Provider); code != "" {
		return status, code, message
	}
	if !videoStudioVoiceAllowed(voices, request.Voice) {
		return http.StatusBadRequest, "voice_unknown", "The voice is not available for the active speech provider."
	}
	if len(manager.mediaForProject(projectID)) >= videostudio.MaxAssetsPerProject {
		return http.StatusConflict, "asset_count_limit", "The project has reached its asset limit."
	}
	return 0, "", ""
}

func (m *videoStudioManager) processVoiceover(ctx context.Context, svc *desktop.Service, job *videoStudioJob, work *videoStudioWork, cfg *config.Config) (*videoStudioArtifact, map[string]interface{}, error) {
	provider := videoStudioVoiceoverProvider(cfg)
	if !tools.TTSReady(cfg, videoStudioPlanTTSRoute) || provider != work.voiceProvider {
		return nil, nil, errVideoStudioVoiceoverUnavailable
	}
	pieces := videoStudioVoiceoverPieces(work.request.Text, provider)
	if len(pieces) == 0 || len(pieces) > videostudio.MaxSpeechPieces {
		return nil, nil, fmt.Errorf("voiceover text has %d pieces", len(pieces))
	}
	tc := videoStudioVoiceoverTTSConfig(cfg, provider, work.request.Voice)
	synth := tools.TTSSynthesizeInMemoryContext
	if m.server.videoStudioSynthOverride != nil {
		synth = m.server.videoStudioSynthOverride
	}
	stageDir, cleanup, err := m.newStageDir(job.ID + "-voiceover")
	if err != nil {
		return nil, nil, err
	}
	defer cleanup()
	staged := make([]videostudio.SpeechPiece, 0, len(pieces))
	var total int64
	for i, piece := range pieces {
		if err := ctx.Err(); err != nil { // cancel stops between pieces
			return nil, nil, err
		}
		data, _, err := synth(ctx, tc, piece.Text)
		if err != nil {
			if ctxErr := ctx.Err(); ctxErr != nil {
				return nil, nil, ctxErr
			}
			return nil, nil, &videoStudioVoiceoverProviderError{provider: provider, err: err}
		}
		format := storymaker.SniffAudio(data[:min(len(data), 12)])
		if format == "" || len(data) > videoStudioVoiceoverMaxPieceBytes {
			return nil, nil, &videoStudioVoiceoverProviderError{provider: provider, err: errors.New("the answer is not WAV or MP3 audio of at most 64 MiB")}
		}
		if total += int64(len(data)); total > videoStudioVoiceoverMaxStagedBytes {
			return nil, nil, errVideoStudioAssetSizeLimit
		}
		path := filepath.Join(stageDir, fmt.Sprintf("vo_%03d.%s", i, format))
		if err := os.WriteFile(path, data, 0o600); err != nil {
			return nil, nil, err
		}
		staged = append(staged, videostudio.SpeechPiece{Path: path, Pause: piece.Pause})
		m.updateProgress(job.ID, 0.05+0.85*float64(i+1)/float64(len(pieces)))
	}
	output := filepath.Join(stageDir, "voiceover.m4a")
	if err := videostudio.AssembleSpeech(ctx, videostudio.SpeechOptions{FFmpegPath: cfg.VideoStudio.FFmpegPath, Dir: stageDir,
		Pieces: staged, Output: output, MaxOutputBytes: int64(cfg.VideoStudio.MaxAssetSizeMB) << 20}); err != nil {
		if errors.Is(err, videostudio.ErrOutputLimit) {
			return nil, nil, errVideoStudioAssetSizeLimit
		}
		return nil, nil, err
	}
	m.updateProgress(job.ID, 0.93)
	asset, err := m.importDerivedMedia(ctx, svc, cfg, job, videoStudioVoiceoverAssetName(work.request.Text), output)
	if err != nil {
		return nil, nil, err
	}
	measured := math.Round(float64(asset.DurationUs)/1e4) / 100
	voice := work.request.Voice
	if voice == "" {
		voice = videoStudioConfiguredVoice(ctx, cfg, provider)
	}
	result := map[string]interface{}{"asset": asset, "provider": provider, "voice": voice, "measured_seconds": measured}
	if work.request.SceneID != "" {
		updated, err := m.storeVoiceoverNarration(ctx, svc, cfg, job.ProjectID, work.request.SceneID, work.request.Text, asset.ID, measured)
		if err != nil {
			videoStudioLog(m.server.Logger, "Video Studio voiceover could not update its plan scene", "job_id", job.ID, "error", err)
		}
		result["scene_id"], result["scene_updated"] = work.request.SceneID, updated
	}
	return nil, result, nil
}

// storeVoiceoverNarration writes a voiceover onto its plan scene under the project lock, only while no planning job runs
// (its next save would end in plan_conflict), the scene exists and its stored narration text is the voiced text. It
// reports whether it wrote; otherwise the asset stays in the library and the plan is untouched.
func (m *videoStudioManager) storeVoiceoverNarration(ctx context.Context, svc *desktop.Service, cfg *config.Config, projectID, sceneID, text, assetID string, measured float64) (bool, error) {
	lock := m.projectLock(projectID)
	lock.Lock()
	defer lock.Unlock()
	if m.server.videoStudioPlanAgents().Running(projectID) {
		return false, nil
	}
	plan, _, version, err := readVideoStudioPlan(ctx, svc, projectID)
	if errors.Is(err, errVideoStudioPlanNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	index := videoStudioPlanStudioSceneIndex(plan, sceneID)
	if index < 0 || plan.Scenes[index].Narration.Text != text {
		return false, nil
	}
	plan.Scenes[index].Narration.AssetID = assetID
	plan.Scenes[index].Narration.MeasuredSeconds = measured
	if _, err := writeVideoStudioPlan(ctx, svc, m, cfg, projectID, plan, version); err != nil {
		return false, err
	}
	return true, nil
}
