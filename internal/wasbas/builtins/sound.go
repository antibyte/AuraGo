package builtins

func liveBuiltins() []*Builtin {
	live := func(b *Builtin, de string) *Builtin {
		b.Phase, b.DocDE = 7, de
		return b
	}
	band := optArg("band", tI, 0)
	return []*Builtin{
		live(sub("LoopSound", "sound", "Repeats a loaded sound until StopSound, FreeSound or program exit. Uses PlaySound volume, pan and pitch.", nil,
			hostErr("wb_snd.loop_sound", arg("snd", tI), optArgF("volume", tD, 1), optArgF("pan", tD, 0), optArgF("pitch", tD, 1))),
			"Wiederholt einen Klang bis StopSound, FreeSound oder Programmende. Lautstärke, Panorama und Tonhöhe wie bei PlaySound."),
		live(fn("SoundLevel", "sound", "Output level from 0 to 1. Band 0 measures RMS, 1 bass, 2 mids and 3 treble.", nil,
			ov(BindHost, "wb_snd.sound_level", tD, band)), "Ausgabepegel von 0 bis 1. Band 0 misst den Effektivwert, 1 Bässe, 2 Mitten und 3 Höhen."),
		live(fn("MicLevel", "sound", "Microphone level by band as for SoundLevel. Returns -1 until you enable the microphone in the toolbar.", nil,
			ov(BindHost, "wb_snd.mic_level", tD, band)), "Mikrofonpegel je Band wie bei SoundLevel. Liefert −1, bis Du das Mikrofon in der Werkzeugleiste einschaltest."),
		live(fn("SIMDActive", "graphics", "True if the compiler emitted SIMD instructions for a loop in this module.", nil,
			ov(BindHost, "wb_gfx.simd_active", tB)), "Wahr, wenn der Compiler für eine Schleife in diesem Modul SIMD-Befehle erzeugt hat."),
	}
}

func soundBuiltins() []*Builtin {
	snd := arg("snd", tI)
	return []*Builtin{
		suspending(fn("LoadSound", "sound", "Loads a sound from the project's assets folder and returns its handle.", nil,
			withStmt(ov(BindHost, "wb_snd.load_sound", tI, arg("path", tStr))))),
		p3(sub("PlaySound", "sound", "Plays a sound with volume (0-4), pan (-1 to 1) and pitch (0.25-4).", nil,
			hostErr("wb_snd.play_sound", snd, optArgF("volume", tD, 1), optArgF("pan", tD, 0), optArgF("pitch", tD, 1)))),
		p3(sub("StopSound", "sound", "Stops every voice of a sound.", nil,
			hostErr("wb_snd.stop_sound", snd))),
		p3(sub("FreeSound", "sound", "Stops a sound and frees it; its handle becomes invalid.", nil,
			hostErr("wb_snd.free_sound", snd))),
		p3(sub("Sound", "sound", "Queues a tone of freq Hz for ms milliseconds; wave 0 square, 1 triangle, 2 sine, 3 sawtooth; freq 0 rests.", nil,
			hostErr("wb_snd.tone", arg("freq", tD), arg("ms", tI), optArg("wave", tI, 0)))),
		p3(sub("Beep", "sound", "Queues a short beep (800 Hz, 250 ms).", nil,
			ov(BindHost, "wb_snd.beep", tV))),
	}
}
