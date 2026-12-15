package localasr

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"io"
	"os/exec"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/mediabins"
	"aurago/internal/onnxrt"
)

var errAudio = errors.New("invalid_audio")
var errDecoder = errors.New("ffmpeg_unavailable")

// Transcribe accepts encoded audio from all STT ingress paths. Neither worker
// receives URLs or file names from the caller. Only the transcript leaves here.
func (m *Manager) Transcribe(parent context.Context, c config.LocalASRConfig, ffmpeg string, audio []byte) (string, error) {
	if m == nil || !c.Enabled {
		return "", ErrDisabled
	}
	if err := c.Validate(); err != nil {
		return "", err
	}
	if len(audio) == 0 || len(audio) > 100<<20 {
		return "", errAudio
	}
	ctx, cancel := context.WithTimeout(parent, 10*time.Minute)
	defer cancel()
	stop := context.AfterFunc(m.ctx, cancel)
	defer stop()
	if err := m.lock(ctx); err != nil {
		return "", err
	}
	defer m.unlock()
	m.mu.Lock()
	active := c == m.cfg && m.ctx.Err() == nil
	m.mu.Unlock()
	if !active {
		return "", ErrDisabled
	}
	if err := m.ensure(ctx, c, false); err != nil {
		return "", err
	}
	defer func() {
		if m.worker != nil {
			m.idle(c)
		}
	}()
	var text []string
	consume := func(pcm []byte) error {
		result, err := m.worker.exchange(ctx, pcm, c.Language)
		if err != nil {
			m.unload()
			return err
		}
		if result != "" {
			text = append(text, result)
		}
		return nil
	}
	if err := decodeAudio(ctx, ffmpeg, audio, consume); err != nil {
		return "", err
	}
	if len(text) == 0 {
		return "", errors.New("no_speech")
	}
	return strings.Join(text, " "), nil
}

func decodeAudio(ctx context.Context, ffmpeg string, data []byte, consume func([]byte) error) error {
	// Canonical mono PCM as emitted by the browser recorder and SIP.
	if len(data) >= 44 && string(data[:4]) == "RIFF" && string(data[8:16]) == "WAVEfmt " &&
		binary.LittleEndian.Uint32(data[16:]) == 16 && binary.LittleEndian.Uint32(data[20:]) == 0x10001 &&
		binary.LittleEndian.Uint32(data[24:]) == sampleRate && binary.LittleEndian.Uint16(data[34:]) == 16 &&
		string(data[36:40]) == "data" && int(binary.LittleEndian.Uint32(data[40:])) == len(data)-44 {
		return readFrames(bytes.NewReader(data[44:]), consume)
	}
	path, err := mediabins.Resolve(ffmpeg, []string{"ffmpeg"})
	if err != nil {
		return errDecoder
	}
	cmd := exec.CommandContext(ctx, path, "-nostdin", "-v", "error", "-protocol_whitelist", "pipe", "-i", "pipe:0", "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1")
	onnxrt.ConfigureWorkerCommand(cmd)
	cmd.Stdin = bytes.NewReader(data)
	out, err := cmd.StdoutPipe()
	if err != nil {
		return errDecoder
	}
	if err := cmd.Start(); err != nil {
		return errDecoder
	}
	err = readFrames(out, consume)
	if err != nil {
		cmd.Process.Kill()
	}
	waitErr := cmd.Wait()
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil {
		return err
	}
	if waitErr != nil {
		return errAudio
	}
	return nil
}

func readFrames(r io.Reader, consume func([]byte) error) error {
	buf := make([]byte, maxFrame)
	for i := 0; ; i++ {
		n, err := io.ReadFull(r, buf)
		if err == io.EOF && i > 0 {
			return nil
		}
		if i >= 120 || n == 0 || n%2 != 0 || err != nil && err != io.ErrUnexpectedEOF {
			return errAudio
		}
		if e := consume(buf[:n]); e != nil {
			return e
		}
		if err == io.ErrUnexpectedEOF {
			return nil
		}
	}
}
