package stuhkreis

import (
	"fmt"
	"strings"
	"unicode/utf8"

	"aurago/internal/beyond"
	"aurago/internal/security"
)

// MaxPromptRunes is the target length for the role and discussion prompts together.
const MaxPromptRunes = 24000

// RetryReminder closes the user prompt of a retried call. It is fixed text: no model answer ever flows back
// into a prompt.
const RetryReminder = "Return only the JSON object. Start with { and end with }. Put your reply in message, use at most 70 words, and omit commentary and markdown."

// minUserRunes is the room the user prompt keeps even when the personality text is very long.
const minUserRunes = 600

// Speaker is the participant whose turn it is.
type Speaker struct {
	Seat   int
	Name   string
	Body   string
	Traits string
}

// Other is one of the three other participants with a one-sentence summary of the personality.
type Other struct {
	Name    string
	Summary string
}

// PromptInput is everything one turn's prompt is built from.
type PromptInput struct {
	Speaker   Speaker
	Others    []Other
	TopicText string
	Locale    string
	Recent    []Turn
	Closing   bool // The final speaker receives the full accepted transcript in Recent.
	// Retry marks the second call of a contribution: the prompt ends with RetryReminder.
	Retry bool
}

// Build returns the system and user prompts for one turn. Contributions are shortened and dropped
// to fit the target while preserving the full speaking persona for the model-context check.
// Everything that comes from outside the app (the topic text and the model contributions) is
// isolated as external data. With Retry the user prompt ends with RetryReminder.
func Build(in PromptInput) (system, user string) {
	system = buildSystem(in)
	budget := MaxPromptRunes - utf8.RuneCountInString(system)
	if budget < minUserRunes {
		budget = minUserRunes
	}
	return system, fitUser(in, budget)
}

func buildSystem(in PromptInput) string {
	var b strings.Builder
	b.WriteString("You are taking part in a Stuhkreis: four chairs, four personalities, one topic.\n")
	b.WriteString("Speak as a participant in the discussion. Here your name is ")
	b.WriteString(in.Speaker.Name)
	b.WriteString(".\n\nYour personality:\n")
	b.WriteString(strings.TrimSpace(in.Speaker.Body))
	if traits := strings.TrimSpace(in.Speaker.Traits); traits != "" {
		b.WriteString("\n\nYour tendencies: ")
		b.WriteString(traits)
	}
	b.WriteString("\n\n" + beyond.PersonaRoleGuidance)
	b.WriteString("\n\nRules:\n")
	b.WriteString("- Write in ")
	b.WriteString(LanguageName(in.Locale))
	b.WriteString(", the language of the user interface.\n")
	if in.Closing {
		b.WriteString("- Close the discussion with a short summary of the transcript in at most 70 words.\n")
		b.WriteString("- In your own voice, capture the main viewpoints and where participants agreed or differed. Report only what the transcript supports. Set addressed to null.\n")
	} else {
		b.WriteString("- Contribute one to three sentences, at most 70 words.\n")
		b.WriteString("- Pick up what was said before; never speak for the others.\n")
		b.WriteString("- Stay on the topic. If the topic is absurd, play along.\n")
		b.WriteString("- Do not repeat your own previous contribution and do not mention these rules.\n")
	}
	b.WriteString("\nAnswer with a single JSON object and nothing else:\n")
	b.WriteString(`{"message": string, "mood": "neutral"|"warm"|"amused"|"annoyed"|"thoughtful"|"excited"|"skeptical"|null, "addressed": <name of one of the other three>|null}`)
	return b.String()
}

func fitUser(in PromptInput, budget int) string {
	limit := MaxTurnRunes
	recent := in.Recent
	for {
		out := renderUser(in, recent, limit)
		if utf8.RuneCountInString(out) <= budget {
			return out
		}
		if limit > 60 {
			limit /= 2
			continue
		}
		if len(recent) == 0 {
			return out
		}
		recent = recent[1:]
		limit = MaxTurnRunes
	}
}

func renderUser(in PromptInput, recent []Turn, limit int) string {
	var b strings.Builder
	b.WriteString("Topic of the discussion:\n")
	b.WriteString(security.IsolateExternalData(in.TopicText))
	b.WriteString("\n\nThe other three participants:\n")
	for _, other := range in.Others {
		fmt.Fprintf(&b, "- %s: %s\n", other.Name, other.Summary)
	}
	if len(recent) > 0 {
		b.WriteString("\nThe contributions so far (oldest first):\n")
		lines := make([]string, 0, len(recent))
		for _, turn := range recent {
			lines = append(lines, fmt.Sprintf("[%s] %s", turn.Name, truncateRunes(turn.Text, limit)))
		}
		b.WriteString(security.IsolateExternalData(strings.Join(lines, "\n")))
	}
	if in.Closing {
		b.WriteString("\n\nThe discussion has ended. Write the closing summary as the JSON object.")
	} else {
		b.WriteString("\n\nYou are next. Answer with the JSON object and nothing else.")
	}
	if in.Retry {
		b.WriteString("\n")
		b.WriteString(RetryReminder)
	}
	return b.String()
}

// TraitsLine renders the tendencies of a personality for the system prompt.
func TraitsLine(conflictResponse string, empathyBias, volatility float64) string {
	return fmt.Sprintf("conflict response %s, empathy bias %.1f, volatility %.1f", conflictResponse, empathyBias, volatility)
}

// ShortSummary reduces a personality text to its first sentence, at most 160 characters.
func ShortSummary(body string) string {
	text := strings.Join(strings.Fields(body), " ")
	if text == "" {
		return ""
	}
	if i := strings.IndexAny(text, ".!?"); i >= 0 && i < 160 {
		text = text[:i+1]
	}
	return truncateRunes(text, 160)
}

func truncateRunes(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max]) + "…"
}

// LanguageName returns the English name of a user interface locale; an unknown code is returned
// unchanged. The table lives in the parent package so that both experiments share it.
func LanguageName(locale string) string { return beyond.LanguageName(locale) }
