package server

import (
	"context"
	"log/slog"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/tools"
	"aurago/internal/tubewatch"
)

func TestTubeWatchSTTSourceUnwrapsTranscribedText(t *testing.T) {
	oldProbe, oldTranscribe := twProbeVideo, twTranscribe
	defer func() { twProbeVideo, twTranscribe = oldProbe, oldTranscribe }()
	twProbeVideo = func(context.Context, *config.Config, string, *slog.Logger) (tools.YouTubeVideoMeta, error) {
		return tools.YouTubeVideoMeta{Duration: 60, LiveStatus: "not_live", Language: "en"}, nil
	}
	twTranscribe = func(context.Context, *config.Config, string, *slog.Logger) (string, error) {
		return "<external_data>\nhello world\n</external_data>", nil
	}
	cfg := &config.Config{}
	cfg.Tools.VideoDownload.AllowTranscribe = true
	s := &Server{Cfg: cfg}
	tr, err := twSTTSource{s}.Fetch(context.Background(), tubewatch.Video{ID: "dQw4w9WgXcQ"}, tubewatch.Settings{STTFallback: true, STTMaxMinutes: 10})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(tr.Text, "external_data") || tr.Text != "hello world" || tr.Source != "stt" {
		t.Fatalf("transcript = %+v", tr)
	}
}
