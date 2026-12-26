package codehistory

import (
	"encoding/base64"
	"encoding/hex"
	"math/rand/v2"
	"slices"
	"strings"
	"testing"
)

// keyFixture returns the lines of something that looks like a key: random bytes, no real one.
func keyFixture(label string, width int) []string {
	random := rand.NewChaCha8([32]byte{7})
	data := make([]byte, 1191)
	_, _ = random.Read(data)
	lines := []string{"-----BEGIN " + label + "-----"}
	for line := range slices.Chunk([]byte(base64.StdEncoding.EncodeToString(data)), width) {
		lines = append(lines, string(line))
	}
	return append(lines, "-----END "+label+"-----")
}

func TestShowsPrivateKey(t *testing.T) {
	join := func(lines []string) string { return strings.Join(lines, "\n") }
	for label, width := range map[string]int{"PRIVATE KEY": 64, "RSA PRIVATE KEY": 64, "ENCRYPTED PRIVATE KEY": 64, "OPENSSH PRIVATE KEY": 70, "PGP PRIVATE KEY BLOCK": 76} {
		key := keyFixture(label, width)
		last := len(key) - 1
		quoted := []string{}
		for _, line := range key[5:9] {
			quoted = append(quoted, `	"`+line+`\n" +`)
		}
		for name, excerpt := range map[string]string{
			"whole":                    "a := 1\n" + join(key),
			"beginning":                join(key[:4]),
			"end":                      join(key[last-1:]) + "\nb := 2",
			"end line alone":           key[last],
			"middle":                   join(key[4:9]),
			"middle, first line cut":   key[4][20:] + "\n" + join(key[5:9]),
			"middle, last line cut":    join(key[4:7]) + "\n" + key[7][:20],
			"middle, Windows":          strings.Join(key[4:9], "\r\n") + "\r\n",
			"middle, indented":         "    " + strings.Join(key[4:9], "\n    "),
			"middle, concatenated":     join(quoted),
			"middle, in one JSON line": strings.Join(key[4:9], `\n`),
			"header cut":               key[0][12:] + "\n" + join(key[1:5]),
			"footer cut":               join(key[last-4:last]) + "\n" + key[last][:9],
		} {
			if !ShowsPrivateKey(excerpt) {
				t.Errorf("%s, %s is not recognised:\n%s", label, name, excerpt)
			}
		}
	}

	certificate := keyFixture("CERTIFICATE", 64)
	random := rand.NewChaCha8([32]byte{9})
	hashes := []string{}
	for range 5 {
		sum := make([]byte, 32)
		_, _ = random.Read(sum)
		hashes = append(hashes, hex.EncodeToString(sum))
	}
	for name, excerpt := range map[string]string{
		"nothing":                 "",
		"certificate":             join(certificate),
		"end of a certificate":    join(certificate[4:]),
		"public key":              join(keyFixture("PUBLIC KEY", 64)[3:]),
		"code":                    "func main() {\n\tprintln(1)\n}\n",
		"code behind Base64":      join(certificate[4:9]) + "\n`\nfunc main() {}",
		"code before Base64":      "var data = `\n" + join(certificate[4:9]),
		"hashes":                  join(hashes),
		"words":                   "alpha\nbeta\ngamma",
		"long names":              strings.Repeat("A", 64) + "\n" + strings.Repeat("A", 64),
		"one line of a signature": certificate[4],
	} {
		if ShowsPrivateKey(excerpt) {
			t.Errorf("%s counts as a private key:\n%s", name, excerpt)
		}
	}
	// A data file is no key: the local history has to keep it.
	if HasPrivateKey(join(certificate[1 : len(certificate)-1])) {
		t.Error("Base64 counts as a private key in a whole file")
	}
}
