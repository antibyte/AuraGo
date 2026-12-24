package security

import (
	"encoding/base64"
	"slices"
	"strings"
	"testing"
)

func TestCredentialSpans(t *testing.T) {
	const registered = "correct horse battery"
	RegisterSensitive(registered)
	openAI, gitHub := "sk-proj-"+strings.Repeat("a1", 12), "ghp_"+strings.Repeat("b2", 12)
	bearer, encoded := "opaque."+strings.Repeat("c3", 12)+".end", base64.StdEncoding.EncodeToString([]byte(registered))
	for text, want := range map[string][]string{
		"":                                {},
		`key = "` + openAI + `"`:          {openAI},
		"+" + gitHub + "\n-" + gitHub:     {gitHub, gitHub},
		"a " + gitHub + "," + openAI:      {gitHub, openAI},
		"login " + registered + "!":       {registered},
		"stored " + encoded + " there":    {encoded},
		"Authorization: Bearer " + bearer: {bearer},
		"Bearer " + openAI:                {openAI}, // found twice, reported once
		"postgres://app:hunter2@db/x":     {"app:hunter2"},
		"https://app:p%40ss@db/x":         {"app:p%40ss"},
	} {
		got := []string{}
		for _, span := range CredentialSpans(text) {
			got = append(got, text[span[0]:span[1]])
		}
		if !slices.Equal(got, want) {
			t.Errorf("%q: %q, want %q", text, got, want)
		}
	}
	// A name is no credential, and neither is what code puts in its place.
	for _, text := range []string{
		`password := os.Getenv("DB_PASSWORD")`, "key = value", "for key := range list {", "token: getToken(),", "secret=hunter2",
		`fmt.Sprintf("postgres://%s:%s@%s/x", user, password, host)`, "`https://${user}:${password}@${host}`", "ssh://git@example.org/x.git",
		"risk-assessment-for-everyone-today", "d41d8cd98f00b204e9800998ecf8427e",
	} {
		if spans := CredentialSpans(text); len(spans) != 0 {
			t.Errorf("%q: %v", text, spans)
		}
	}
}
