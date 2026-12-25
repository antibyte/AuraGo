package security

import (
	"slices"
	"testing"
)

func TestAssignedCredentialSpans(t *testing.T) {
	for text, want := range map[string][]string{
		`password = "hunter2hunter2"`:                                    {"hunter2hunter2"},
		`const dbPassword = 'S3hr-Geheim!';`:                             {"S3hr-Geheim!"},
		"passwort := `geheim12345`":                                      {"geheim12345"},
		`{"client_secret":"q8w7e6r5t4z3u2i1", "user": "app1"}`:           {"q8w7e6r5t4z3u2i1"},
		`let api_key: &str = "k3y-of-app";`:                              {"k3y-of-app"},
		`var token string = "t0ken-of-app"`:                              {"t0ken-of-app"},
		`$config['password'] = 'geh3imnis';`:                             {"geh3imnis"},
		`'password' => 'geh3imnis',`:                                     {"geh3imnis"},
		`if pwd == "geh3imnis" {`:                                        {"geh3imnis"},
		`connect(user="app", password="Xy9!kkLm")`:                       {"Xy9!kkLm"},
		`"Server=db;User=app;Password=geheim;"`:                          {"geheim"},
		"DB_PASSWORD=supersecret\nexport API_TOKEN=abc123def\nUSER=app2": {"supersecret", "abc123def"},
		"    environment:\n      - POSTGRES_PASSWORD=supersecret\r\n":    {"supersecret"},
		"+ENV APP_SECRET=supersecret\n":                                  {"supersecret"},
		"db:\n  password: hunter2hunter2 # local\n":                      {"hunter2hunter2"},
	} {
		got := []string{}
		for _, span := range AssignedCredentialSpans(text) {
			got = append(got, text[span[0]:span[1]])
		}
		if !slices.Equal(got, want) {
			t.Errorf("%q: %q, want %q", text, got, want)
		}
	}
	// What code says about a credential is not one.
	for _, text := range []string{
		"", `password := os.Getenv("DB_PASSWORD1")`, `password = ""`, `if password == "" {`, `<input type="password" name="password">`, `"password": "Dein Passwort 1"`,
		`password: "required|min:8"[0]`, `{"password": "string", "token": "access_token"}`, "password = `${user1}-x`", `password = "%s-1"`, `tokenUrl: "/api/v1/token"`,
		`token: "/api/v1/token"`, `secret = "https://example.org/v1"`, "token: Uint8Array\n", "token: Uint8Array;", "secret: config.secret1\n", "token: string\n", "password: $DB_PASSWORD1\n",
		"API_TOKEN=$(cat token1)\n", "API_TOKEN=$TOKEN12\n", `key = "value12345"`, "for token := range tokens12 {", `tokens = ["a1b2c3d4"]`, `placeholder="Password123"`,
	} {
		if spans := AssignedCredentialSpans(text); len(spans) != 0 {
			t.Errorf("%q: %q", text, text[spans[0][0]:spans[0][1]])
		}
	}
}
