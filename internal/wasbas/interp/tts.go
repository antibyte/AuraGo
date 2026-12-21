package interp

import (
	"context"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// Speech is the engine behind the wb_tts rows (the on-device narrator). Options.Speech nil means no speech model:
// the readiness rows report not ready, there are no voices, and Narrate and SpeechSound raise error 95. The creator
// of a Speech closes it; Run does not. The rows read only the nil path until the engine rows exist (stage 4).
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

// ttsTextMax is the longest text of Narrate and SpeechSound in UTF-16 units (spec section 3).
const ttsTextMax = 2000

// ttsLanguages are the language arguments the rows accept, matched exactly; "" means the language of the voice.
var ttsLanguages = map[string]bool{"": true, "en": true, "fr": true, "de": true, "es": true, "pt": true}

// ttsCall performs one wb_tts row and reports false for any other import. The rows are never recorded in the
// command log: they carry the program's text. Without a speech model narrate returns its error number, sound raises
// it at its statement, and every query returns its default.
func (it *interp) ttsCall(h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry < host.IdxTtsNarrate || h.Registry > host.IdxTtsVoiceLanguage {
		return nil, false
	}
	switch h.Registry {
	case host.IdxTtsNarrate:
		return resI32(ttsCheck(args)), true
	case host.IdxTtsSound:
		return it.stmtValue(0, ttsCheck(args), args), true
	case host.IdxTtsLevel, host.IdxTtsProgress:
		return []any{float64(0)}, true
	case host.IdxTtsVoiceName, host.IdxTtsVoiceLanguage:
		return []any{it.newStr(nil)}, true
	case host.IdxTtsStop:
		return nil, true
	}
	return resI32(0), true // narrating, ready_wait, ready, voices
}

// ttsCheck checks the text (1 to 2000 UTF-16 units) and the language (error 5), then the speech model (95).
func ttsCheck(args []any) int32 {
	n := len(args[0].(*strObj).u)
	if n < 1 || n > ttsTextMax || !ttsLanguages[argStr(args, 2)] {
		return 5
	}
	return 95
}
