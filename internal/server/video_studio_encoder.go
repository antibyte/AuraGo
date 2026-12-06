package server

import (
	"context"
	"fmt"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"

	"aurago/internal/config"
	"aurago/internal/videostudio"
)

// The encoder test takes up to a few seconds per candidate; reuse the result until the configuration changes,
// ten minutes pass, or a render had to fall back to software.
var videoStudioEncoderCache struct {
	mu      sync.Mutex
	key     string
	gen     uint64
	status  videostudio.EncoderStatus
	checked time.Time
}

var videoStudioEncoderFlight singleflight.Group

func videoStudioEncoder(ctx context.Context, cfg *config.Config) videostudio.EncoderStatus {
	if ctx == nil {
		ctx = context.Background()
	}
	key := cfg.VideoStudio.FFmpegPath + "\x00" + cfg.VideoStudio.HardwareEncoding + "\x00" + cfg.VideoStudio.HardwareDevice
	videoStudioEncoderCache.mu.Lock()
	if videoStudioEncoderCache.key == key && time.Since(videoStudioEncoderCache.checked) < 10*time.Minute {
		cached := videoStudioEncoderCache.status
		videoStudioEncoderCache.mu.Unlock()
		return cached
	}
	gen := videoStudioEncoderCache.gen
	videoStudioEncoderCache.mu.Unlock()

	if ctx.Err() != nil {
		return videostudio.SelectEncoder(ctx, cfg.VideoStudio.FFmpegPath, cfg.VideoStudio.HardwareEncoding, cfg.VideoStudio.HardwareDevice)
	}

	flightKey := fmt.Sprintf("%d\x00%s", gen, key)
	result, _, _ := videoStudioEncoderFlight.Do(flightKey, func() (interface{}, error) {
		videoStudioEncoderCache.mu.Lock()
		if videoStudioEncoderCache.gen == gen && videoStudioEncoderCache.key == key && time.Since(videoStudioEncoderCache.checked) < 10*time.Minute {
			cached := videoStudioEncoderCache.status
			videoStudioEncoderCache.mu.Unlock()
			return cached, nil
		}
		videoStudioEncoderCache.mu.Unlock()

		probeCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
		defer cancel()
		status := videostudio.SelectEncoder(probeCtx, cfg.VideoStudio.FFmpegPath, cfg.VideoStudio.HardwareEncoding, cfg.VideoStudio.HardwareDevice)
		if ctx.Err() == nil && probeCtx.Err() == nil {
			videoStudioEncoderCache.mu.Lock()
			if videoStudioEncoderCache.gen == gen {
				videoStudioEncoderCache.key, videoStudioEncoderCache.status, videoStudioEncoderCache.checked = key, status, time.Now()
			}
			videoStudioEncoderCache.mu.Unlock()
		}
		return status, nil
	})
	return result.(videostudio.EncoderStatus)
}

// invalidateVideoStudioEncoder makes the next request test the encoders again.
func invalidateVideoStudioEncoder() {
	videoStudioEncoderCache.mu.Lock()
	videoStudioEncoderCache.gen++
	videoStudioEncoderCache.checked = time.Time{}
	videoStudioEncoderCache.mu.Unlock()
}

func resetVideoStudioEncoderCache() {
	videoStudioEncoderCache.mu.Lock()
	videoStudioEncoderCache.gen++
	videoStudioEncoderCache.key, videoStudioEncoderCache.status, videoStudioEncoderCache.checked = "", videostudio.EncoderStatus{}, time.Time{}
	videoStudioEncoderCache.mu.Unlock()
}
