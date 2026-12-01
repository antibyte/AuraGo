package tools

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"aurago/internal/config"
	"aurago/internal/security"
)

// ErrYouTubeUpcoming reports a scheduled premiere or a live stream that has not ended.
var ErrYouTubeUpcoming = errors.New("youtube video is an upcoming premiere or a running live stream")

// ErrYouTubeUnavailable reports a video yt-dlp can never read here (private, removed, members-only, age or region gated).
var ErrYouTubeUnavailable = errors.New("youtube video is unavailable")

const (
	ytDlpMetaPrefix      = "TWMETA"
	ytDlpMetaTemplate    = ytDlpMetaPrefix + "\t%(id)s\t%(duration)s\t%(live_status)s\t%(language)s"
	maxSubtitleFileBytes = 16 << 20
	subtitleWorkDir      = ".tubewatch"
)

var (
	subtitleLangRe      = regexp.MustCompile(`^[A-Za-z0-9.*][A-Za-z0-9.*-]{0,31}$`)   // no leading dash: it would read as a yt-dlp option
	subtitlePlainLangRe = regexp.MustCompile(`^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})?$`) // plain language code: no wildcards, no leading dash
	subtitleFileLangRe  = regexp.MustCompile(`^[A-Za-z0-9-]{1,32}$`)
)

// YouTubeVideoMeta is what TubeWatch needs from yt-dlp beyond the RSS feed.
type YouTubeVideoMeta struct {
	Duration   int    // seconds, 0 when unknown
	LiveStatus string // yt-dlp live_status: not_live, is_upcoming, is_live, post_live, was_live or ""
	Language   string // declared original language, "" when unknown
}

// YouTubeSubtitles is one subtitles-only run: metadata plus the chosen WebVTT track (nil when none).
type YouTubeSubtitles struct {
	Meta     YouTubeVideoMeta
	VTT      []byte
	Language string
}

// YtDlpAvailable reports whether the configured yt-dlp mode can run now: a native binary, or Docker.
func YtDlpAvailable(ctx context.Context, cfg *config.Config) bool {
	if cfg == nil {
		return false
	}
	if videoDownloadMode(cfg) == "native" {
		if p := strings.TrimSpace(cfg.Tools.VideoDownload.YtDlpPath); p != "" {
			st, err := os.Stat(p)
			return err == nil && !st.IsDir()
		}
		_, err := exec.LookPath("yt-dlp")
		return err == nil
	}
	return DockerPingContext(ctx, cfg.Docker.Host) == nil
}

// FetchYouTubeSubtitles runs yt-dlp twice (no media download): first a metadata probe, then a
// subtitles-only run into a private run directory below the download directory that requests only the
// original-language tracks. It returns the metadata and the preferred WebVTT track and removes the run
// directory. langs are fallback preference codes used only when the original language is unknown.
// It shares the one-at-a-time yt-dlp slot and the native/Docker modes.
func FetchYouTubeSubtitles(ctx context.Context, cfg *config.Config, videoID string, langs []string, logger *slog.Logger) (YouTubeSubtitles, error) {
	hostRun, _, base, runName, err := prepareSubtitleRun(cfg, videoID)
	if err != nil {
		return YouTubeSubtitles{}, err
	}
	defer os.RemoveAll(hostRun)
	meta, err := ProbeYouTubeVideo(ctx, cfg, videoID, logger)
	if err != nil {
		return YouTubeSubtitles{Meta: meta}, err
	}
	req := subtitleRequestLangs(meta.Language, langs)
	args := buildYtDlpSubtitleArgs("https://www.youtube.com/watch?v="+videoID, base, runName, req)
	stdout, stderr, runErr := runYtDlp(ctx, cfg, args, logger)
	if m, ok := parseYtDlpMeta(stdout); ok {
		meta = m
	}
	out := YouTubeSubtitles{Meta: meta}
	files := listSubtitleFiles(hostRun, videoID)
	lang := pickSubtitleLanguage(files, meta.Language, req)
	if runErr != nil {
		if lang == "" {
			if class := classifyYtDlpStderr(stderr); class != nil {
				return out, class
			}
			return out, fmt.Errorf("yt-dlp subtitles: %s", commandErrMessage(runErr, stderr))
		}
		if logger != nil {
			logger.Info("yt-dlp subtitles: a later track failed; using the track already written", "video", videoID, "language", lang, "error", security.Scrub(commandErrMessage(runErr, stderr)))
		}
	}
	switch meta.LiveStatus {
	case "is_upcoming", "is_live", "post_live":
		return out, ErrYouTubeUpcoming
	}
	if lang == "" {
		return out, nil
	}
	data, err := readSubtitleFile(files[lang])
	if err != nil {
		return out, err
	}
	out.VTT, out.Language = data, strings.TrimSuffix(lang, "-orig")
	return out, nil
}

// ProbeYouTubeVideo reads duration, live status and language without downloading anything.
func ProbeYouTubeVideo(ctx context.Context, cfg *config.Config, videoID string, logger *slog.Logger) (YouTubeVideoMeta, error) {
	if cfg == nil || !youtubeVideoIDPattern.MatchString(videoID) {
		return YouTubeVideoMeta{}, errors.New("invalid YouTube video id or missing config")
	}
	args := []string{"--skip-download", "--no-playlist", "--no-cache-dir", "--ignore-no-formats-error", "--print", ytDlpMetaTemplate, "https://www.youtube.com/watch?v=" + videoID}
	stdout, stderr, err := runYtDlp(ctx, cfg, args, logger)
	meta, ok := parseYtDlpMeta(stdout)
	if err != nil {
		if class := classifyYtDlpStderr(stderr); class != nil {
			return meta, class
		}
		return meta, fmt.Errorf("yt-dlp probe: %s", commandErrMessage(err, stderr))
	}
	if !ok {
		return meta, errors.New("yt-dlp probe returned no metadata")
	}
	switch meta.LiveStatus {
	case "is_upcoming", "is_live", "post_live":
		return meta, ErrYouTubeUpcoming
	}
	return meta, nil
}

// TranscribeYouTubeAudio downloads the audio into a private run directory, sends it to the configured
// STT provider (the video_download transcribe path) and removes the audio. It requires
// tools.video_download.allow_transcribe and refuses in read-only mode. The returned text is isolated
// external data, as TranscribeAudio returns it.
func TranscribeYouTubeAudio(ctx context.Context, cfg *config.Config, videoID string, logger *slog.Logger) (string, error) {
	if cfg == nil || !cfg.Tools.VideoDownload.AllowTranscribe || cfg.Tools.VideoDownload.ReadOnly {
		return "", errors.New("audio transcription is disabled; set tools.video_download.allow_transcribe=true")
	}
	hostRun, downloadDir, base, runName, err := prepareSubtitleRun(cfg, videoID)
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(hostRun)
	outputDir := hostRun
	if videoDownloadMode(cfg) == "docker" {
		outputDir = base + "/" + subtitleWorkDir + "/" + runName
	}
	args := buildYtDlpDownloadArgs(cfg, VideoDownloadRequest{Operation: "transcribe"}, "https://www.youtube.com/watch?v="+videoID, "audio", outputDir)
	stdout, stderr, err := runYtDlp(ctx, cfg, args, logger)
	if err != nil {
		if class := classifyYtDlpStderr(stderr); class != nil {
			return "", class
		}
		return "", fmt.Errorf("yt-dlp audio: %s", commandErrMessage(err, stderr))
	}
	filePath, err := resolveDownloadedFilePath(cfg, downloadDir, stdout)
	if err != nil {
		return "", err
	}
	if _, err := ensurePathInsideDir(hostRun, filePath); err != nil {
		return "", err
	}
	info, err := os.Stat(filePath)
	if err != nil {
		return "", fmt.Errorf("stat audio: %w", err)
	}
	if err := enforceVideoDownloadSize(cfg, info.Size()); err != nil {
		return "", err
	}
	f, err := os.Open(filePath)
	if err != nil {
		return "", fmt.Errorf("open audio: %w", err)
	}
	data, err := io.ReadAll(io.LimitReader(f, maxTranscriptionAudioBytes+1))
	f.Close()
	if err != nil {
		return "", fmt.Errorf("read audio: %w", err)
	}
	text, _, err := TranscribeAudio(ctx, filepath.Base(filePath), data, cfg)
	return text, err
}

// prepareSubtitleRun creates <download dir>/.tubewatch/<random> and returns it with the download
// directory, the yt-dlp side base directory (host path or /downloads in Docker) and the run name.
func prepareSubtitleRun(cfg *config.Config, videoID string) (string, string, string, string, error) {
	if cfg == nil {
		return "", "", "", "", errors.New("config is required")
	}
	if !youtubeVideoIDPattern.MatchString(videoID) {
		return "", "", "", "", errors.New("invalid YouTube video id")
	}
	downloadDir, err := resolveVideoDownloadDir(cfg)
	if err != nil {
		return "", "", "", "", err
	}
	var raw [8]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", "", "", "", fmt.Errorf("subtitle run name: %w", err)
	}
	runName := hex.EncodeToString(raw[:])
	hostRun := filepath.Join(downloadDir, subtitleWorkDir, runName)
	if err := os.MkdirAll(hostRun, 0o755); err != nil {
		return "", "", "", "", fmt.Errorf("create subtitle directory: %w", err)
	}
	base := downloadDir
	if videoDownloadMode(cfg) == "docker" {
		base = videoDownloadContainerDir
	}
	return hostRun, downloadDir, base, runName, nil
}

// buildYtDlpSubtitleArgs builds the subtitles-only argument list. Existing modes keep their own
// builders; this one never selects a format or downloads media.
func buildYtDlpSubtitleArgs(videoURL, baseDir, runName string, langs []string) []string {
	base := strings.TrimRight(filepath.ToSlash(filepath.Clean(baseDir)), "/")
	var keep []string
	for _, l := range langs {
		if subtitleLangRe.MatchString(l) {
			keep = append(keep, l)
		}
	}
	if len(keep) == 0 {
		keep = []string{"en", "en-orig"}
	}
	return []string{
		"--sleep-subtitles", "1",
		"--skip-download", "--no-simulate", "--no-playlist", "--no-progress", "--ignore-no-formats-error",
		"--write-subs", "--write-auto-subs", "--sub-langs", strings.Join(keep, ","), "--sub-format", "vtt",
		"--cache-dir", base + "/.yt-dlp-cache", "--paths", "temp:" + base + "/.yt-dlp-tmp",
		"--print", ytDlpMetaTemplate, "-o", base + "/" + subtitleWorkDir + "/" + runName + "/%(id)s.%(ext)s",
		videoURL,
	}
}

func parseYtDlpMeta(stdout string) (YouTubeVideoMeta, bool) {
	for _, line := range strings.Split(stdout, "\n") {
		line = strings.TrimRight(line, "\r")
		if !strings.HasPrefix(line, ytDlpMetaPrefix+"\t") {
			continue
		}
		f := strings.Split(line, "\t")
		if len(f) < 5 {
			continue
		}
		meta := YouTubeVideoMeta{LiveStatus: ytDlpMetaValue(f[3]), Language: ytDlpMetaValue(f[4])}
		if d, err := strconv.ParseFloat(ytDlpMetaValue(f[2]), 64); err == nil && d > 0 {
			meta.Duration = int(d)
		}
		if !subtitleFileLangRe.MatchString(meta.Language) {
			meta.Language = ""
		}
		return meta, true
	}
	return YouTubeVideoMeta{}, false
}

func ytDlpMetaValue(s string) string {
	s = strings.TrimSpace(s)
	if s == "NA" || s == "None" {
		return ""
	}
	return s
}

// listSubtitleFiles maps language codes to the <id>.<lang>.vtt regular files of one run directory.
func listSubtitleFiles(dir, videoID string) map[string]string {
	out := map[string]string{}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return out
	}
	prefix := videoID + "."
	for _, e := range entries {
		name := e.Name()
		if !e.Type().IsRegular() || !strings.HasPrefix(name, prefix) || !strings.HasSuffix(name, ".vtt") {
			continue
		}
		if lang := strings.TrimSuffix(strings.TrimPrefix(name, prefix), ".vtt"); subtitleFileLangRe.MatchString(lang) {
			out[lang] = filepath.Join(dir, name)
		}
	}
	return out
}

// pickSubtitleLanguage picks the track for the video's original language (exact code, base code,
// base code + "-orig"), then the "-orig" preferences, then the other preferences in order. Only when
// none of these exist does it fall back to the first "-orig" track by name, then the first track.
// It never picks another language's "-orig" track before the preferences were tried.
func pickSubtitleLanguage(files map[string]string, original string, prefs []string) string {
	if len(files) == 0 {
		return ""
	}
	var order []string
	if original != "" {
		b := original
		if i := strings.Index(b, "-"); i >= 0 {
			b = b[:i]
		}
		order = append(order, original, b, b+"-orig")
	}
	for _, p := range prefs {
		if strings.HasSuffix(p, "-orig") {
			order = append(order, p)
		}
	}
	for _, p := range prefs {
		if !strings.HasSuffix(p, "-orig") {
			order = append(order, p)
		}
	}
	for _, l := range order {
		if _, ok := files[l]; ok {
			return l
		}
	}
	langs := make([]string, 0, len(files))
	for l := range files {
		langs = append(langs, l)
	}
	sort.Strings(langs)
	for _, l := range langs {
		if strings.HasSuffix(l, "-orig") {
			return l
		}
	}
	return langs[0]
}

// subtitleRequestLangs returns the exact caption keys to request: the original language, its base
// code and the base code's "-orig" ASR track; without a known original, the preferences and their
// "-orig" tracks. No wildcards, so dubbed videos do not trigger dozens of downloads.
func subtitleRequestLangs(original string, prefs []string) []string {
	var out []string
	seen := map[string]bool{}
	add := func(l string) {
		if !seen[l] {
			seen[l] = true
			out = append(out, l)
		}
	}
	if subtitlePlainLangRe.MatchString(original) {
		b := original
		if i := strings.Index(b, "-"); i >= 0 {
			b = b[:i]
		}
		// "-orig" first: yt-dlp aborts the remaining tracks on the first error, and YouTube answers
		// 429 for auto-translated tracks while the original ASR track downloads fine.
		add(b + "-orig")
		add(original)
		add(b)
		return out
	}
	for _, p := range prefs {
		if subtitlePlainLangRe.MatchString(p) {
			add(p + "-orig")
		}
	}
	for _, p := range prefs {
		if subtitlePlainLangRe.MatchString(p) {
			add(p)
		}
	}
	if len(out) == 0 {
		return []string{"en-orig", "en"}
	}
	return out
}

func readSubtitleFile(path string) ([]byte, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > maxSubtitleFileBytes {
		return nil, errors.New("subtitle file is not a regular file or is too large")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxSubtitleFileBytes+1))
	if err == nil && len(data) > maxSubtitleFileBytes {
		err = errors.New("subtitle file is too large")
	}
	return data, err
}

// classifyYtDlpStderr maps the yt-dlp messages that decide the TubeWatch retry policy; nil means a
// transient or unknown failure.
func classifyYtDlpStderr(stderr string) error {
	s := strings.ToLower(stderr)
	has := func(parts ...string) bool {
		for _, p := range parts {
			if strings.Contains(s, p) {
				return true
			}
		}
		return false
	}
	switch {
	case has("premieres in", "premiere will begin", "live event will begin", "is_upcoming", "recording is not available"):
		return ErrYouTubeUpcoming
	case has("private video", "video unavailable", "members-only", "join this channel", "has been removed", "confirm your age", "not available in your country"):
		return ErrYouTubeUnavailable
	}
	return nil
}
