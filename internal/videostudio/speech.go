package videostudio

import (
	"context"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Voiceover speech assembly (server job kind voiceover): synthesized pieces joined with silent pauses in one FFmpeg run.
const (
	// MaxSpeechPieces bounds the inputs of one run. Each piece is one input named bare inside the staging directory, so 200
	// stay far below the Windows command-line limit (32767 characters).
	MaxSpeechPieces  = 200
	SpeechSampleRate = 48000
	SpeechBitrate    = "160k"
	maxSpeechPause   = 5 * time.Second
)

// speechPieceName is a staged piece: vo_<3 digits>.<wav|mp3>. The extension names the demuxer FFmpeg is forced to use;
// the server picks it from the sniffed bytes, never from a provider's claim.
var speechPieceName = regexp.MustCompile(`^vo_[0-9]{3}\.(wav|mp3)$`)

// SpeechPiece is one synthesized audio file and the silence after it (ignored on the last piece).
type SpeechPiece struct {
	Path  string
	Pause time.Duration
}

// SpeechOptions describes one assembly. Dir is the private staging directory that holds every piece and the output.
type SpeechOptions struct {
	FFmpegPath     string
	Dir            string
	Pieces         []SpeechPiece
	Output         string // new file in Dir; AAC in an MP4 (.m4a) container
	MaxOutputBytes int64
}

// AssembleSpeech resamples every piece to 48 kHz mono, pads it with its pause (apad pad_len, in samples), concatenates the
// pieces and encodes AAC-LC at 160 kb/s, all in one FFmpeg run in Dir.
func AssembleSpeech(ctx context.Context, opts SpeechOptions) error {
	if len(opts.Pieces) == 0 {
		return fmt.Errorf("speech has no pieces")
	}
	if len(opts.Pieces) > MaxSpeechPieces {
		return fmt.Errorf("speech has %d pieces; at most %d are allowed", len(opts.Pieces), MaxSpeechPieces)
	}
	dir, err := filepath.Abs(opts.Dir)
	if err != nil {
		return fmt.Errorf("resolve speech directory: %w", err)
	}
	if info, err := os.Stat(dir); err != nil || !info.IsDir() {
		return fmt.Errorf("speech directory does not exist")
	}
	output, err := validateNewOutput(opts.Output, "")
	if err != nil {
		return err
	}
	if filepath.Dir(output) != dir {
		return fmt.Errorf("speech output must be in the speech directory")
	}
	inputs := make([]string, len(opts.Pieces))
	for i, piece := range opts.Pieces {
		path, err := ensureRegularLocalFile(piece.Path)
		if err != nil {
			return fmt.Errorf("open speech piece %d: %w", i, err)
		}
		if filepath.Dir(path) != dir || !speechPieceName.MatchString(filepath.Base(path)) {
			return fmt.Errorf("speech piece %d is not a staged vo_NNN.wav or vo_NNN.mp3 file", i)
		}
		if piece.Pause < 0 || piece.Pause > maxSpeechPause {
			return fmt.Errorf("speech piece %d has a pause outside 0..5 s", i)
		}
		inputs[i] = path
	}
	ffmpeg, err := resolveBinary(opts.FFmpegPath, "ffmpeg")
	if err != nil {
		return err
	}
	graphPath, err := writeGraph(dir, speechGraph(opts.Pieces))
	if err != nil {
		return err
	}
	defer os.Remove(graphPath)
	maxOutput := opts.MaxOutputBytes
	if maxOutput <= 0 {
		maxOutput = defaultMaxRenderOutputBytes
	}
	_, bare := ffmpegWorkDir(dir)
	if err := runFFmpegIn(ctx, dir, ffmpeg, speechArgs(inputs, bare, graphPath, output, maxOutput), 0, nil, inputs, output); err != nil {
		return fmt.Errorf("assemble speech: %w", err)
	}
	// -fs is not exact; the size decides, as for renders.
	if info, err := os.Stat(output); err == nil && info.Size() >= maxOutput {
		_ = os.Remove(output)
		return fmt.Errorf("%w of %d bytes", ErrOutputLimit, maxOutput)
	}
	return ensureOutputSize(output, maxOutput)
}

// speechGraph pads every piece but the last with its pause and concatenates them into [vo_out].
func speechGraph(pieces []SpeechPiece) string {
	var graph strings.Builder
	for i, piece := range pieces {
		fmt.Fprintf(&graph, "[%d:a]aresample=%d,aformat=sample_fmts=fltp:channel_layouts=mono", i, SpeechSampleRate)
		if pad := int64(math.Round(piece.Pause.Seconds() * SpeechSampleRate)); i < len(pieces)-1 && pad > 0 {
			fmt.Fprintf(&graph, ",apad=pad_len=%d", pad)
		}
		fmt.Fprintf(&graph, "[vo%d];", i)
	}
	for i := range pieces {
		fmt.Fprintf(&graph, "[vo%d]", i)
	}
	fmt.Fprintf(&graph, "concat=n=%d:v=0:a=1[vo_out]", len(pieces))
	return graph.String()
}

// speechArgs names the inputs bare when FFmpeg runs in the staging directory (ffmpegWorkDir), else by absolute path.
func speechArgs(inputs []string, bare bool, graphPath, output string, maxOutput int64) []string {
	args := []string{"-hide_banner", "-nostdin", "-loglevel", "error"}
	for _, input := range inputs {
		name := input
		if bare {
			name = filepath.Base(input)
		}
		args = append(args, "-protocol_whitelist", "file", "-f", strings.TrimPrefix(filepath.Ext(input), "."), "-i", name)
	}
	return append(args, "-filter_complex_script", graphPath, "-map", "[vo_out]", "-map_metadata", "-1",
		"-c:a", "aac", "-b:a", SpeechBitrate, "-ar", strconv.Itoa(SpeechSampleRate), "-ac", "1",
		"-movflags", "+faststart", "-fs", strconv.FormatInt(maxOutput, 10), "-progress", "pipe:1", "-nostats", "-f", "mp4", output)
}
