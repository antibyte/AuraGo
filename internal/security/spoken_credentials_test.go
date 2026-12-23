package security

import (
	"strings"
	"testing"
	"time"
)

func TestRedactSpokenCredentialsRedactsStatedValues(t *testing.T) {
	cases := map[string]string{
		"Mein Passwort für die Fritzbox ist Hunter2!": "Mein Passwort für die Fritzbox ist [redacted]",
		"Die PIN ist 4711":                                     "Die PIN ist [redacted]",
		"My password is Hunter2!":                              "My password is [redacted]",
		"Das WLAN-Passwort lautet Sommer2024.":                 "Das WLAN-Passwort lautet [redacted].",
		"Bankpasswort: Äpfel#Öl9":                              "Bankpasswort: [redacted]",
		"Das Fritzbox-Kennwort vom Router ist jetzt aB3dE9":    "Das Fritzbox-Kennwort vom Router ist jetzt [redacted]",
		"the wifi password for the router is now tr0ub4dor":    "the wifi password for the router is now [redacted]",
		"The password of my mailbox was SeSam":                 "The password of my mailbox was [redacted]",
		"Ich habe das Passwort auf Hunter2! geändert":          "Ich habe das Passwort auf [redacted] geändert",
		"I changed the password to Hunter2!":                   "I changed the password to [redacted]",
		"Das Passwort wurde auf 83921 geändert":                "Das Passwort wurde auf [redacted] geändert",
		"Das Passwort ist 123456.":                             "Das Passwort ist [redacted].",
		"Das Passwort lautet sesam":                            "Das Passwort lautet [redacted]",
		"Kennwort = sesam, bitte merken":                       "Kennwort = [redacted], bitte merken",
		"**Passwort:** Hunter2!":                               "**Passwort:** [redacted]",
		`Passwort: „sesam“`:                                    `Passwort: „[redacted]“`,
		"password is `open-sesame`":                            "password is `[redacted]`",
		"Passphrase:\n\tCorrect7Horse":                         "Passphrase:\n\t[redacted]",
		"Die PIN-Nummer meiner Karte lautet 0815":              "Die PIN-Nummer meiner Karte lautet [redacted]",
		"SIM-PIN: 1234, PUK: 87654321":                         "SIM-PIN: [redacted], PUK: [redacted]",
		"Mein TÜRCODE ist 4812":                                "Mein TÜRCODE ist [redacted]",
		"Der Netzwerkschlüssel lautet 8812-AbcD":               "Der Netzwerkschlüssel lautet [redacted]",
		"Die Geheimzahl ist 9999":                              "Die Geheimzahl ist [redacted]",
		"Der Zugangscode für das Tor ist 24680":                "Der Zugangscode für das Tor ist [redacted]",
		"my PIN code is 5521":                                  "my PIN code is [redacted]",
		"Der API-Key ist abc123def456":                         "Der API-Key ist [redacted]",
		"Mein API-Schlüssel lautet Zx9-Qw8-Er7":                "Mein API-Schlüssel lautet [redacted]",
		"Das Bot-Token ist 123456789:AAEexample7":              "Das Bot-Token ist [redacted]",
		"The access token is ghx91kd02mfa":                     "The access token is [redacted]",
		"Passwort ist Hunter2! und die PIN ist 4711.":          "Passwort ist [redacted] und die PIN ist [redacted].",
		"Login password (NAS) is p@ssW0rd, keep it":            "Login password (NAS) is [redacted], keep it",
		"Das Passwort ist " + strings.Repeat("a1", 600) + " x": "Das Passwort ist [redacted] x",
		"Netflix Passwort hunter2":                             "Netflix Passwort [redacted]",
		"Gib die PIN 4711 ein":                                 "Gib die PIN [redacted] ein",
		"WLAN-Schlüssel: 1234 5678 9012 3456 7890":             "WLAN-Schlüssel: [redacted]",
		`My password is "blue horse battery staple"`:           `My password is "[redacted]"`,
		"| Passwort | Hunter2! |":                              "| Passwort | [redacted] |",
	}
	for input, want := range cases {
		got := RedactSpokenCredentials(input)
		if got != want {
			t.Errorf("RedactSpokenCredentials(%q) = %q, want %q", input, got, want)
		}
		if again := RedactSpokenCredentials(got); again != got {
			t.Errorf("not idempotent for %q: %q", input, again)
		}
	}
}

func TestRedactSpokenCredentialsKeepsOrdinaryText(t *testing.T) {
	for _, text := range []string{
		"The token limit is 128000", "Token-Budget ist 8000", "Passwort-Manager ist KeePass2",
		"The token is 2048 bit", "Das Passwort ist 12 Zeichen lang", "password is required",
		"Das Passwort ist geheim", "Your password is wrong!", "The password is abgelaufen.",
		"Das Passwort ist 4-stellig", "The PIN is 8-digit", "The password is SHA256-gehasht",
		"Das Passwort ist base64-kodiert", "The token is OAuth2", "password: bcrypt",
		"password: [redacted]", "password is ***", "password: <password>", "token: ${API_TOKEN_1}",
		"secret: {{vault:x}}", "api key: your_api_key_123", "Passwort: dein_passwort", "PIN: xxxx",
		"password: /etc/aurago/secret1.txt", "token: https://example.com/a1b2c3d4",
		`password := os.Getenv("DB_PASSWORD")`, "password = req.Password", "password: newPassword",
		"GPIO pin is 17", "Der LED-Pin ist 13", "pin is D4", "Pin 4 ist GND", "The spin is 1234",
		"password reset instructions were sent to the user", "Reset the password to continue",
		"Set a strong password for the admin account.", "Enter your password:\nContinue",
		"Das Passwort ist in KeePass gespeichert", "The secret of success is persistence",
		"Der Token läuft in 3600 Sekunden ab", "Passwort: erforderlich", "",
		`if token == "session" {`, "Every pin is `signal`, like the others.", `"pin":"GND"`,
		"The colour token is `--hd-value-colour`", `Token: "100" = 10 µH`, "LLM_API_KEY=sk-or-v1-...",
		"Passwort auf GitHub ändern", "The password is iPhone specific", "Passwort: steht im Vault",
		"password field1 is empty", "Set pin 1234 high", `password: "must be at least 8 characters"`,
		"| password | string | required |", "/sudopwd yourSudoPassword123", "email_token=[redacted]&nid=%2Aab",
		`echo "PWD: $(pwd)"`, "Total token: 12345678",
	} {
		if got := RedactSpokenCredentials(text); got != text {
			t.Errorf("RedactSpokenCredentials(%q) = %q, want unchanged", text, got)
		}
	}
}

func TestRedactSpokenCredentialsStaysLinearOnLargeInput(t *testing.T) {
	for _, unit := range []string{"password:", "Passwort für die ", "pin is ", "token: \"", "a"} {
		input := strings.Repeat(unit, (1<<20)/len(unit))
		start := time.Now()
		RedactSpokenCredentials(input)
		if elapsed := time.Since(start); elapsed > 5*time.Second {
			t.Errorf("1 MiB of %q took %s", unit, elapsed)
		}
	}
}
