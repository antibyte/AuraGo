package speech

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// referenceFile is internal/wasbas/testdata/speech/reference.json, written by scripts/wasbas/speech-reference.mjs.
type referenceFile struct {
	Engine struct {
		File   string `json:"file"`
		SHA256 string `json:"sha256"`
	} `json:"engine"`
	Model struct {
		SHA256 string `json:"sha256"`
	} `json:"model"`
	Cases []referenceCase `json:"cases"`
}

type referenceCase struct {
	Name         string `json:"name"`
	Voice        string `json:"voice"`
	Lang         string `json:"lang"`
	Text         string `json:"text"`
	Chunks       int    `json:"chunks"`
	Samples      int    `json:"samples"`
	PCMSHA256    string `json:"pcm_sha256"`
	Levels       int    `json:"levels"`
	LevelsSHA256 string `json:"levels_sha256"`
	Samples16    int    `json:"samples16"`
	PCM16SHA256  string `json:"pcm16_sha256"`
}

// floatSHA is the SHA-256 of the little-endian float32 bytes, as f32sha of speech-reference.mjs computes it.
func floatSHA(v []float32) string {
	b := make([]byte, 4*len(v))
	for i, f := range v {
		binary.LittleEndian.PutUint32(b[i*4:], math.Float32bits(f))
	}
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func fileSHA(t *testing.T, path string) string {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(h.Sum(nil))
}

// TestSpeechReference proves that the plain module gives under wazero the same samples, levels and 16 kHz copy as in
// Node for every reference case. WASBAS_SPEECH_DIR names a Phonon bundle folder (model/, voices/).
func TestSpeechReference(t *testing.T) {
	dir := os.Getenv("WASBAS_SPEECH_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SPEECH_DIR to a Phonon bundle folder")
	}
	if !Supported() {
		t.Skip("the wazero compiler does not run on this platform")
	}
	raw, err := os.ReadFile(filepath.Join("..", "testdata", "speech", "reference.json"))
	if err != nil {
		t.Fatal(err)
	}
	var ref referenceFile
	if err := json.Unmarshal(raw, &ref); err != nil {
		t.Fatal(err)
	}
	wasm, err := os.ReadFile(filepath.Join(vendorDir, "wasbas-speech.wasm"))
	if err != nil {
		t.Fatal(err)
	}
	if sum := sha256.Sum256(wasm); hex.EncodeToString(sum[:]) != ref.Engine.SHA256 {
		t.Fatal("reference.json was written for another engine build; run node scripts/wasbas/speech-reference.mjs --write")
	}
	modelPath := filepath.Join(dir, "model", "model.q8.gguf")
	if got := fileSHA(t, modelPath); got != ref.Model.SHA256 {
		t.Fatalf("model %s has SHA-256 %s; the reference was written with %s", modelPath, got, ref.Model.SHA256)
	}
	tok, err := os.ReadFile(filepath.Join(dir, "model", "tokenizer.json"))
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := os.ReadFile(filepath.Join(dir, "model", "config.json"))
	if err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(modelPath)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	e, err := New(ctx, wasm)
	if err != nil {
		t.Fatal(err)
	}
	defer e.Close()
	if err := e.Load(ctx, f, st.Size(), tok, cfg); err != nil {
		t.Fatal(err)
	}
	voices := map[string]int32{}
	limitsChecked := false
	for _, c := range ref.Cases {
		v, ok := voices[c.Voice]
		if !ok {
			b, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(c.Voice)))
			if err != nil {
				t.Fatal(err)
			}
			if v, err = e.AddVoice(ctx, b); err != nil {
				t.Fatal(err)
			}
			voices[c.Voice] = v
		}
		if !limitsChecked {
			limitsChecked = true
			if _, err := e.Synthesize(ctx, v, c.Lang, strings.Repeat("a", MaxTextUnits+1)); err == nil {
				t.Error("a text of 2001 units was accepted")
			}
			if _, err := e.Synthesize(ctx, v, c.Lang, ""); err == nil {
				t.Error("an empty text was accepted")
			}
			gone, cancel := context.WithCancel(ctx)
			cancel()
			if _, err := e.Synthesize(gone, v, c.Lang, c.Text); !errors.Is(err, context.Canceled) {
				t.Errorf("cancelled context: %v", err)
			}
		}
		s, err := e.Synthesize(ctx, v, c.Lang, c.Text)
		if err != nil {
			t.Fatalf("%s: %v", c.Name, err)
		}
		got := referenceCase{Name: c.Name, Voice: c.Voice, Lang: c.Lang, Text: c.Text, Chunks: s.Chunks,
			Samples: len(s.PCM24), PCMSHA256: floatSHA(s.PCM24), Levels: len(s.Levels), LevelsSHA256: floatSHA(s.Levels),
			Samples16: len(s.PCM16), PCM16SHA256: floatSHA(s.PCM16)}
		if got != c {
			t.Errorf("%s:\n got %+v\nwant %+v", c.Name, got, c)
		}
	}
}
