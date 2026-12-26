package server

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestFritzDeluxeMainAudio(t *testing.T) {
	for _, tt := range []struct {
		name   string
		tracks string
		want   int
	}{
		{"described first", `{"index":2,"disposition":{"visual_impaired":1,"default":1},"tags":{"language":"deu"}},
			{"index":3,"disposition":{"hearing_impaired":1},"tags":{"language":"deu"}},
			{"index":5,"disposition":{"visual_impaired":0},"tags":{"language":"deu"}}`, 2},
		{"main first", `{"tags":{"language":"deu"}},{"disposition":{"descriptions":1}},
			{"disposition":{"hearing_impaired":1}},{"tags":{"language":"fra"}}`, 0},
		{"language and default", `{"tags":{"language":"fra"},"disposition":{"default":1}},
			{"tags":{"language":"de-DE"}},{"tags":{"language":"ger"},"disposition":{"default":1}}`, 2},
		{"title fallback", `{"tags":{"title":"Deutsch (AD)"}},{"tags":{"title":"Audiodeskription"}},
			{"tags":{"title":"Audio Description"}},{"tags":{"title":"Deutsch"}}`, 3},
		{"default commentary", `{"disposition":{"comment":1,"default":1}},{}`, 1},
		{"only alternate tracks", `{"disposition":{"descriptions":1}},{"disposition":{"hearing_impaired":1}}`, 1},
		{"only described", `{"disposition":{"visual_impaired":1}}`, 0},
		{"no metadata", `{},{}`, 0},
		{"no audio", "", 0},
		{"invalid probe", "{", 0},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got := deluxeMainAudio([]byte(`{"streams":[` + tt.tracks + `]}`))
			if got != tt.want {
				t.Fatalf("audio ordinal %d, want %d", got, tt.want)
			}
		})
	}
	for _, convert := range []bool{false, true} {
		args := strings.Join(deluxeHLSArgs(convert, 2), " ")
		if !strings.HasPrefix(args, "-map 0:v:0 -map 0:a:2? -sn -dn ") || strings.Count(args, "-map") != 2 {
			t.Errorf("unexpected stream mapping %s", args)
		}
	}
}

func TestFritzDeluxeCableAudioHLS(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("FFmpeg unavailable")
	}
	ffprobe, err := exec.LookPath("ffprobe")
	if err != nil {
		t.Skip("FFprobe unavailable")
	}
	dir := t.TempDir()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	run := func(bin string, args ...string) string {
		t.Helper()
		cmd := exec.CommandContext(ctx, bin, args...)
		cmd.Dir = dir
		b, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("%s: %v %s", filepath.Base(bin), err, b)
		}
		return strings.TrimSpace(string(b))
	}
	// The existing fixture is video only. Use three silent tracks with distinct
	// DVB roles and language tags so the output identifies the actual selection.
	src, _ := filepath.Abs("../../ui/testdata/teevee-test.ts")
	input := []string{"-i", filepath.Join(dir, "roles.ts")}
	run(ffmpeg, "-nostdin", "-v", "error", "-i", src, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "1",
		"-map", "0:v:0", "-map", "1:a", "-map", "1:a", "-map", "1:a",
		"-disposition:a:0", "visual_impaired", "-disposition:a:1", "hearing_impaired", "-disposition:a:2", "0",
		"-metadata:s:a:0", "language=deu", "-metadata:s:a:1", "language=mul", "-metadata:s:a:2", "language=ger",
		"-c:v", "copy", "-c:a", "mp2", input[1])
	for _, convert := range []bool{false, true} {
		dest := t.TempDir()
		if !deluxeRunTV(ctx, ffmpeg, input, dest, convert) {
			t.Fatal("could not launch cable pipeline")
		}
		got := run(ffprobe, "-v", "error", "-select_streams", "a", "-show_entries", "stream_tags=language", "-of", "json", "-i", filepath.Join(dest, "seg0.ts"))
		var hls struct{ Streams []deluxeAudioTrack }
		if json.Unmarshal([]byte(got), &hls) != nil || len(hls.Streams) != 1 || hls.Streams[0].Tags.Language != "ger" {
			t.Fatalf("convert %t: expected one main audio track in HLS, got %q", convert, got)
		}
	}
}

func TestFritzDeluxeCableAudioStop(t *testing.T) {
	bin, err := exec.LookPath("ffmpeg")
	if err != nil || deluxeProbePath(bin) == "" {
		t.Skip("FFmpeg and FFprobe required")
	}
	dir := t.TempDir()
	src, _ := filepath.Abs("../../ui/testdata/teevee-test.ts")
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	done := make(chan struct{})
	go func() {
		defer close(done)
		// The three-second fixture has just one keyframe. Force periodic
		// keyframes so HLS can cut a segment without waiting for EOF.
		deluxeRunTV(ctx, bin, []string{"-re", "-stream_loop", "-1", "-i", src}, dir, true)
	}()
	for {
		if _, err := os.Stat(filepath.Join(dir, "index.m3u8")); err == nil {
			break
		}
		select {
		case <-done:
			t.Fatal("cable pipeline exited before playback")
		case <-ctx.Done():
			t.Fatal("cable pipeline never became ready")
		case <-time.After(100 * time.Millisecond):
		}
	}
	cancel()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("cable pipeline did not stop after cancellation")
	}
}
