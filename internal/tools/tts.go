package tools

import (
	"bytes"
	"context"
	"crypto/md5"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/httporigin"
	"aurago/internal/phonon"
	"aurago/internal/sanotts"
	"aurago/internal/security"
	"aurago/internal/speechlab"
)

// TTSConfig holds TTS provider configuration.
type TTSConfig struct {
	Provider            string // configured local or cloud speech provider
	Language            string // BCP-47 language code (e.g. "de", "en")
	Context             context.Context
	DataDir             string // base data directory for storing audio files
	CacheRetentionHours int    // remove cached files older than this many hours; 0 disables age-based cleanup
	CacheMaxFiles       int    // keep at most this many cached files; 0 disables count-based cleanup
	// NoProviderFallback keeps the selected provider. Glass alerts set this so a
	// missing Phonon voice is not silently replaced by sanoTTS.
	NoProviderFallback bool
	// Result receives truncation and Phonon-to-sanoTTS notes when non-nil.
	Result *TTSSynthesisMeta
	Phonon struct {
		VoiceID string
		Persona string
		Root    string // internal resource override; empty uses the installation's package
	}
	ElevenLabs struct {
		APIKey  string
		VoiceID string
		ModelID string
	}
	Piper struct {
		Port      int    // Wyoming TCP port (default 10200)
		Voice     string // e.g. "de_DE-thorsten-high"
		SpeakerID int    // multi-speaker model index
	}
	Supertonic struct {
		URL            string
		Model          string
		Voice          string
		Speed          float64
		Steps          int
		ResponseFormat string
	}
	MiniMax struct {
		APIKey  string
		VoiceID string  // e.g. "English_expressive_narrator"
		ModelID string  // "speech-2.8-hd" or "speech-2.8-turbo"
		Speed   float64 // 0.5–2.0; 0 means default (1.0)
	}
	Mistral struct {
		APIKey  string
		VoiceID string // preset or custom Mistral voice ID
		ModelID string // e.g. "voxtral-mini-tts-2603"
	}
	XAI      config.TTSVoiceProviderConfig
	OpenAI   config.TTSModelProviderConfig
	StepFun  config.TTSModelProviderConfig
	Resemble config.TTSVoiceProviderConfig
	// SpeechLab is used when Provider is "s2s" / "speech_lab".
	SpeechLab struct {
		BaseURL        string
		Language       string
		Voice          string
		TimeoutSeconds int
		Client         *speechlab.Client
		ExpectedTTSID  string
	}
}

// ttsHTTPClient carries provider credentials and never redirects to another origin.
var ttsHTTPClient = httporigin.NewClient(30 * time.Second)

const (
	ttsFileRuneLimit   = 500
	ttsGoogleRuneLimit = 200
)

// TTSSpeechChunkLimit keeps long-form narration within each provider's input limit.
func TTSSpeechChunkLimit(provider string) int {
	if strings.EqualFold(provider, "google") {
		return ttsGoogleRuneLimit
	}
	return ttsFileRuneLimit
}

// TTSSynthesisMeta reports file-path truncation and a Phonon fallback.
type TTSSynthesisMeta struct {
	FallbackProvider string
	Truncated        bool
}

// TTSSynthesize generates speech audio from text and returns the filename (relative to data/tts/).
func TTSSynthesize(cfg TTSConfig, text string) (string, error) {
	if err := ttsRequestContext(cfg).Err(); err != nil {
		return "", err
	}
	// The text becomes audio that leaves AuraGo (a cloud provider, a voice note,
	// a speaker, a phone call), so a registered secret must not be spoken. Scrub
	// here, not per caller, and before the cache key so a secret never names a file.
	text = security.Scrub(text)
	if text == "" {
		return "", fmt.Errorf("text is required")
	}
	if runes := []rune(text); len(runes) > ttsFileRuneLimit {
		text = string(runes[:ttsFileRuneLimit])
		if cfg.Result != nil {
			cfg.Result.Truncated = true
		}
	}
	if strings.EqualFold(strings.TrimSpace(cfg.Provider), "phonon") {
		if err := phonon.ValidateText(text); err != nil {
			return "", err
		}
	}
	requested := cfg.Provider
	cfg = resolvePhononTTSConfig(cfg)
	notePhononFallback(cfg.Result, requested, cfg.Provider)
	if err := ttsRequestContext(cfg).Err(); err != nil {
		return "", err
	}
	if err := ensureSpeechLabSnapshot(&cfg); err != nil {
		return "", err
	}

	// Ensure output directory exists
	ttsDir := filepath.Join(cfg.DataDir, "tts")
	if err := os.MkdirAll(ttsDir, 0o755); err != nil {
		return "", fmt.Errorf("failed to create TTS directory: %w", err)
	}

	// Generate a hash-based filename for caching. Provider-specific settings are part
	// of the key so changing voices, models, or audio formats never returns stale audio.
	hash := fmt.Sprintf("%x", md5.Sum([]byte(ttsCacheKey(cfg, text))))
	ext := ttsAudioExtension(cfg)
	filename := hash + ext
	filePath := filepath.Join(ttsDir, filename)

	// An empty file left by an older run is not a hit. Remove it and synthesize.
	if info, err := os.Stat(filePath); err == nil && info.Size() > 0 && !info.IsDir() {
		now := time.Now()
		_ = os.Chtimes(filePath, now, now)
		_ = cleanupTTSCache(cfg, filename, now)
		return filename, nil
	} else if err == nil {
		_ = os.Remove(filePath)
	}

	audioData, err := synthesizeProvider(cfg, text)
	if err != nil && phononRuntimeFallback(cfg, err) {
		notePhononFallback(cfg.Result, "phonon", "sanotts")
		cfg.Provider = "sanotts"
		return TTSSynthesize(cfg, text)
	}
	if err != nil {
		return "", err
	}
	if len(audioData) == 0 {
		return "", fmt.Errorf("TTS provider returned empty audio")
	}

	if err := os.WriteFile(filePath, audioData, 0o644); err != nil {
		return "", fmt.Errorf("failed to write audio file: %w", err)
	}

	_ = cleanupTTSCache(cfg, filename, time.Now())

	return filename, nil
}

func ttsCacheKey(cfg TTSConfig, text string) string {
	provider := strings.ToLower(strings.TrimSpace(cfg.Provider))
	switch provider {
	case "phonon":
		return strings.Join([]string{provider, phonon.Revision(), phonon.Language(cfg.Language), cfg.Phonon.VoiceID, text}, "\x00")
	case "sanotts":
		return strings.Join([]string{provider, sanotts.Revision, sanotts.Voice(cfg.Language), text}, "\x00")
	case "elevenlabs":
		return strings.Join([]string{
			provider,
			cfg.Language,
			cfg.ElevenLabs.VoiceID,
			cfg.ElevenLabs.ModelID,
			text,
		}, "\x00")
	case "minimax":
		return strings.Join([]string{
			provider,
			cfg.Language,
			cfg.MiniMax.VoiceID,
			cfg.MiniMax.ModelID,
			fmt.Sprintf("%.3f", cfg.MiniMax.Speed),
			text,
		}, "\x00")
	case "mistral":
		return strings.Join([]string{
			provider,
			cfg.Language,
			cfg.Mistral.VoiceID,
			cfg.Mistral.ModelID,
			text,
		}, "\x00")
	case "xai":
		return strings.Join([]string{provider, cfg.Language, cfg.XAI.VoiceID, text}, "\x00")
	case "openai":
		return strings.Join([]string{provider, cfg.Language, cfg.OpenAI.VoiceID, cfg.OpenAI.ModelID, text}, "\x00")
	case "stepfun":
		return strings.Join([]string{provider, cfg.Language, cfg.StepFun.VoiceID, cfg.StepFun.ModelID, text}, "\x00")
	case "resemble":
		return strings.Join([]string{provider, cfg.Language, cfg.Resemble.VoiceID, text}, "\x00")
	case "piper":
		return strings.Join([]string{
			provider,
			cfg.Language,
			fmt.Sprintf("%d", cfg.Piper.Port),
			cfg.Piper.Voice,
			fmt.Sprintf("%d", cfg.Piper.SpeakerID),
			text,
		}, "\x00")
	case "supertonic":
		return strings.Join([]string{
			provider,
			cfg.Language,
			cfg.Supertonic.URL,
			cfg.Supertonic.Model,
			cfg.Supertonic.Voice,
			fmt.Sprintf("%.3f", cfg.Supertonic.Speed),
			fmt.Sprintf("%d", cfg.Supertonic.Steps),
			supertonicResponseFormat(cfg.Supertonic.ResponseFormat),
			text,
		}, "\x00")
	case "s2s", "speech_lab", "s2s-lab":
		parts := []string{
			provider,
			cfg.Language,
			cfg.SpeechLab.BaseURL,
			cfg.SpeechLab.Voice,
		}
		// A chat call snapshots the expected backend ID. Include it only for
		// Speech Lab snapshots so legacy non-snapshot cache names remain valid.
		if expected := strings.TrimSpace(cfg.SpeechLab.ExpectedTTSID); expected != "" {
			parts = append(parts, expected)
		}
		return strings.Join(append(parts, text), "\x00")
	default:
		return cfg.Provider + cfg.Language + text
	}
}

// TTSCacheKey returns the key of the speech cache for text under cfg, and the provider that will speak it. It
// resolves the config as the synthesis path does before it caches (Phonon hands a language it does not speak, or
// a voice that is not installed, to sanoTTS), so the key names the voice that really speaks.
func TTSCacheKey(cfg TTSConfig, text string) (key, provider string) {
	resolved := resolvePhononTTSConfig(cfg)
	return ttsCacheKey(resolved, text), strings.ToLower(strings.TrimSpace(resolved.Provider))
}

func ttsAudioExtension(cfg TTSConfig) string {
	switch strings.ToLower(strings.TrimSpace(cfg.Provider)) {
	case "piper", "sanotts", "phonon":
		return ".wav"
	case "supertonic":
		return "." + supertonicResponseFormat(cfg.Supertonic.ResponseFormat)
	case "s2s", "speech_lab", "s2s-lab":
		return ".wav"
	default:
		return ".mp3"
	}
}

func ttsSpeechLab(cfg TTSConfig, text string) ([]byte, string, error) {
	lab := config.SpeechLabConfig{
		Enabled:        true,
		BaseURL:        cfg.SpeechLab.BaseURL,
		Language:       speechLabFirstNonEmpty(cfg.Language, cfg.SpeechLab.Language),
		TimeoutSeconds: cfg.SpeechLab.TimeoutSeconds,
	}
	if lab.BaseURL == "" {
		return nil, "", fmt.Errorf("speech_lab base_url is required for provider s2s")
	}
	client := cfg.SpeechLab.Client
	if client == nil {
		var err error
		client, err = speechlab.NewClient(lab)
		if err != nil {
			return nil, "", err
		}
	}
	data, _, _, err := client.Synthesize(ttsRequestContext(cfg), text, lab.Language, cfg.SpeechLab.Voice, cfg.SpeechLab.ExpectedTTSID, cfg.SpeechLab.Voice)
	return data, ".wav", err
}

func speechLabFirstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

type ttsCacheFile struct {
	name    string
	path    string
	modTime time.Time
}

func cleanupTTSCache(cfg TTSConfig, keepFilename string, now time.Time) error {
	if cfg.CacheRetentionHours <= 0 && cfg.CacheMaxFiles <= 0 {
		return nil
	}

	ttsDir := TTSAudioDir(cfg.DataDir)
	entries, err := os.ReadDir(ttsDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return fmt.Errorf("failed to read TTS cache directory: %w", err)
	}

	var retained []ttsCacheFile
	var cutoff time.Time
	if cfg.CacheRetentionHours > 0 {
		cutoff = now.Add(-time.Duration(cfg.CacheRetentionHours) * time.Hour)
	}

	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		path := filepath.Join(ttsDir, name)
		info, err := entry.Info()
		if err != nil {
			continue
		}
		if cfg.CacheRetentionHours > 0 && name != keepFilename && info.ModTime().Before(cutoff) {
			_ = os.Remove(path)
			continue
		}
		retained = append(retained, ttsCacheFile{name: name, path: path, modTime: info.ModTime()})
	}

	if cfg.CacheMaxFiles <= 0 || len(retained) <= cfg.CacheMaxFiles {
		return nil
	}

	sort.Slice(retained, func(i, j int) bool {
		return retained[i].modTime.Before(retained[j].modTime)
	})

	removeCount := len(retained) - cfg.CacheMaxFiles
	for _, file := range retained {
		if removeCount <= 0 {
			break
		}
		if file.name == keepFilename {
			continue
		}
		_ = os.Remove(file.path)
		removeCount--
	}

	return nil
}

func synthesizeProvider(cfg TTSConfig, text string) ([]byte, error) {
	var audioData []byte
	var err error
	switch strings.ToLower(strings.TrimSpace(cfg.Provider)) {
	case "phonon":
		audioData, err = phonon.Synthesize(ttsRequestContext(cfg), cfg.Phonon.Root, cfg.DataDir, cfg.Language, cfg.Phonon.VoiceID, text)
	case "sanotts":
		audioData, err = ttsSano(cfg, text)
	case "elevenlabs":
		audioData, err = ttsElevenLabs(cfg, text)
	case "minimax":
		audioData, err = ttsMiniMax(cfg, text)
	case "mistral":
		audioData, err = ttsMistral(cfg, text)
	case "xai", "openai", "stepfun", "resemble":
		audioData, err = ttsCloud(cfg, text)
	case "piper":
		audioData, err = ttsPiper(cfg, text)
	case "supertonic":
		audioData, err = ttsSupertonic(cfg, text)
	case "s2s", "speech_lab", "s2s-lab":
		audioData, _, err = ttsSpeechLab(cfg, text)
	case "google":
		audioData, err = ttsGoogleContext(ttsRequestContext(cfg), text, cfg.Language)
	default:
		return nil, fmt.Errorf("unsupported TTS provider %q", strings.TrimSpace(cfg.Provider))
	}
	return audioData, err
}

func phononRuntimeFallback(cfg TTSConfig, err error) bool {
	return strings.EqualFold(strings.TrimSpace(cfg.Provider), "phonon") &&
		phononFallbackAllowed(ttsRequestContext(cfg), err) &&
		!cfg.NoProviderFallback
}

// NotePhononFallback records a Phonon-to-sanoTTS replacement without changing the provider.
func NotePhononFallback(cfg *TTSConfig) {
	if cfg == nil {
		return
	}
	requested := cfg.Provider
	resolved := resolvePhononTTSConfig(*cfg)
	notePhononFallback(cfg.Result, requested, resolved.Provider)
}

func notePhononFallback(meta *TTSSynthesisMeta, from, to string) {
	if !strings.EqualFold(strings.TrimSpace(from), "phonon") || !strings.EqualFold(strings.TrimSpace(to), "sanotts") {
		return
	}
	if meta != nil {
		if meta.FallbackProvider == "sanotts" {
			return
		}
		meta.FallbackProvider = "sanotts"
	}
	slog.Warn("Phonon has no usable voice; speaking with sanoTTS")
}

// ttsGoogle uses Google Translate's TTS endpoint. Only provider "google" calls it.
func ttsGoogle(text, lang string) ([]byte, error) {
	return ttsGoogleContext(context.Background(), text, lang)
}

func ttsGoogleContext(ctx context.Context, text, lang string) ([]byte, error) {
	if lang == "" {
		lang = "en"
	}
	if runes := []rune(text); len(runes) > ttsGoogleRuneLimit {
		text = string(runes[:ttsGoogleRuneLimit])
	}

	u := fmt.Sprintf("https://translate.google.com/translate_tts?ie=UTF-8&tl=%s&client=tw-ob&q=%s",
		url.QueryEscape(lang),
		url.QueryEscape(text),
	)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("User-Agent", "Mozilla/5.0")

	resp, err := ttsHTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("google TTS request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		body, err := readHTTPResponseBody(resp.Body, maxHTTPResponseSize)
		if err != nil {
			return nil, fmt.Errorf("google TTS returned status %d and failed to read response body: %w", resp.StatusCode, err)
		}
		return nil, fmt.Errorf("google TTS returned status %d: %s", resp.StatusCode, string(body))
	}

	data, err := readHTTPResponseBody(resp.Body, maxHTTPResponseSize)
	if err != nil {
		return nil, fmt.Errorf("failed to read response body: %w", err)
	}
	return data, nil
}

// ttsElevenLabs uses the ElevenLabs API for high-quality TTS.
func ttsElevenLabs(cfg TTSConfig, text string) ([]byte, error) {
	if cfg.ElevenLabs.APIKey == "" {
		return nil, fmt.Errorf("ElevenLabs API key is required")
	}
	voiceID := cfg.ElevenLabs.VoiceID
	if voiceID == "" {
		voiceID = "21m00Tcm4TlvDq8ikWAM" // Default: Rachel
	}
	modelID := cfg.ElevenLabs.ModelID
	if modelID == "" {
		modelID = "eleven_multilingual_v2"
	}

	apiURL := "https://api.elevenlabs.io/v1/text-to-speech/" + url.PathEscape(voiceID)

	body, err := json.Marshal(map[string]any{
		"text":           text,
		"model_id":       modelID,
		"voice_settings": map[string]float64{"stability": 0.5, "similarity_boost": 0.75},
	})
	if err != nil {
		return nil, fmt.Errorf("failed to encode ElevenLabs request: %w", err)
	}

	req, err := http.NewRequestWithContext(ttsRequestContext(cfg), http.MethodPost, apiURL, bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("Accept", "audio/mpeg")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("xi-api-key", cfg.ElevenLabs.APIKey)

	resp, err := ttsHTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("ElevenLabs request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		errBody, err := readHTTPResponseBody(resp.Body, maxHTTPResponseSize)
		if err != nil {
			return nil, fmt.Errorf("ElevenLabs returned status %d and failed to read response body: %w", resp.StatusCode, err)
		}
		return nil, fmt.Errorf("ElevenLabs returned status %d: %s", resp.StatusCode, string(errBody))
	}

	data, err := readHTTPResponseBody(resp.Body, maxHTTPResponseSize)
	if err != nil {
		return nil, fmt.Errorf("failed to read response body: %w", err)
	}
	return data, nil
}

// ttsMistral calls the Mistral Voxtral TTS API and decodes its base64 MP3 response.
func ttsMistral(cfg TTSConfig, text string) ([]byte, error) {
	if strings.TrimSpace(cfg.Mistral.APIKey) == "" {
		return nil, fmt.Errorf("Mistral API key is required")
	}
	voiceID := strings.TrimSpace(cfg.Mistral.VoiceID)
	if voiceID == "" {
		return nil, fmt.Errorf("Mistral voice ID is required")
	}
	modelID := strings.TrimSpace(cfg.Mistral.ModelID)
	if modelID == "" {
		modelID = "voxtral-mini-tts-2603"
	}

	body, err := json.Marshal(map[string]interface{}{
		"model":           modelID,
		"input":           text,
		"voice_id":        voiceID,
		"response_format": "mp3",
		"stream":          false,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to encode Mistral request: %w", err)
	}

	req, err := http.NewRequestWithContext(
		ttsRequestContext(cfg),
		http.MethodPost,
		"https://api.mistral.ai/v1/audio/speech",
		bytes.NewReader(body),
	)
	if err != nil {
		return nil, fmt.Errorf("failed to create Mistral request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Mistral.APIKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := ttsHTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Mistral request failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := readHTTPResponseBody(resp.Body, maxHTTPResponseSize)
	if err != nil {
		return nil, fmt.Errorf("failed to read Mistral response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Mistral API error %d: %s", resp.StatusCode, string(respBody))
	}

	var result struct {
		AudioData string `json:"audio_data"`
	}
	if err := json.Unmarshal(respBody, &result); err != nil {
		return nil, fmt.Errorf("failed to parse Mistral response: %w", err)
	}
	if result.AudioData == "" {
		return nil, fmt.Errorf("Mistral returned empty audio data")
	}
	audioData, err := base64.StdEncoding.DecodeString(result.AudioData)
	if err != nil {
		return nil, fmt.Errorf("failed to decode Mistral audio data: %w", err)
	}
	return audioData, nil
}

// TTSAudioDir returns the path to the TTS audio directory.
func TTSAudioDir(dataDir string) string {
	return filepath.Join(dataDir, "tts")
}

// CastMediaDir returns the path to local media published for Chromecast playback.
func CastMediaDir(dataDir string) string {
	return filepath.Join(dataDir, "cast_media")
}

// CastMediaMIMEType returns a supported Chromecast media MIME type by extension.
func CastMediaMIMEType(filename string) (string, bool) {
	switch strings.ToLower(filepath.Ext(filename)) {
	case ".mp3":
		return "audio/mpeg", true
	case ".wav":
		return "audio/wav", true
	case ".ogg":
		return "audio/ogg", true
	case ".flac":
		return "audio/flac", true
	case ".m4a", ".aac":
		return "audio/mp4", true
	case ".opus":
		return "audio/opus", true
	case ".mp4":
		return "video/mp4", true
	case ".webm":
		return "video/webm", true
	case ".jpg", ".jpeg":
		return "image/jpeg", true
	case ".png":
		return "image/png", true
	case ".gif":
		return "image/gif", true
	case ".webp":
		return "image/webp", true
	default:
		return "", false
	}
}

// ttsPiper uses a local Piper container via the Wyoming protocol.
func ttsPiper(cfg TTSConfig, text string) ([]byte, error) {
	ctx := ttsRequestContext(cfg)
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	port := cfg.Piper.Port
	if port <= 0 {
		port = 10200
	}
	addr := fmt.Sprintf("127.0.0.1:%d", port)

	conn, err := WyomingConnect(addr)
	if err != nil {
		return nil, fmt.Errorf("piper connect: %w", err)
	}
	defer conn.Close()
	stopCancellation := make(chan struct{})
	defer close(stopCancellation)
	go func() {
		select {
		case <-ctx.Done():
			_ = conn.Close()
		case <-stopCancellation:
		}
	}()

	// If voice is "piper" (TTS system name, not a real voice), clear it so Piper uses its default.
	voice := cfg.Piper.Voice
	if voice == "piper" {
		voice = ""
	}

	pcm, rate, width, channels, err := WyomingSynthesize(conn, text, voice, cfg.Piper.SpeakerID)
	if err != nil {
		return nil, fmt.Errorf("piper synthesize: %w", err)
	}
	if len(pcm) == 0 {
		return nil, fmt.Errorf("piper returned empty audio")
	}

	return PCMToWAV(pcm, rate, width, channels), nil
}

// ttsSupertonic calls the native Supertonic HTTP API exposed by the managed sidecar.
func ttsSupertonic(cfg TTSConfig, text string) ([]byte, error) {
	baseURL := strings.TrimRight(strings.TrimSpace(cfg.Supertonic.URL), "/")
	if baseURL == "" {
		return nil, fmt.Errorf("Supertonic URL is required")
	}

	voice := strings.TrimSpace(cfg.Supertonic.Voice)
	if voice == "" {
		voice = "M1"
	}
	lang := strings.TrimSpace(cfg.Language)
	if lang == "" {
		lang = "na"
	}
	speed := cfg.Supertonic.Speed
	if speed <= 0 {
		speed = 1.0
	}
	steps := cfg.Supertonic.Steps
	if steps <= 0 {
		steps = 8
	}
	format := supertonicResponseFormat(cfg.Supertonic.ResponseFormat)

	payload := map[string]interface{}{
		"text":            text,
		"voice":           voice,
		"lang":            lang,
		"speed":           speed,
		"steps":           steps,
		"response_format": format,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("failed to encode Supertonic request: %w", err)
	}

	req, err := http.NewRequestWithContext(ttsRequestContext(cfg), http.MethodPost, baseURL+"/v1/tts", bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("failed to create Supertonic request: %w", err)
	}
	req.Header.Set("Accept", "audio/"+format)
	req.Header.Set("Content-Type", "application/json")

	resp, err := ttsHTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Supertonic request failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := readHTTPResponseBody(resp.Body, maxHTTPResponseSize)
	if err != nil {
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return nil, fmt.Errorf("Supertonic returned status %d and failed to read response body: %w", resp.StatusCode, err)
		}
		return nil, fmt.Errorf("failed to read Supertonic response: %w", err)
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		if msg := supertonicErrorMessage(respBody); msg != "" {
			return nil, fmt.Errorf("Supertonic API error %d: %s", resp.StatusCode, msg)
		}
		return nil, fmt.Errorf("Supertonic API error %d: %s", resp.StatusCode, string(respBody))
	}
	if len(respBody) == 0 {
		return nil, fmt.Errorf("Supertonic returned empty audio data")
	}
	return respBody, nil
}

func supertonicResponseFormat(format string) string {
	switch strings.ToLower(strings.TrimSpace(format)) {
	case "flac":
		return "flac"
	case "ogg":
		return "ogg"
	default:
		return "wav"
	}
}

func supertonicErrorMessage(body []byte) string {
	var envelope struct {
		Error struct {
			Message string `json:"message"`
			Type    string `json:"type"`
			Code    string `json:"code"`
		} `json:"error"`
		Detail interface{} `json:"detail"`
	}
	if err := json.Unmarshal(body, &envelope); err != nil {
		return ""
	}
	if envelope.Error.Message != "" {
		parts := []string{envelope.Error.Message}
		if envelope.Error.Code != "" {
			parts = append(parts, "code="+envelope.Error.Code)
		}
		if envelope.Error.Type != "" {
			parts = append(parts, "type="+envelope.Error.Type)
		}
		return strings.Join(parts, ", ")
	}
	if envelope.Detail != nil {
		return fmt.Sprintf("%v", envelope.Detail)
	}
	return ""
}

// ttsMiniMax calls the MiniMax T2A v2 API (non-streaming, hex output) and returns
// the decoded MP3 audio bytes.
func ttsMiniMax(cfg TTSConfig, text string) ([]byte, error) {
	if cfg.MiniMax.APIKey == "" {
		return nil, fmt.Errorf("MiniMax API key not configured")
	}

	model := cfg.MiniMax.ModelID
	model = miniMaxTTSModelForAPI(model)
	voiceID := cfg.MiniMax.VoiceID
	if voiceID == "" {
		voiceID = "English_expressive_narrator"
	}
	speed := cfg.MiniMax.Speed
	if speed == 0 {
		speed = 1.0
	}

	payload := map[string]interface{}{
		"model":  model,
		"text":   text,
		"stream": false,
		"voice_setting": map[string]interface{}{
			"voice_id": voiceID,
			"speed":    speed,
			"vol":      1,
			"pitch":    0,
		},
		"audio_setting": map[string]interface{}{
			"format":      "mp3",
			"sample_rate": 32000,
			"bitrate":     128000,
			"channel":     1,
		},
		"output_format": "hex",
	}

	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("failed to encode MiniMax request: %w", err)
	}

	req, err := http.NewRequestWithContext(ttsRequestContext(cfg), http.MethodPost, "https://api.minimax.io/v1/t2a_v2", bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("failed to create MiniMax request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+cfg.MiniMax.APIKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := ttsHTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("MiniMax request failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := readHTTPResponseBody(resp.Body, maxHTTPResponseSize)
	if err != nil {
		return nil, fmt.Errorf("failed to read MiniMax response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("MiniMax API error %d: %s", resp.StatusCode, string(respBody))
	}

	var result struct {
		Data struct {
			Audio string `json:"audio"`
		} `json:"data"`
		BaseResp struct {
			StatusCode int    `json:"status_code"`
			StatusMsg  string `json:"status_msg"`
		} `json:"base_resp"`
	}
	if err := json.Unmarshal(respBody, &result); err != nil {
		return nil, fmt.Errorf("failed to parse MiniMax response: %w", err)
	}
	if result.BaseResp.StatusCode != 0 {
		return nil, fmt.Errorf("MiniMax API error %d: %s", result.BaseResp.StatusCode, result.BaseResp.StatusMsg)
	}
	if result.Data.Audio == "" {
		return nil, fmt.Errorf("MiniMax returned empty audio data")
	}

	audioData, err := hex.DecodeString(result.Data.Audio)
	if err != nil {
		return nil, fmt.Errorf("failed to decode MiniMax audio hex: %w", err)
	}
	return audioData, nil
}

func miniMaxTTSModelForAPI(model string) string {
	switch strings.ToLower(strings.TrimSpace(model)) {
	case "":
		return "speech-2.8-hd"
	case "speech-02-hd":
		return "speech-2.8-hd"
	case "speech-02-turbo":
		return "speech-2.8-turbo"
	default:
		return strings.TrimSpace(model)
	}
}

func ttsRequestContext(cfg TTSConfig) context.Context {
	if cfg.Context != nil {
		return cfg.Context
	}
	return context.Background()
}
