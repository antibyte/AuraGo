package videostudio

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSpeechGraph(t *testing.T) {
	pieces := []SpeechPiece{{Pause: 350 * time.Millisecond}, {Pause: 800 * time.Millisecond}, {Pause: time.Second}}
	want := "[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,apad=pad_len=16800[vo0];" +
		"[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,apad=pad_len=38400[vo1];" +
		"[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[vo2];" +
		"[vo0][vo1][vo2]concat=n=3:v=0:a=1[vo_out]"
	if got := speechGraph(pieces); got != want {
		t.Fatalf("speechGraph =\n%s\nwant\n%s", got, want)
	}

	dir := t.TempDir()
	inputs := []string{filepath.Join(dir, "vo_000.wav"), filepath.Join(dir, "vo_001.mp3")}
	bare := strings.Join(speechArgs(inputs, true, filepath.Join(dir, "g.txt"), filepath.Join(dir, "o.m4a"), 1<<20), " ")
	for _, want := range []string{"-f wav -i vo_000.wav", "-f mp3 -i vo_001.mp3"} {
		if !strings.Contains(bare, want) {
			t.Errorf("bare args lack %q: %s", want, bare)
		}
	}
	full := strings.Join(speechArgs(inputs, false, filepath.Join(dir, "g.txt"), filepath.Join(dir, "o.m4a"), 1<<20), " ")
	for _, input := range inputs {
		if !strings.Contains(full, "-i "+input) {
			t.Errorf("absolute args lack %q: %s", input, full)
		}
	}

	// AssembleSpeech refuses before it needs FFmpeg.
	write := func(path string) string {
		if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		return path
	}
	output := filepath.Join(dir, "out.m4a")
	many := make([]SpeechPiece, MaxSpeechPieces+1)
	if err := AssembleSpeech(context.Background(), SpeechOptions{Dir: dir, Pieces: many, Output: output}); err == nil {
		t.Error("201 pieces were accepted")
	}
	other := SpeechPiece{Path: write(filepath.Join(dir, "other.wav"))}
	if err := AssembleSpeech(context.Background(), SpeechOptions{Dir: dir, Pieces: []SpeechPiece{other}, Output: output}); err == nil {
		t.Error("a piece with a foreign name was accepted")
	}
	elsewhere := SpeechPiece{Path: write(filepath.Join(t.TempDir(), "vo_000.wav"))}
	if err := AssembleSpeech(context.Background(), SpeechOptions{Dir: dir, Pieces: []SpeechPiece{elsewhere}, Output: output}); err == nil {
		t.Error("a piece in another directory was accepted")
	}
}
