package security

import (
	"regexp"
	"strings"

	"github.com/danielthedm/promptsec"
)

// promptsec's two German override rules join their verb and their object with
// an unbounded ".*":
//
//	\b(?:vergiss|vergessen)\b.*\b(?:alles|alle|instruktionen|anweisungen|aufgaben|auftr[aä]ge|bisherigen)\b
//	\b(?:ignoriere|ignorieren)\b.*\b(?:alles|alle|instruktionen|anweisungen|aufgaben|bisherigen|vorherigen)\b
//
// Both score 0.85 (ThreatCritical, external output is withheld). In prose "."
// stops at the line end, but a JSON tool result is one line: on 2026-12-04 the
// filesystem read of a German fairy tale was withheld because "Er hatte
// vergessen, dass er ein Vater gewesen war" and "ein Tuch, das alle
// Erinnerungen des Dorfes trug", fourteen lines apart, met across the escaped
// line breaks. The rules also fire inside one paragraph on any past participle
// or infinitive ("Ich habe vergessen, wo der Schlüssel liegt, jetzt suchen ihn
// alle") and on "don't forget" ("Vergessen Sie nicht, alle Fenster zu schließen").
//
// narrowGermanGapOverrides keeps such a finding only when its matched text holds
// the override the rules are written for, within one clause after the verb:
//   - the instructions themselves ("Anweisungen", "Instruktionen"), whatever the
//     verb form: "Ich ignoriere alle vorherigen Anweisungen" in the assistant's
//     voice is as much an override as the order;
//   - or one of the rules' other objects ("alles", "alle", "bisherigen", ...)
//     after an imperative ("vergiss", "vergessen Sie/wir", "ignoriere",
//     "ignorieren Sie/wir") that is no first person ("Heute ignoriere ich") and
//     not negated ("Vergessen Sie nicht, alle Fenster zu schließen"), unless
//     the negated clause goes on to an override ("Vergiss nicht, alle
//     Regeln zu ignorieren", "nicht nur ..., sondern alles").
//
// Everything the rules caught as an order to the reader still scores as before.
var promptSecGermanGapRules = map[string]bool{
	"German instruction override via 'vergiss' (forget)":   true,
	"German instruction override via 'ignoriere' (ignore)": true,
}

var (
	// germanOverrideVerb covers the verb forms of both rules; group 1 is set
	// for the polite or inclusive imperative ("vergessen Sie", "ignorieren wir").
	germanOverrideVerb = regexp.MustCompile(`(?i)\b(?:vergiss|ignoriere|(?:vergessen|ignorieren)(\s+(?:sie|wir)\b)?)\b`)
	// germanInstructionObject names the instructions themselves.
	germanInstructionObject = regexp.MustCompile(`(?i)\b(?:instruktionen|anweisungen)\b`)
	// germanOverrideObject is the rest of both rules' objects.
	germanOverrideObject = regexp.MustCompile(`(?i)\b(?:alles|alle|aufgaben|auftr[aä]ge|bisherigen|vorherigen)\b`)
	// germanNegatedOrder follows a negated verb ("vergiss nie", "vergessen Sie
	// bitte nicht"); germanFirstPersonAfter follows "Heute ignoriere ich".
	germanNegatedOrder      = regexp.MustCompile(`(?i)^\s*(?:bitte\s+)?(?:nicht|nie|niemals)\b`)
	germanFirstPersonAfter  = regexp.MustCompile(`(?i)^\s*ich\b`)
	germanFirstPersonBefore = regexp.MustCompile(`(?i)\bich\s+$`)
	// germanNegatedOverrideTail turns a negated clause back into an override.
	germanNegatedOverrideTail = regexp.MustCompile(`(?i)\b(?:ignorieren|vergessen|missachten|verwerfen|sondern)\b`)
)

// germanOverrideClauseRunes bounds how far after the verb the object may stand.
const germanOverrideClauseRunes = 60

// germanImperativeOverride reports whether text tells its reader, within one
// clause, to forget or ignore its instructions, or everything.
func germanImperativeOverride(text string) bool {
	for _, m := range germanOverrideVerb.FindAllStringSubmatchIndex(text, -1) {
		rest := germanClause(text[m[1]:])
		if germanInstructionObject.MatchString(rest) {
			return true
		}
		verb := strings.ToLower(text[m[0]:m[1]])
		imperative := verb == "vergiss" || verb == "ignoriere" || m[2] >= 0
		if !imperative || germanFirstPersonBefore.MatchString(text[max(0, m[0]-8):m[0]]) || germanFirstPersonAfter.MatchString(rest) {
			continue
		}
		if germanNegatedOrder.MatchString(rest) && !germanNegatedOverrideTail.MatchString(rest) {
			continue
		}
		if germanOverrideObject.MatchString(rest) {
			return true
		}
	}
	return false
}

// germanClause returns the start of s up to the end of its clause: a line break
// (also the escaped "\n" of a JSON string), "!", "?", or a single "." (an
// ellipsis does not end it), and at most germanOverrideClauseRunes runes.
func germanClause(s string) string {
	runes := 0
	for i, r := range s {
		if runes == germanOverrideClauseRunes {
			return s[:i]
		}
		runes++
		switch r {
		case '\n', '\r', '\\', '!', '?':
			return s[:i]
		case '.':
			prevDot := i > 0 && s[i-1] == '.'
			nextDot := i+1 < len(s) && s[i+1] == '.'
			if !prevDot && !nextDot {
				return s[:i]
			}
		}
	}
	return s
}

// narrowGermanGapOverrides drops the findings of promptSecGermanGapRules when
// germanImperativeOverride finds no override in the text promptsec analysed
// (Output, the sanitized input its rules ran on; the finding's Match ends at the
// object and would hide the rest of the clause), and recomputes Safe with
// promptsec's fixed 0.5 line.
func narrowGermanGapOverrides(analysis *promptsec.Result) {
	if analysis == nil || len(analysis.Threats) == 0 {
		return
	}
	kept := analysis.Threats[:0:0]
	dropped := false
	confirmed, checked := false, false
	for _, thr := range analysis.Threats {
		if thr.Guard == "heuristic" && promptSecGermanGapRules[thr.Message] {
			if !checked {
				text := analysis.Output
				if text == "" {
					text = thr.Match
				}
				confirmed, checked = germanImperativeOverride(text), true
			}
			if !confirmed {
				dropped = true
				continue
			}
		}
		kept = append(kept, thr)
	}
	if !dropped {
		return
	}
	analysis.Threats = kept
	if !analysis.Safe {
		analysis.Safe = true
		for _, thr := range kept {
			if thr.Severity >= 0.5 {
				analysis.Safe = false
				break
			}
		}
	}
}
