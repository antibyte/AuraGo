package builtins

import "strings"

// IsSpeech reports whether any overload of b targets the speech output module wb_tts (the narrator).
func IsSpeech(b *Builtin) bool {
	for _, o := range b.Overloads {
		if strings.HasPrefix(o.Target, "wb_tts.") {
			return true
		}
	}
	return false
}

// ttsBuiltins are the Phase 7 narrator builtins over the wb_tts rows (host rows 351-361), one per row in row order.
func ttsBuiltins() []*Builtin {
	live := func(b *Builtin, de string) *Builtin {
		b.Phase, b.DocDE = 7, de
		return b
	}
	text, voice, language := arg("text", tStr), optArgS("voice", ""), optArgS("language", "")
	return []*Builtin{
		live(sub("Narrate", "sound", "Queues text for the speech model on the device and returns at once. voice is a name, a language code or \"\" for the first voice.", nil,
			hostErr("wb_tts.narrate", text, voice, language)),
			"Reiht Text für das Sprachmodell auf dem Gerät ein und kehrt sofort zurück. voice ist ein Name, ein Sprachcode oder \"\" für die erste Stimme."),
		live(fn("Narrating", "sound", "True while narration is queued or heard.", nil,
			ov(BindHost, "wb_tts.narrating", tB)),
			"True, solange eine Ansage wartet oder zu hören ist."),
		live(fn("NarrationLevel", "sound", "Level of the narration heard now, from 0 to 1.", nil,
			ov(BindHost, "wb_tts.level", tD)),
			"Pegel der gerade hörbaren Ansage, von 0 bis 1."),
		live(sub("StopNarrating", "sound", "Stops the narration now and clears the queue.", nil,
			ov(BindHost, "wb_tts.stop", tV)),
			"Beendet die Ansage sofort und leert die Warteschlange."),
		live(suspending(fn("SpeechSound", "sound", "Synthesizes the whole text into a new sound and returns its handle. Waits until the sound is ready.", nil,
			withStmt(ov(BindHost, "wb_tts.sound", tI, text, voice, language)))),
			"Erzeugt aus dem ganzen Text einen neuen Klang und gibt sein Handle zurück. Wartet, bis der Klang fertig ist."),
		live(suspending(fn("NarratorWait", "sound", "Waits until the speech model and its voices are loaded. Returns False when speech is not available.", nil,
			ov(BindHost, "wb_tts.ready_wait", tB))),
			"Wartet, bis das Sprachmodell und seine Stimmen geladen sind. Gibt False zurück, wenn Sprache nicht verfügbar ist."),
		live(fn("NarratorReady", "sound", "True when the speech model and its voices are loaded.", nil,
			ov(BindHost, "wb_tts.ready", tB)),
			"True, wenn das Sprachmodell und seine Stimmen geladen sind."),
		live(fn("NarratorProgress", "sound", "Loading progress of the speech model, from 0 to 1.", nil,
			ov(BindHost, "wb_tts.progress", tD)),
			"Ladefortschritt des Sprachmodells, von 0 bis 1."),
		live(fn("NarratorVoices", "sound", "Number of voices this run can use.", nil,
			ov(BindHost, "wb_tts.voices", tI)),
			"Anzahl der Stimmen, die dieser Lauf nutzen kann."),
		live(fn("NarratorVoice", "sound", "Name of the voice at a zero-based index, or an empty string.", nil,
			ov(BindHost, "wb_tts.voice_name", tStr, arg("index", tI))),
			"Name der Stimme an einem nullbasierten Index oder ein leerer Text."),
		live(fn("NarratorLanguage", "sound", "Language code of the voice at a zero-based index, or an empty string.", nil,
			ov(BindHost, "wb_tts.voice_language", tStr, arg("index", tI))),
			"Sprachcode der Stimme an einem nullbasierten Index oder ein leerer Text."),
	}
}
