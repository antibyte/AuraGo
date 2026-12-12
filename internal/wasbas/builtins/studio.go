package builtins

// Music, procedural sounds and browser speech share the existing sound category.
func studioBuiltins() []*Builtin {
	list := []*Builtin{
		sub("SynthPatch", "sound", "Selects a voice on channel 1–16 and resets its envelope and filter.", nil,
			hostErr("wb_synth.synth_patch", arg("channel", tI), arg("preset", tStr))),
		sub("SynthEnvelope", "sound", "Sets attack, decay and release in ms and sustain from 0 to 1.", nil,
			hostErr("wb_synth.synth_envelope", arg("channel", tI), arg("attack", tI), arg("decay", tI), arg("sustain", tD), arg("release", tI))),
		sub("SynthFilter", "sound", "Sets the voice filter, cutoff in Hz and resonance (Q).", nil,
			hostErr("wb_synth.synth_filter", arg("channel", tI), arg("kind", tStr), arg("cutoff", tD), optArgF("resonance", tD, 1))),
		sub("SynthEffect", "sound", "Sets an effect on a channel or the master (0). Zero amount bypasses the effect.", nil,
			hostErr("wb_synth.synth_effect", arg("channel", tI), arg("effect", tStr), arg("amount", tD), optArgF("rate", tD, 0))),
		sub("SynthNote", "sound", "Plays a MIDI pitch (60 = middle C) with optional delay in ms. Duration 0 holds the note.", nil,
			hostErr("wb_synth.synth_note", arg("channel", tI), arg("note", tD), optArg("ms", tI, 250), optArgF("velocity", tD, 1), optArgF("pan", tD, 0), optArg("delay", tI, 0))),
		sub("SynthStop", "sound", "Releases a pitch, a channel or all synth notes.", nil,
			hostErr("wb_synth.synth_stop", optArg("channel", tI, 0), optArgF("note", tD, -1))),
		sub("MidiMessage", "sound", "Sends a MIDI channel message to the internal synthesizer.", nil,
			hostErr("wb_synth.midi_message", arg("status", tI), arg("data1", tI), optArg("data2", tI, 0))),
		fn("LoadMidi", "sound", "Loads a Standard MIDI File (0 or 1) as a sound handle.", nil,
			withStmt(ov(BindHost, "wb_midi.load_midi", tI, arg("path", tStr)))),
		fn("LoadMod", "sound", "Loads an Amiga tracker module as a sound handle.", nil,
			withStmt(ov(BindHost, "wb_mod.load_mod", tI, arg("path", tStr)))),
		fn("ModRow", "sound", "Returns the current tracker row or -1 when stopped.", nil,
			ov(BindHost, "wb_mod.mod_row", tI, arg("snd", tI))),
		fn("ModOrder", "sound", "Returns the current order list index or -1 when stopped.", nil,
			ov(BindHost, "wb_mod.mod_order", tI, arg("snd", tI))),
		fn("LoadBfxr", "sound", "Loads an exported Bfxr patch as a sound handle.", nil,
			withStmt(ov(BindHost, "wb_bfxr.load_bfxr", tI, arg("path", tStr)))),
		fn("Bfxr", "sound", "Creates a reusable arcade effect from a preset name.", nil,
			withStmt(ov(BindHost, "wb_bfxr.bfxr", tI, arg("preset", tStr)))),
		fn("SoundPlaying", "sound", "True while a voice of this sound is playing.", nil,
			ov(BindHost, "wb_snd.sound_playing", tB, arg("snd", tI))),
		fn("SoundPosition", "sound", "Playback position of the newest voice in seconds, or 0.", nil,
			ov(BindHost, "wb_snd.sound_position", tD, arg("snd", tI))),
		fn("SoundDuration", "sound", "Returns the length of the sound at normal speed in seconds.", nil,
			ov(BindHost, "wb_snd.sound_duration", tD, arg("snd", tI))),
		sub("Speak", "sound", "Queues speech with a local browser voice by language or name.", nil,
			hostErr("wb_speech.speak", arg("text", tStr), optArgS("voice", ""), optArgF("rate", tD, 1), optArgF("pitch", tD, 1), optArgF("volume", tD, 1))),
		fn("Speaking", "sound", "True while a spoken line is queued or playing.", nil,
			ov(BindHost, "wb_speech.speaking", tB)),
		sub("StopSpeech", "sound", "Stops speech and clears the queue.", nil,
			ov(BindHost, "wb_speech.stop_speech", tV)),
		fn("SpeechVoice", "sound", "Returns a local voice name by zero-based index or an empty string.", nil,
			ov(BindHost, "wb_speech.speech_voice", tStr, arg("index", tI))),
	}
	translations := []string{
		"Wählt eine Stimme für Kanal 1–16 und setzt Hüllkurve und Filter zurück.",
		"Setzt Einschwingzeit, Abklingzeit und Ausklang in ms sowie den Haltepegel von 0 bis 1.",
		"Setzt Filtertyp, Grenzfrequenz in Hz und Resonanz (Q).",
		"Setzt einen Effekt auf einem Kanal oder der Summe (0). Stärke 0 deaktiviert den Effekt.",
		"Spielt eine MIDI-Note (60 = mittleres C) mit optionaler Verzögerung in ms. Dauer 0 hält die Note.",
		"Lässt eine Note, einen Kanal oder alle Synthesizerstimmen ausklingen.",
		"Sendet eine MIDI-Kanalnachricht an den internen Synthesizer.",
		"Lädt eine Standard-MIDI-Datei (0 oder 1) als Klang.",
		"Lädt ein Amiga-Tracker-Modul als Klang.",
		"Liefert die aktuelle Tracker-Zeile oder −1 bei gestoppter Wiedergabe.",
		"Liefert die aktuelle Position in der Abspielliste oder −1 bei gestoppter Wiedergabe.",
		"Lädt einen exportierten Bfxr-Klang.",
		"Erstellt einen wiederverwendbaren Arcade-Effekt aus einer Vorlage.",
		"Wahr, solange eine Stimme dieses Klangs spielt.",
		"Position der zuletzt gestarteten Stimme in Sekunden oder 0.",
		"Liefert die Länge des Klangs bei normalem Tempo in Sekunden.",
		"Spricht Text mit einer lokalen Browserstimme nach Sprache oder Name.",
		"Wahr, während Text auf die Ausgabe wartet oder gesprochen wird.",
		"Stoppt die Sprachausgabe und leert die Warteschlange.",
		"Liefert ab Index 0 den Namen einer lokalen Stimme oder eine leere Zeichenfolge.",
	}
	for i, b := range list {
		b.Phase, b.DocDE = 7, translations[i]
		b.Suspends = b.Name == "LoadMidi" || b.Name == "LoadMod" || b.Name == "LoadBfxr"
	}
	return list
}
