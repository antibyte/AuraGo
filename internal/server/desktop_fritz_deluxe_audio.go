package server

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"aurago/internal/mediabins"
)

type deluxeAudioTrack struct {
	Disposition struct {
		Default      int
		Visual       int `json:"visual_impaired"`
		Descriptions int
		Hearing      int `json:"hearing_impaired"`
		Comment      int
	}
	Tags struct {
		Language string
		Title    string
	}
}

var deluxeDescription = regexp.MustCompile(`(?i)\b(AD|Audiodeskription|Audio[- ]?Description|Hörfilm|described video)\b`)

func (t deluxeAudioTrack) priority() int {
	// Role takes precedence over language and the broadcaster's default.
	d := t.Disposition
	score := 0
	switch {
	case d.Visual != 0 || d.Descriptions != 0 || deluxeDescription.MatchString(t.Tags.Title):
		score = -30
	case d.Comment != 0:
		score = -20
	case d.Hearing != 0:
		score = -10
	}
	lang, _, _ := strings.Cut(strings.ToLower(t.Tags.Language), "-")
	switch lang {
	case "deu", "ger", "de":
		score += 2
	}
	if d.Default != 0 {
		score++
	}
	return score
}

// The probe and the HLS muxer must see the exact same transport stream.
// Even audio ordinals can change when a tuner reopens a station.
func deluxeMainAudio(data []byte) int {
	var probe struct{ Streams []deluxeAudioTrack }
	if json.Unmarshal(data, &probe) != nil || len(probe.Streams) == 0 {
		return 0
	}
	best, score := 0, probe.Streams[0].priority()
	for i := 1; i < len(probe.Streams); i++ {
		if next := probe.Streams[i].priority(); next > score {
			best, score = i, next
		}
	}
	return best
}

func deluxeProbePath(ffmpeg string) string {
	candidates := []string{"ffprobe"}
	if filepath.IsAbs(ffmpeg) {
		candidates = append([]string{filepath.Join(filepath.Dir(ffmpeg), "ffprobe")}, candidates...)
	}
	probe, _ := mediabins.Resolve("", candidates)
	return probe
}

func deluxeProbeAudio(ctx context.Context, probe string, prefix []byte) int {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, probe, "-v", "error", "-probesize", "32768", "-analyzeduration", "1",
		"-select_streams", "a", "-show_entries", "stream_disposition=default,visual_impaired,descriptions,hearing_impaired,comment:stream_tags=language,title",
		"-of", "json", "-protocol_whitelist", "pipe", "-f", "mpegts", "-i", "pipe:0")
	cmd.Stdin = bytes.NewReader(prefix)
	out, err := cmd.StdoutPipe()
	if err != nil {
		return 0
	}
	if cmd.Start() != nil {
		return 0
	}
	data, err := io.ReadAll(io.LimitReader(out, 64<<10))
	_ = out.Close()
	if cmd.Wait() != nil || err != nil {
		return 0
	}
	return deluxeMainAudio(data)
}

// Keep one RTSP connection. A stream copy normalizes the packet order and
// preserves the DVB audio descriptors. Peek at its header without consuming
// any bytes needed by the decoder. Only the last process encodes media.
// Return false only for launch errors, distinct from an early stream exit.
func deluxeRunTV(ctx context.Context, bin string, input []string, dir string, convert bool) bool {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	base := []string{"-nostdin", "-loglevel", "error"}
	var source io.Reader
	audio := 0
	if probe := deluxeProbePath(bin); probe != "" {
		args := append(base, input...)
		args = append(args, "-map", "0:v:0", "-map", "0:a?", "-c", "copy", "-muxdelay", "0", "-f", "mpegts", "pipe:1")
		relay := exec.CommandContext(ctx, bin, args...)
		relay.Dir = dir
		out, err := relay.StdoutPipe()
		if err != nil || relay.Start() != nil {
			return false
		}
		defer func() {
			cancel()
			_ = relay.Wait()
		}()
		reader := bufio.NewReaderSize(out, 32<<10)
		prefix, _ := reader.Peek(reader.Size())
		if len(prefix) == 0 || ctx.Err() != nil {
			return true
		}
		audio = deluxeProbeAudio(ctx, probe, prefix)
		source = reader
		input = []string{"-protocol_whitelist", "pipe", "-f", "mpegts", "-analyzeduration", "1000000", "-i", "pipe:0"}
	}
	args := append(base, input...)
	args = append(args, deluxeHLSArgs(convert, audio)...)
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = dir
	cmd.Stdin = source
	if cmd.Start() != nil {
		return false
	}
	_ = cmd.Wait()
	return true
}
