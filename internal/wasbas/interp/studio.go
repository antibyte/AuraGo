package interp

import (
	"strings"

	"aurago/internal/wasbas/host"
)

// Headless programs validate the same controls and use silent sound handles.
// They never enumerate local voices, decode media or access MIDI hardware.
func (it *interp) studioCall(md *host.Media, idx int, args []any) []any {
	i := func(n int) int32 { return argI32(args, n) }
	d := func(n int) float64 { return argF64(args, n) }
	key := func(n int) string { return strings.ToLower(strings.TrimSpace(argStr(args, n))) }
	channel := func() bool { return i(0) >= 1 && i(0) <= 16 }
	check := func(ok bool) []any {
		if !ok {
			return resI32(5)
		}
		return resI32(0)
	}
	switch idx {
	case host.IdxSynthPatch:
		return check(channel() && studioChoice(key(1), "sine triangle saw square noise piano epiano organ pluck bell mallet bass lead brass strings pad choir flute glass kick snare hat clap tom cymbal"))
	case host.IdxSynthEnvelope:
		return check(channel() && studioMS(i(1)) && studioMS(i(2)) && studioRange(d(3), 0, 1) && studioMS(i(4)))
	case host.IdxSynthFilter:
		return check(channel() && studioChoice(key(1), "off lowpass highpass bandpass notch allpass") && studioRange(d(2), 20, 20000) && studioRange(d(3), 0.01, 30))
	case host.IdxSynthEffect:
		return check(i(0) >= 0 && i(0) <= 16 && studioChoice(key(1), "reverb delay chorus flanger phaser tremolo autopan drive crush ring lowpass highpass") && studioRange(d(2), 0, 1) && studioRange(d(3), 0, 20000))
	case host.IdxSynthNote:
		return check(channel() && studioRange(d(1), 0, 127) && i(2) >= 0 && i(2) <= 60000 && studioRange(d(3), 0, 1) && studioRange(d(4), -1, 1) && studioMS(i(5)))
	case host.IdxSynthStop:
		return check(i(0) >= 0 && i(0) <= 16 && (d(1) == -1 || studioRange(d(1), 0, 127)))
	case host.IdxMidiMessage:
		return check(i(0) >= 128 && i(0) < 240 && i(1) >= 0 && i(1) < 128 && i(2) >= 0 && i(2) < 128)
	case host.IdxLoadMidi, host.IdxLoadMod, host.IdxLoadBfxr:
		v, rc := md.LoadSound(argStr(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxBfxr:
		if !studioChoice(key(0), "coin jump powerup laser boom hurt select drop spark bounce warp chime") {
			return it.stmtValue(0, 5, args)
		}
		return resI32(md.NewSound())
	case host.IdxModRow, host.IdxModOrder:
		return resI32(-1)
	case host.IdxSoundPosition:
		return []any{float64(0)}
	case host.IdxSoundDuration:
		return []any{md.SoundSeconds(i(0))}
	case host.IdxSpeak:
		return check(len(argU16(args, 0)) <= 2048 && len(argU16(args, 1)) <= 128 && studioRange(d(2), 0.1, 10) && studioRange(d(3), 0, 2) && studioRange(d(4), 0, 1))
	case host.IdxSpeaking, host.IdxSoundPlaying:
		return resI32(0)
	case host.IdxSpeechVoice:
		return []any{it.newStr(nil)}
	case host.IdxStopSpeech:
		return nil
	}
	panic("unhandled studio import")
}

func studioRange(value, min, max float64) bool { return value >= min && value <= max }
func studioMS(ms int32) bool                   { return ms >= 0 && ms <= 10000 }
func studioChoice(value, choices string) bool {
	return value != "" && !strings.Contains(value, " ") && strings.Contains(" "+choices+" ", " "+value+" ")
}
