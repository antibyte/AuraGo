// Package qbwords lists the QB words that WasBas rejects in QB files (Part 0
// §4.10). The parser checks statement words at the start of a statement; sema
// checks names in expressions before it creates an implicit variable. Every
// entry carries its diagnostic code and the text of the code's {feature}
// argument.
package qbwords

import "strings"

// Word is one rejected QB word: its diagnostic code ("WB4101" ...) and the
// {feature} text of the message. WB4107 has no {feature}; its Feature is only
// informational.
type Word struct{ Code, Feature string }

// The codes of §4.10: hardware is WB4101 (DOS memory and ports), dos WB4103
// (DOS services and devices), events WB4104 (event trapping), deffn WB4107
// (multi-line DEF FN), printer WB4108, and later WB4001 for the P4c words that
// P4b rejects (CR-A14).
const (
	hardware = "WB4101"
	files    = "WB4102"
	dos      = "WB4103"
	events   = "WB4104"
	screen   = "WB4105"
	deffn    = "WB4107"
	printer  = "WB4108"
	later    = "WB4001"
)

// statements holds the statement keys (C.5): lower case, a name keeps its
// suffix, two words are joined by one space, and a trailing "(" means that the
// word is followed by a "(" token.
var statements = map[string]Word{}

// names holds the names that sema rejects in expressions, keyed like statements.
var names = map[string]Word{}

func init() {
	add(statements, hardware, "POKE", "OUT", "WAIT", "BLOAD", "BSAVE", "DEF SEG", "INTERRUPT", "INTERRUPTX",
		"CALL ABSOLUTE", "CALL INTERRUPT", "CALL INTERRUPTX")
	add(names, hardware, "PEEK", "INP", "VARPTR", "VARPTR$", "VARSEG", "SADD", "SETMEM")

	add(statements, dos, "CHAIN", "RUN", "SHELL", "ENVIRON", "CLEAR", "FILES", "CHDIR", "MKDIR", "RMDIR", "NAME",
		"TRON", "TROFF", "IOCTL", "VIEW PRINT", "KEY", "DATE$", "TIME$", "PEN", "STRIG")
	statements["$include"] = Word{dos, "'$INCLUDE"}
	add(names, dos, "ENVIRON$", "COMMAND$", "FRE", "ERDEV", "ERDEV$", "IOCTL$", "CSRLIN", "POS", "STICK",
		"DATE$", "TIME$", "PEN", "STRIG")

	add(statements, events, "ON KEY", "ON TIMER", "ON PLAY", "ON STRIG", "ON COM", "ON PEN", "ON UEVENT")
	for _, w := range []string{"TIMER", "PLAY", "STRIG"} {
		add(statements, events, w+" ON", w+" OFF", w+" STOP")
	}
	statements["key("] = Word{events, "KEY(n)"}
	statements["com("] = Word{events, "COM(n)"}
	statements["strig("] = Word{events, "STRIG(n)"}

	add(statements, deffn, "EXIT DEF", "END DEF")

	add(statements, printer, "LPRINT", "LPRINT USING", "WIDTH LPRINT")
	add(names, printer, "LPOS")

	// The graphics forms of P4c that WasBas does not support (WB4105).
	add(statements, screen, "VIEW", "WINDOW", "PCOPY", "PALETTE USING")
	statements["get("] = Word{screen, "GET (graphics)"}
	statements["put("] = Word{screen, "PUT (graphics)"}
	add(names, screen, "PMAP")

	// The file forms of P4c that WasBas does not support (WB4102); OPEN, CLOSE
	// and KILL are parser statements (P4c J2).
	add(statements, files, "GET", "PUT", "FIELD", "LSET", "RSET", "SEEK", "LOCK", "UNLOCK")
	// SOUND and PLAY are parsed by parser/qb_sound.go (P4c H1). The PLAY(n)
	// function stays out of P4 (Part 0 section 1), so sema rejects the name.
	names["play"] = Word{later, "PLAY(n)"}
	// "GET#1" lexes as the name GET with the suffix '#'; so do the other file
	// words. CLOSE# and WRITE# are parser statements.
	for _, w := range []string{"GET", "PUT", "FIELD", "SEEK", "LOCK", "UNLOCK"} {
		statements[strings.ToLower(w)+"#"] = Word{files, w + " #"}
	}
	add(names, files, "LOC", "MKI$", "MKL$", "MKS$", "MKD$", "CVI", "CVL", "CVS", "CVD")
}

// add enters each feature under its lower-case spelling.
func add(m map[string]Word, code string, features ...string) {
	for _, f := range features {
		m[strings.ToLower(f)] = Word{code, f}
	}
}

// Statement returns the entry of a statement key (C.5), matched case-insensitively.
func Statement(key string) (Word, bool) {
	w, ok := statements[strings.ToLower(key)]
	return w, ok
}

// Name returns the entry of a name used in an expression ("csrlin", "peek",
// "date$"), matched case-insensitively. Sema calls it before it creates an
// implicit variable (B2).
func Name(key string) (Word, bool) {
	w, ok := names[strings.ToLower(key)]
	return w, ok
}

// Statements returns the QB statement words that WasBas supports (§4.1), lower
// case and in §4.1 order, for manual.ExpectedNames. P4c appends its words.
func Statements() []string {
	out := []string{"resume", "error", "defint", "deflng", "defsng", "defdbl", "defstr", "def", "declare",
		"common", "swap", "mid$", "write", "system", "key"}
	out = append(out, "sound", "play")
	out = append(out, "screen", "pset", "preset", "circle", "paint", "draw", "palette") // P4c F2
	out = append(out, "wait")
	out = append(out, "open", "close", "kill")
	return out
}
