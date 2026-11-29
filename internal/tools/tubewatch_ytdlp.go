package tools

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"aurago/internal/config"
)

// YtDlpChannelID prints the channel ID of one video through the configured yt-dlp runner (native or Docker,
// same slot as video_download). TubeWatch uses it when oEmbed names no channel.
func YtDlpChannelID(ctx context.Context, cfg *config.Config, videoURL string, logger *slog.Logger) (string, error) {
	if cfg == nil || !cfg.Tools.VideoDownload.Enabled {
		return "", errors.New("video_download is disabled")
	}
	if err := validateVideoDownloadURL(videoURL); err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	stdout, stderr, err := runYtDlp(ctx, cfg, []string{"--skip-download", "--no-playlist", "--no-warnings", "--print", "channel_id", videoURL}, logger)
	if err != nil {
		return "", errors.New(commandErrMessage(err, stderr))
	}
	return strings.TrimSpace(stdout), nil
}
