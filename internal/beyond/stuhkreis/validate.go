package stuhkreis

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Moods are the moods a contribution may carry.
var Moods = []string{"neutral", "warm", "amused", "annoyed", "thoughtful", "excited", "skeptical"}

// ErrInvalidReply marks a model answer that does not fit the answer schema. The server retries
// once and then ends the run with the reason "invalid".
var ErrInvalidReply = errors.New("stuhkreis: invalid reply")

// Reply is a validated model answer. An empty Mood or Addressed means the model left it null.
type Reply struct {
	Message   string
	Mood      string
	Addressed string
}

type rawReply struct {
	Message   *string `json:"message"`
	Mood      *string `json:"mood"`
	Addressed *string `json:"addressed"`
}

// ParseReply decodes a model answer and checks it: the message has 1 to MaxMessageRunes characters
// and no control character except a line break, the mood comes from Moods, and the addressed person
// is one of the three other participants. Unknown fields are ignored; a null mood or address is
// allowed. The returned error wraps ErrInvalidReply.
func ParseReply(raw []byte, cast Cast, speakerSeat int) (Reply, error) {
	var in rawReply
	if err := json.Unmarshal(raw, &in); err != nil {
		return Reply{}, fmt.Errorf("%w: not a JSON object", ErrInvalidReply)
	}
	if in.Message == nil {
		return Reply{}, fmt.Errorf("%w: message is missing", ErrInvalidReply)
	}
	message, err := cleanMessage(*in.Message)
	if err != nil {
		return Reply{}, err
	}
	out := Reply{Message: message}
	if in.Mood != nil {
		if mood := strings.ToLower(strings.TrimSpace(*in.Mood)); mood != "" && mood != "null" {
			if !validMood(mood) {
				return Reply{}, fmt.Errorf("%w: unknown mood", ErrInvalidReply)
			}
			out.Mood = mood
		}
	}
	if in.Addressed != nil {
		if name := strings.TrimSpace(*in.Addressed); name != "" && name != "null" {
			canonical, ok := otherName(cast, speakerSeat, name)
			if !ok {
				return Reply{}, fmt.Errorf("%w: addressed is not one of the other participants", ErrInvalidReply)
			}
			out.Addressed = canonical
		}
	}
	return out, nil
}

// Schema returns the strict JSON schema of a reply for structured outputs. The addressed person is
// restricted to the names of the other three participants.
func Schema(cast Cast, speakerSeat int) map[string]any {
	names := make([]any, 0, len(cast.Seats))
	for _, seat := range cast.Seats {
		if seat.Seat != speakerSeat {
			names = append(names, seat.Name)
		}
	}
	names = append(names, nil)
	moods := make([]any, 0, len(Moods)+1)
	for _, m := range Moods {
		moods = append(moods, m)
	}
	moods = append(moods, nil)
	return map[string]any{
		"type":                 "object",
		"additionalProperties": false,
		"required":             []string{"message", "mood", "addressed"},
		"properties": map[string]any{
			"message":   map[string]any{"type": "string"},
			"mood":      map[string]any{"type": []string{"string", "null"}, "enum": moods},
			"addressed": map[string]any{"type": []string{"string", "null"}, "enum": names},
		},
	}
}

func cleanMessage(s string) (string, error) {
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "\n")
	s = strings.TrimSpace(s)
	if s == "" {
		return "", fmt.Errorf("%w: message is empty", ErrInvalidReply)
	}
	if n := utf8.RuneCountInString(s); n > MaxMessageRunes {
		return "", fmt.Errorf("%w: message has %d characters, at most %d are allowed", ErrInvalidReply, n, MaxMessageRunes)
	}
	for _, r := range s {
		if r == '\n' {
			continue
		}
		if unicode.IsControl(r) {
			return "", fmt.Errorf("%w: message contains a control character", ErrInvalidReply)
		}
	}
	return s, nil
}

func validMood(mood string) bool {
	for _, m := range Moods {
		if m == mood {
			return true
		}
	}
	return false
}

// otherName resolves a name to the display name of one of the other participants.
func otherName(cast Cast, speakerSeat int, name string) (string, bool) {
	for _, seat := range cast.Seats {
		if seat.Seat != speakerSeat && strings.EqualFold(seat.Name, name) {
			return seat.Name, true
		}
	}
	return "", false
}
