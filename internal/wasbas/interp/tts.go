package interp

import (
	"context"
	"errors"
	"strings"
	"time"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// Speech is the engine behind the wb_tts rows (the on-device narrator). Options.Speech nil means no speech model:
// the readiness rows report not ready, there are no voices, and Narrate and SpeechSound raise error 95. The creator
// of a Speech closes it; Run does not. The wazero provider is internal/wasbas/speech.Provider.
type Speech interface {
	// Voices lists the voices of the run in catalogue order.
	Voices() []SpeechVoice
	// Synthesize speaks text with the voice at index voice and returns 24 kHz and 16 kHz mono PCM.
	Synthesize(ctx context.Context, voice int, language, text string) (pcm24, pcm16 []float32, err error)
	// Close frees the engine.
	Close()
}

// SpeechVoice is one voice of a Speech engine: its name and its language code (en fr de es pt).
type SpeechVoice struct {
	Name     string
	Language string
}

// SpeechError is an error of Speech.Synthesize with the runtime error it raises: 5 for a text the engine cannot
// speak, 96 for a voice that cannot be used, 95 otherwise. Final marks a 95 after which the engine gives no more
// speech in this run (model or engine unusable, slot busy, three aborts in a row); the readiness rows then report
// not available. Any other error raises 95.
type SpeechError struct {
	Code   int
	Detail string
	Final  bool
}

func (e *SpeechError) Error() string { return e.Detail }

const (
	// ttsTextMax is the longest text of Narrate and SpeechSound in UTF-16 units (spec section 3).
	ttsTextMax = 2000
	// ttsSoundMax is the most 24 kHz samples one SpeechSound may give (120 s); more raises 5.
	ttsSoundMax = 120 * 24000
	// ttsRunBudget is the default of Options.SpeechBudget, the synthesis time of a run (spec 4.9).
	ttsRunBudget = 150 * time.Second
)

// ttsLanguages are the language arguments the rows accept, matched exactly; "" means the language of the voice.
var ttsLanguages = map[string]bool{"": true, "en": true, "fr": true, "de": true, "es": true, "pt": true}

// ttsState is the speech state of a run.
type ttsState struct {
	spent  time.Duration // synthesis time used so far (ttsTimed)
	down   bool          // speech became unavailable: budget used up or a final provider error
	voices []SpeechVoice // the provider's list, read once
}

func (it *interp) tts() *ttsState {
	if it.ttsSt == nil {
		it.ttsSt = &ttsState{}
	}
	return it.ttsSt
}

// ttsCall performs one wb_tts row and reports false for any other import. The rows are never recorded in the
// command log: they carry the program's text. Narrate checks its arguments and its voice but makes no audio (a
// headless run hears nothing), so Narrating stays False and the level 0. SpeechSound synthesizes through the
// provider and returns a sound with 16 kHz samples. Without a provider every query returns its default.
func (it *interp) ttsCall(h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry < host.IdxTtsNarrate || h.Registry > host.IdxTtsVoiceLanguage {
		return nil, false
	}
	switch h.Registry {
	case host.IdxTtsNarrate:
		_, _, rc := it.ttsResolve(args)
		return resI32(rc), true
	case host.IdxTtsSound:
		v, rc := it.ttsSound(args)
		return it.stmtValue(v, rc, args), true
	case host.IdxTtsLevel:
		return []any{float64(0)}, true
	case host.IdxTtsProgress:
		if it.ttsReady() {
			return []any{float64(1)}, true
		}
		return []any{float64(0)}, true
	case host.IdxTtsReadyWait, host.IdxTtsReady:
		return []any{boolI32(it.ttsReady())}, true
	case host.IdxTtsVoices:
		return resI32(int32(len(it.ttsVoices()))), true
	case host.IdxTtsVoiceName, host.IdxTtsVoiceLanguage:
		vs, i := it.ttsVoices(), argI32(args, 0)
		if i < 0 || int(i) >= len(vs) {
			return []any{it.newStr(nil)}, true
		}
		s := vs[i].Name
		if h.Registry == host.IdxTtsVoiceLanguage {
			s = vs[i].Language
		}
		return []any{it.newStr(host.UTF16(s))}, true
	case host.IdxTtsStop:
		return nil, true
	}
	return resI32(0), true // narrating
}

// ttsReady reports that the run has a speech provider and speech has not become unavailable.
func (it *interp) ttsReady() bool { return it.opts.Speech != nil && !it.tts().down }

// ttsVoices is the run's voice list: the provider's, read once; none while speech is not available.
func (it *interp) ttsVoices() []SpeechVoice {
	if !it.ttsReady() {
		return nil
	}
	s := it.tts()
	if s.voices == nil {
		s.voices = append([]SpeechVoice{}, it.opts.Speech.Voices()...)
	}
	return s.voices
}

// ttsResolve checks a Narrate or SpeechSound call in the order of spec section 3: the text and the language (5),
// the speech model (95), the voice (96). The voice is a name of the run's list (any case), a language code (its
// first voice) or "" (the first voice). It returns the voice index and the language to speak; "" becomes the
// voice's own language.
func (it *interp) ttsResolve(args []any) (int, string, int32) {
	n, lang := len(argU16(args, 0)), argStr(args, 2)
	if n < 1 || n > ttsTextMax || !ttsLanguages[lang] {
		return 0, "", 5
	}
	if !it.ttsReady() {
		return 0, "", 95
	}
	vs, name := it.ttsVoices(), argStr(args, 1)
	at := -1
	for i, v := range vs {
		if strings.EqualFold(v.Name, name) {
			at = i
			break
		}
	}
	for i := 0; at < 0 && i < len(vs); i++ {
		if name == "" || vs[i].Language == name {
			at = i
		}
	}
	if at < 0 {
		return 0, "", 96
	}
	if lang == "" {
		lang = vs[at].Language
	}
	return at, lang, 0
}

// ttsSound performs SpeechSound: it returns the handle of the new sound or the error to raise. The 16 kHz samples
// count against the heap limit.
func (it *interp) ttsSound(args []any) (int32, int32) {
	voice, lang, rc := it.ttsResolve(args)
	if rc != 0 {
		return 0, rc
	}
	text := argStr(args, 0)
	var pcm24, pcm16 []float32
	err := it.ttsTimed(func(ctx context.Context) error {
		var err error
		pcm24, pcm16, err = it.opts.Speech.Synthesize(ctx, voice, lang, text)
		return err
	})
	if err != nil {
		var se *SpeechError
		if !errors.As(err, &se) {
			return 0, 95
		}
		if se.Final {
			it.tts().down = true
		}
		if se.Code == 5 || se.Code == 96 {
			return 0, int32(se.Code)
		}
		return 0, 95
	}
	if len(pcm16) < 1 || len(pcm24) > ttsSoundMax {
		return 0, 5
	}
	it.alloc(4 * int64(len(pcm16)))
	return it.mc.Media.AddPCMSound(pcm16), 0
}

// ttsTimed runs one Synthesize under the speech budget (Options.SpeechBudget, 150 s by default), as aiTimed does
// for the AI rows. The call gets a context that ends with the run and with the budget left. Its duration counts
// against the budget and is added to the run deadline, so the program's own Timeout does not count it. A used-up
// budget makes speech unavailable for the rest of the run.
func (it *interp) ttsTimed(fn func(ctx context.Context) error) error {
	s := it.tts()
	budget := it.opts.SpeechBudget
	if budget <= 0 {
		budget = ttsRunBudget
	}
	left := budget - s.spent
	if left <= 0 {
		s.down = true
		return &SpeechError{Code: 95, Detail: "time limit", Final: true}
	}
	parent := it.ctx
	if parent == nil {
		parent = context.Background()
	}
	ctx, cancel := context.WithTimeout(parent, left)
	start := time.Now()
	err := fn(ctx)
	d := time.Since(start)
	cancel()
	s.spent += d
	it.deadline = it.deadline.Add(d)
	if s.spent >= budget {
		s.down = true
	}
	return err
}
