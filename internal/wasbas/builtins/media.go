package builtins

import "strings"

// IsDevice reports whether any overload of b targets the microphone or the
// camera import modules.
func IsDevice(b *Builtin) bool {
	for _, o := range b.Overloads {
		if strings.HasPrefix(o.Target, "wb_mic.") || strings.HasPrefix(o.Target, "wb_cam.") {
			return true
		}
	}
	return false
}

// mediaBuiltins are the Phase 7 microphone and camera builtins (host rows
// 320-335).
func mediaBuiltins() []*Builtin {
	live := func(b *Builtin, de string) *Builtin {
		b.Phase, b.DocDE = 7, de
		return b
	}
	susp := func(b *Builtin, de string) *Builtin {
		b = suspending(b)
		return live(b, de)
	}
	return []*Builtin{
		susp(fn("MicRequest", "sound", "Asks for the microphone through the consent bar and returns True when it is on. Returns False without a microphone or after the user declined in this run.", nil,
			ov(BindHost, "wb_mic.request", tB)),
			"Fragt über die Zustimmungsleiste nach dem Mikrofon und gibt True zurück, wenn es an ist. Gibt False zurück, wenn kein Mikrofon da ist oder der Nutzer in diesem Lauf abgelehnt hat."),
		live(fn("MicOn", "sound", "True while the microphone delivers sound.", nil,
			ov(BindHost, "wb_mic.state", tB)),
			"True, solange das Mikrofon Ton liefert."),
		live(sub("MicOff", "sound", "Turns the microphone off for this run.", nil,
			ov(BindHost, "wb_mic.off", tV)),
			"Schaltet das Mikrofon für diesen Lauf aus."),
		susp(fn("MicRecord", "sound", "Records the next 0.1 to 30 seconds and returns them as a sound. Returns 0 when the microphone is off.", nil,
			withStmt(ov(BindHost, "wb_mic.record", tI, arg("seconds", tD)))),
			"Nimmt die nächsten 0,1 bis 30 Sekunden auf und gibt sie als Sound zurück. Gibt 0 zurück, wenn das Mikrofon aus ist."),
		live(sub("MicStart", "sound", "Marks the start of a free recording that MicStop ends.", nil,
			ov(BindHost, "wb_mic.start", tV)),
			"Markiert den Anfang einer freien Aufnahme, die MicStop beendet."),
		live(fn("MicStop", "sound", "Returns the sound from the MicStart mark to now (at most the last 30 seconds), or 0 without a mark.", nil,
			ov(BindHost, "wb_mic.stop", tI)),
			"Gibt den Sound von der MicStart-Marke bis jetzt zurück (höchstens die letzten 30 Sekunden), oder 0 ohne Marke."),
		live(fn("MicUtterance", "sound", "Returns the next finished utterance as a sound, or 0. Never waits.", nil,
			ov(BindHost, "wb_mic.utterance", tI)),
			"Gibt die nächste fertige Äußerung als Sound zurück, oder 0. Wartet nie."),
		susp(fn("CamRequest", "graphics", "Asks for the camera through the consent bar. Frames fit into width by height. True when it is on.", nil,
			withStmt(ov(BindHost, "wb_cam.request", tB, optArg("width", tI, 640), optArg("height", tI, 480)))),
			"Fragt über die Zustimmungsleiste nach der Kamera. Bilder passen in Breite mal Höhe. True, wenn sie an ist."),
		live(fn("CamOn", "graphics", "True while camera frames arrive.", nil,
			ov(BindHost, "wb_cam.state", tB)),
			"True, solange Kamerabilder ankommen."),
		live(sub("CamOff", "graphics", "Turns the camera off for this run.", nil,
			ov(BindHost, "wb_cam.off", tV)),
			"Schaltet die Kamera für diesen Lauf aus."),
		live(fn("CamImage", "graphics", "The live camera image. Same handle for the whole run; black 640 by 480 until the first frame.", nil,
			withStmt(ov(BindHost, "wb_cam.image", tI))),
			"Das Live-Kamerabild. Derselbe Handle für den ganzen Lauf; schwarz 640 mal 480 bis zum ersten Bild."),
		live(fn("CamFrame", "graphics", "The number of camera frames received so far.", nil,
			ov(BindHost, "wb_cam.frame", tI)),
			"Die Zahl der bisher empfangenen Kamerabilder."),
		live(fn("CamSnapshot", "graphics", "A new image with a copy of the current camera frame.", nil,
			withStmt(ov(BindHost, "wb_cam.snapshot", tI))),
			"Ein neues Bild mit einer Kopie des aktuellen Kamerabilds."),
		live(fn("CamWidth", "graphics", "Width of the live camera image.", nil,
			ov(BindHost, "wb_cam.width", tI)),
			"Breite des Live-Kamerabilds."),
		live(fn("CamHeight", "graphics", "Height of the live camera image.", nil,
			ov(BindHost, "wb_cam.height", tI)),
			"Höhe des Live-Kamerabilds."),
	}
}
