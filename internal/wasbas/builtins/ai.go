package builtins

import "strings"

// IsAI reports whether any overload of b targets the AI import module.
func IsAI(b *Builtin) bool {
	for _, o := range b.Overloads {
		if strings.HasPrefix(o.Target, "wb_ai.") {
			return true
		}
	}
	return false
}

// aiBuiltins are the Phase 7 AI readiness builtins (host rows 336-339). The
// job rows are reached through the ai prelude module, not through builtins.
// They use the existing "host" category, since the category set has no "ai".
func aiBuiltins() []*Builtin {
	live := func(b *Builtin, de string) *Builtin {
		b.Phase, b.DocDE = 7, de
		return b
	}
	return []*Builtin{
		live(suspending(fn("AiWait", "host", "Waits until the AI models this program needs are loaded. Returns False when one is not available.", nil,
			ov(BindHost, "wb_ai.ready_wait", tB))),
			"Wartet, bis die KI-Modelle geladen sind, die dieses Programm braucht. Gibt False zurück, wenn eines nicht verfügbar ist."),
		live(fn("AiReady", "host", "True when every AI model this program needs is loaded.", nil,
			ov(BindHost, "wb_ai.ready", tB)),
			"True, wenn alle KI-Modelle geladen sind, die dieses Programm braucht."),
		live(fn("AiProgress", "host", "Loading progress of the needed AI models, from 0 to 1.", nil,
			ov(BindHost, "wb_ai.progress", tD)),
			"Ladefortschritt der benötigten KI-Modelle, von 0 bis 1."),
		live(sub("AiContext", "host", "Sets facts that later Understand and Extract calls get, such as the date. An empty text removes them.", nil,
			hostErr("wb_ai.context", arg("text", tStr))),
			"Legt Fakten fest, die spätere Aufrufe von Understand und Extract bekommen, etwa das Datum. Ein leerer Text entfernt sie."),
	}
}
