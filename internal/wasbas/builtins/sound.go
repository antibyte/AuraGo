package builtins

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
