package tools

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestYtDlpSubtitleArgsAreSubtitlesOnly(t *testing.T) {
	url := "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
	args := buildYtDlpSubtitleArgs(url, videoDownloadContainerDir, "run1", []string{".*-orig", "de", "bad lang;rm", "en"})
	joined := strings.Join(args, " ")
	for _, want := range []string{"--skip-download", "--no-simulate", "--write-subs", "--write-auto-subs",
		"--sub-langs .*-orig,de,en", "--sub-format vtt", "--ignore-no-formats-error", "--sleep-subtitles 1",
		"--cache-dir /downloads/.yt-dlp-cache", "-o /downloads/.tubewatch/run1/%(id)s.%(ext)s"} {
		if !strings.Contains(joined, want) {
			t.Fatalf("missing %q in %v", want, args)
		}
	}
	if args[len(args)-1] != url {
		t.Fatalf("URL must be the last argument: %v", args)
	}
	for i, a := range args {
		if a == "-f" || a == "-x" || strings.Contains(a, "bad lang") {
			t.Fatalf("unexpected argument %q in %v", a, args)
		}
		if a == "--print" && args[i+1] != ytDlpMetaTemplate {
			t.Fatalf("--print template = %q", args[i+1])
		}
	}
}

func TestYouTubeSubtitleHelpers(t *testing.T) {
	meta, ok := parseYtDlpMeta("[youtube] x\nTWMETA\tdQw4w9WgXcQ\t212.5\tnot_live\tde\n")
	if !ok || meta.Duration != 212 || meta.LiveStatus != "not_live" || meta.Language != "de" {
		t.Fatalf("meta = %+v ok=%v", meta, ok)
	}
	meta, ok = parseYtDlpMeta("TWMETA\tdQw4w9WgXcQ\tNA\tis_upcoming\tNA")
	if !ok || meta.Duration != 0 || meta.LiveStatus != "is_upcoming" || meta.Language != "" {
		t.Fatalf("NA meta = %+v ok=%v", meta, ok)
	}
	files := map[string]string{"en": "a", "de-orig": "b", "fr": "c"}
	if got := pickSubtitleLanguage(files, "fr", []string{".*-orig", "en"}); got != "fr" {
		t.Fatalf("original language: %q", got)
	}
	if got := pickSubtitleLanguage(files, "", nil); got != "de-orig" {
		t.Fatalf("fallback orig track: %q", got)
	}
	if got := pickSubtitleLanguage(map[string]string{"es": "x", "en": "y"}, "", []string{"de", "en"}); got != "en" {
		t.Fatalf("preference: %q", got)
	}
	dubbed := map[string]string{"ar-orig": "a", "de-orig": "b", "en-orig": "c", "ja-orig": "d", "de": "e"}
	prefs := subtitleRequestLangs("en-US", nil)
	if got := pickSubtitleLanguage(dubbed, "en-US", prefs); got != "en-orig" {
		t.Fatalf("dubbed video: %q", got)
	}
	dubbed["en"] = "f"
	if got := pickSubtitleLanguage(dubbed, "en-US", prefs); got != "en" {
		t.Fatalf("dubbed video with en: %q", got)
	}
	if got := pickSubtitleLanguage(map[string]string{"de": "a", "en": "b", "en-orig": "c"}, "", []string{"de", "de-orig", "en", "en-orig"}); got != "en-orig" {
		t.Fatalf("unknown original: %q", got)
	}
	if got := pickSubtitleLanguage(map[string]string{"de": "a", "en": "b", "en-orig": "c"}, "", []string{"de-orig", "en-orig", "de", "en"}); got != "en-orig" {
		t.Fatalf("unknown original, orig first: %q", got)
	}
	for _, c := range []struct {
		orig  string
		prefs []string
		want  string
	}{
		{"en-US", []string{"de", "en"}, "en-orig en-US en"},
		{"en", nil, "en-orig en"},
		{"pt-PT", nil, "pt-orig pt-PT pt"},
		{"", []string{"de", "en"}, "de-orig en-orig de en"},
		{"", []string{"-all", "x;y", ".*-orig"}, "en-orig en"},
		{"bad;lang", []string{"de"}, "de-orig de"},
	} {
		if got := strings.Join(subtitleRequestLangs(c.orig, c.prefs), " "); got != c.want {
			t.Fatalf("subtitleRequestLangs(%q, %v) = %q, want %q", c.orig, c.prefs, got, c.want)
		}
	}
	if !errors.Is(classifyYtDlpStderr("ERROR: [youtube] x: Premieres in 3 hours"), ErrYouTubeUpcoming) {
		t.Fatal("premiere not classified as upcoming")
	}
	if !errors.Is(classifyYtDlpStderr("ERROR: [youtube] x: Private video. Sign in"), ErrYouTubeUnavailable) {
		t.Fatal("private video not classified as unavailable")
	}
	if classifyYtDlpStderr("ERROR: HTTP Error 500") != nil {
		t.Fatal("transient error classified")
	}
	dir := t.TempDir()
	for _, name := range []string{"dQw4w9WgXcQ.de-orig.vtt", "dQw4w9WgXcQ.en.vtt", "dQw4w9WgXcQ.info.json", "other12345A.en.vtt"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("WEBVTT\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if got := listSubtitleFiles(dir, "dQw4w9WgXcQ"); len(got) != 2 || got["de-orig"] == "" || got["en"] == "" {
		t.Fatalf("listSubtitleFiles = %v", got)
	}
}

func TestYtDlpSubtitleLanguageRejectsLeadingDash(t *testing.T) {
	args := buildYtDlpSubtitleArgs("https://www.youtube.com/watch?v=dQw4w9WgXcQ", videoDownloadContainerDir, "run1", []string{"-all", "--exec", "-", "de"})
	joined := strings.Join(args, " ")
	if !strings.Contains(joined, "--sub-langs de ") {
		t.Fatalf("only de must remain: %v", args)
	}
	for _, bad := range []string{"-all", "--exec"} {
		if strings.Contains(joined, bad) {
			t.Fatalf("%q reached yt-dlp: %v", bad, args)
		}
	}
}
