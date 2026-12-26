//go:build !remote_minimal

package remote

import (
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"os"
	"slices"
	"strings"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// hostKeyAddr is the peer address of the question asked to known_hosts.
type hostKeyAddr string

func (a hostKeyAddr) Network() string { return "tcp" }
func (a hostKeyAddr) String() string  { return string(a) }

// knownHostKeys returns the keys that check stores for address. anyKey means that it accepts
// every key, or that it could not be asked.
func knownHostKeys(check ssh.HostKeyCallback, address string) (keys []knownhosts.KnownKey, anyKey bool) {
	if check == nil {
		return nil, false
	}
	// Ask with a key that cannot be known: the refusal lists the stored keys.
	public, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, true
	}
	probe, err := ssh.NewPublicKey(public)
	if err != nil {
		return nil, true
	}
	err = check(address, hostKeyAddr(address), probe)
	if err == nil {
		return nil, true
	}
	var keyErr *knownhosts.KeyError
	if errors.As(err, &keyErr) {
		return keyErr.Want, false
	}
	return nil, false
}

// HostKeyAlgorithms returns the host key algorithms to offer for address
// (host:port), so that the server presents a key that known_hosts can verify.
// check is the plain knownhosts callback, never one that prompts; nil means
// that no key is stored. A check that accepts any key (verification is off)
// gives nil, the library default.
//
// The result is an order, not a filter: every plain algorithm is in it, so a
// key that really changed still ends as a mismatch.
func HostKeyAlgorithms(check ssh.HostKeyCallback, address string) []string {
	want, anyKey := knownHostKeys(check, address)
	if anyKey {
		return nil
	}

	stored := map[string]bool{} // key types of the plain lines
	authority := false          // a @cert-authority line matches the address
	files := map[string][]string{}
	for _, key := range want {
		if isCertAuthorityLine(files, key) {
			authority = true
		} else {
			stored[key.Key.Type()] = true
		}
	}

	// The order of OpenSSH, then anything else the library supports, ssh-rsa last.
	plain := []string{ssh.KeyAlgoED25519, ssh.KeyAlgoECDSA256, ssh.KeyAlgoECDSA384, ssh.KeyAlgoECDSA521,
		ssh.KeyAlgoRSASHA512, ssh.KeyAlgoRSASHA256}
	certs := []string{ssh.CertAlgoED25519v01, ssh.CertAlgoECDSA256v01, ssh.CertAlgoECDSA384v01, ssh.CertAlgoECDSA521v01,
		ssh.CertAlgoRSASHA512v01, ssh.CertAlgoRSASHA256v01}
	for _, algo := range ssh.SupportedAlgorithms().HostKeys {
		switch {
		case strings.Contains(algo, "-cert-"):
			if !slices.Contains(certs, algo) {
				certs = append(certs, algo)
			}
		case !slices.Contains(plain, algo):
			plain = append(plain, algo)
		}
	}
	plain = append(plain, ssh.KeyAlgoRSA)
	certs = append(certs, ssh.CertAlgoRSAv01)

	algorithms := make([]string, 0, len(certs)+len(plain))
	// Without a matching authority a certificate could never be verified.
	if authority {
		algorithms = append(algorithms, certs...)
	}
	var rest []string
	for _, algo := range plain {
		keyType := algo
		if algo == ssh.KeyAlgoRSASHA512 || algo == ssh.KeyAlgoRSASHA256 {
			keyType = ssh.KeyAlgoRSA
		}
		if stored[keyType] {
			algorithms = append(algorithms, algo)
		} else {
			rest = append(rest, algo)
		}
	}
	return append(algorithms, rest...)
}

// isCertAuthorityLine reads the line a stored key came from. files caches the
// file contents of one call.
func isCertAuthorityLine(files map[string][]string, key knownhosts.KnownKey) bool {
	lines, ok := files[key.Filename]
	if !ok {
		data, err := os.ReadFile(key.Filename)
		if err == nil {
			lines = strings.Split(string(data), "\n")
		}
		files[key.Filename] = lines
	}
	return key.Line >= 1 && key.Line <= len(lines) &&
		strings.HasPrefix(strings.TrimSpace(lines[key.Line-1]), "@cert-authority")
}
