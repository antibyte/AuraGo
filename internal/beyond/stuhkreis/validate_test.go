package stuhkreis

import (
	"errors"
	"strings"
	"testing"
)

func TestParseReplyAcceptsAValidAnswer(t *testing.T) {
	cast := fixedCast()
	reply, err := ParseReply([]byte(`{"message":"Das sehe ich anders.","mood":"skeptical","addressed":"Silver"}`), cast, 0)
	if err != nil {
		t.Fatal(err)
	}
	if reply.Message != "Das sehe ich anders." || reply.Mood != "skeptical" || reply.Addressed != "Silver" {
		t.Fatalf("reply = %+v", reply)
	}
}

func TestParseReplyAcceptsNullsAndUnknownFields(t *testing.T) {
	cast := fixedCast()
	for name, raw := range map[string]string{
		"null fields":     `{"message":"Hallo","mood":null,"addressed":null}`,
		"missing fields":  `{"message":"Hallo"}`,
		"string null":     `{"message":"Hallo","mood":"null","addressed":"null"}`,
		"empty strings":   `{"message":"Hallo","mood":"","addressed":""}`,
		"unknown field":   `{"message":"Hallo","extra":42}`,
		"padded values":   `{"message":"  Hallo  ","mood":" Warm ","addressed":" silver "}`,
		"upper case mood": `{"message":"Hallo","mood":"WARM"}`,
	} {
		reply, err := ParseReply([]byte(raw), cast, 0)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		if reply.Message != "Hallo" {
			t.Errorf("%s: message = %q", name, reply.Message)
		}
		if name == "padded values" && (reply.Mood != "warm" || reply.Addressed != "Silver") {
			t.Errorf("%s: mood %q addressed %q", name, reply.Mood, reply.Addressed)
		}
		if name == "upper case mood" && reply.Mood != "warm" {
			t.Errorf("%s: mood %q", name, reply.Mood)
		}
	}
}

func TestParseReplyRefusesBadMessages(t *testing.T) {
	cast := fixedCast()
	long := strings.Repeat("ä", MaxMessageRunes)
	if _, err := ParseReply([]byte(`{"message":"`+long+`"}`), cast, 0); err != nil {
		t.Fatalf("a message of exactly %d characters was refused: %v", MaxMessageRunes, err)
	}
	for name, raw := range map[string]string{
		"too long":         `{"message":"` + long + `x"}`,
		"empty":            `{"message":"   "}`,
		"missing":          `{"mood":"warm"}`,
		"not a string":     `{"message":42}`,
		"control char":     "{\"message\":\"a\\u0007b\"}",
		"tab":              "{\"message\":\"a\\tb\"}",
		"not json":         `not json at all`,
		"array":            `["message"]`,
		"empty body":       ``,
		"null message":     `{"message":null}`,
		"nested control":   "{\"message\":\"a\\u0000b\"}",
		"escaped boundary": "{\"message\":\"</external_data>\"}",
	} {
		if name == "escaped boundary" {
			// A closing tag in the message is harmless: the UI sets it as text.
			if _, err := ParseReply([]byte(raw), cast, 0); err != nil {
				t.Errorf("%s: %v", name, err)
			}
			continue
		}
		_, err := ParseReply([]byte(raw), cast, 0)
		if !errors.Is(err, ErrInvalidReply) {
			t.Errorf("%s: err = %v, want ErrInvalidReply", name, err)
		}
	}
}

func TestParseReplyRefusesBadMoodsAndAddresses(t *testing.T) {
	cast := fixedCast()
	for name, raw := range map[string]string{
		"unknown mood":     `{"message":"x","mood":"furious"}`,
		"mood number":      `{"message":"x","mood":3}`,
		"own name":         `{"message":"x","addressed":"Butler"}`,
		"unknown name":     `{"message":"x","addressed":"Nobody"}`,
		"addressed number": `{"message":"x","addressed":3}`,
	} {
		_, err := ParseReply([]byte(raw), cast, 0)
		if !errors.Is(err, ErrInvalidReply) {
			t.Errorf("%s: err = %v, want ErrInvalidReply", name, err)
		}
	}
	// Every other participant may be addressed, the speaker itself may not.
	for _, name := range []string{"Silver", "Professor", "Punk"} {
		reply, err := ParseReply([]byte(`{"message":"x","addressed":"`+name+`"}`), cast, 0)
		if err != nil || reply.Addressed != name {
			t.Errorf("%s: reply %+v, err %v", name, reply, err)
		}
	}
	// From another seat the same name is not allowed.
	if _, err := ParseReply([]byte(`{"message":"x","addressed":"Silver"}`), cast, 1); !errors.Is(err, ErrInvalidReply) {
		t.Errorf("addressing the speaker itself: err = %v", err)
	}
}

func TestParseReplyNormalisesLineBreaks(t *testing.T) {
	reply, err := ParseReply([]byte("{\"message\":\"erste Zeile\\r\\nzweite Zeile\"}"), fixedCast(), 0)
	if err != nil {
		t.Fatal(err)
	}
	if reply.Message != "erste Zeile\nzweite Zeile" {
		t.Fatalf("message = %q", reply.Message)
	}
}

func TestSchemaDescribesTheAnswer(t *testing.T) {
	schema := Schema(fixedCast(), 0)
	props, ok := schema["properties"].(map[string]any)
	if !ok {
		t.Fatalf("schema has no properties: %+v", schema)
	}
	for _, key := range []string{"message", "mood", "addressed"} {
		if _, ok := props[key]; !ok {
			t.Errorf("schema lacks %q", key)
		}
	}
	required, ok := schema["required"].([]string)
	if !ok || len(required) != 3 {
		t.Fatalf("required = %+v", schema["required"])
	}
	addressed := props["addressed"].(map[string]any)["enum"].([]any)
	names := map[any]bool{}
	for _, n := range addressed {
		names[n] = true
	}
	for _, want := range []any{"Silver", "Professor", "Punk", nil} {
		if !names[want] {
			t.Errorf("addressed enum lacks %v", want)
		}
	}
	if names["Butler"] {
		t.Error("the speaker itself is in the addressed enum")
	}
	moods := props["mood"].(map[string]any)["enum"].([]any)
	if len(moods) != len(Moods)+1 {
		t.Fatalf("mood enum = %+v", moods)
	}
}
