//go:build !remote_minimal

package remote

import (
	"context"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

func testHostSigner(t *testing.T, kind string) ssh.Signer {
	t.Helper()
	var key any
	var err error
	switch kind {
	case "ecdsa":
		key, err = ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	case "rsa":
		key, err = rsa.GenerateKey(rand.Reader, 2048)
	default:
		_, key, err = ed25519.GenerateKey(rand.Reader)
	}
	if err != nil {
		t.Fatal(err)
	}
	signer, err := ssh.NewSignerFromKey(key)
	if err != nil {
		t.Fatal(err)
	}
	return signer
}

func TestHostKeyAlgorithms(t *testing.T) {
	const address = "10.0.0.12:22"
	file := filepath.Join(t.TempDir(), "known_hosts")
	line := func(kind string) string {
		return knownhosts.Line([]string{address}, testHostSigner(t, kind).PublicKey())
	}
	authority := func(host string) string {
		return "@cert-authority " + host + " " + strings.TrimSpace(string(ssh.MarshalAuthorizedKey(testHostSigner(t, "ed25519").PublicKey())))
	}
	for _, tc := range []struct {
		name  string
		lines []string
		first []string
		certs bool
	}{
		{"nothing stored", nil, []string{ssh.KeyAlgoED25519, ssh.KeyAlgoECDSA256}, false},
		{"ecdsa stored", []string{line("ecdsa")}, []string{ssh.KeyAlgoECDSA256, ssh.KeyAlgoED25519}, false},
		{"rsa stored", []string{"# comment", line("rsa")}, []string{ssh.KeyAlgoRSASHA512, ssh.KeyAlgoRSASHA256, ssh.KeyAlgoRSA, ssh.KeyAlgoED25519}, false},
		{"authority", []string{authority("10.0.0.*"), line("ecdsa")}, []string{ssh.CertAlgoED25519v01}, true},
		{"authority of another host", []string{authority("*.example.org")}, []string{ssh.KeyAlgoED25519}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := os.WriteFile(file, []byte(strings.Join(tc.lines, "\n")+"\n"), 0o600); err != nil {
				t.Fatal(err)
			}
			check, err := knownhosts.New(file)
			if err != nil {
				t.Fatal(err)
			}
			got := HostKeyAlgorithms(check, address)
			if !slices.Equal(got[:len(tc.first)], tc.first) {
				t.Fatalf("first = %v, want %v", got, tc.first)
			}
			if certs := slices.ContainsFunc(got, func(a string) bool { return strings.Contains(a, "-cert-") }); certs != tc.certs {
				t.Fatalf("certificates offered = %v: %v", certs, got)
			}
			for _, plain := range []string{ssh.KeyAlgoED25519, ssh.KeyAlgoECDSA256, ssh.KeyAlgoECDSA384, ssh.KeyAlgoECDSA521,
				ssh.KeyAlgoRSASHA256, ssh.KeyAlgoRSASHA512, ssh.KeyAlgoRSA} {
				if !slices.Contains(got, plain) {
					t.Fatalf("%s is left out: %v", plain, got)
				}
			}
		})
	}
	if got := HostKeyAlgorithms(nil, address); len(got) == 0 || got[0] != ssh.KeyAlgoED25519 {
		t.Fatalf("no file = %v", got)
	}
	if got := HostKeyAlgorithms(ssh.InsecureIgnoreHostKey(), address); got != nil {
		t.Fatalf("verification off = %v", got)
	}
}

func TestRemoteCommandUsesTheStoredHostKeyType(t *testing.T) {
	signers := []ssh.Signer{testHostSigner(t, "ecdsa"), testHostSigner(t, "ed25519"), testHostSigner(t, "rsa")}
	config := &ssh.ServerConfig{PasswordCallback: func(ssh.ConnMetadata, []byte) (*ssh.Permissions, error) { return nil, nil }}
	for _, signer := range signers {
		config.AddHostKey(signer)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	go func() {
		for {
			raw, err := listener.Accept()
			if err != nil {
				return
			}
			go func() {
				defer raw.Close()
				conn, channels, requests, err := ssh.NewServerConn(raw, config)
				if err != nil {
					return
				}
				defer conn.Close()
				go ssh.DiscardRequests(requests)
				for newChannel := range channels {
					channel, channelRequests, err := newChannel.Accept()
					if err != nil {
						return
					}
					go func() {
						for request := range channelRequests {
							_ = request.Reply(true, nil)
							if request.Type == "exec" {
								_, _ = channel.Write([]byte("ok"))
								_, _ = channel.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{0}))
								_ = channel.Close()
							}
						}
					}()
				}
			}()
		}
	}()

	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	if err := os.MkdirAll(filepath.Join(home, ".ssh"), 0o700); err != nil {
		t.Fatal(err)
	}
	run := func(stored ssh.PublicKey) (string, error) {
		line := knownhosts.Line([]string{listener.Addr().String()}, stored) + "\n"
		if err := os.WriteFile(filepath.Join(home, ".ssh", "known_hosts"), []byte(line), 0o600); err != nil {
			t.Fatal(err)
		}
		port := listener.Addr().(*net.TCPAddr).Port
		return ExecuteRemoteCommand(context.Background(), "127.0.0.1", port, "u", []byte("pw"), "true")
	}
	for _, signer := range signers {
		if out, err := run(signer.PublicKey()); err != nil || out != "ok" {
			t.Errorf("%s stored: %q %v", signer.PublicKey().Type(), out, err)
		}
	}
	if _, err := run(testHostSigner(t, "ecdsa").PublicKey()); err == nil || !strings.Contains(err.Error(), "key mismatch") {
		t.Fatalf("changed key: %v", err)
	}
}

func TestKnownHostsChangesApplyToTheNextConnection(t *testing.T) {
	const address = "10.0.0.12:22"
	prior := InsecureHostKey
	InsecureHostKey = false
	defer func() { InsecureHostKey = prior }()

	useHome := func() string {
		home := t.TempDir()
		t.Setenv("HOME", home)
		t.Setenv("USERPROFILE", home)
		if err := os.MkdirAll(filepath.Join(home, ".ssh"), 0o700); err != nil {
			t.Fatal(err)
		}
		return filepath.Join(home, ".ssh", "known_hosts")
	}
	store := func(file string, keys ...ssh.PublicKey) {
		var lines strings.Builder
		for _, key := range keys {
			lines.WriteString(knownhosts.Line([]string{address}, key) + "\n")
		}
		if err := os.WriteFile(file, []byte(lines.String()), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	connect := func() ssh.HostKeyCallback {
		config, err := GetSSHConfig("u", []byte("pw"))
		if err != nil {
			t.Fatal(err)
		}
		return config.HostKeyCallback
	}
	expect := func(check ssh.HostKeyCallback, key ssh.PublicKey, accepted bool) {
		t.Helper()
		if err := check(address, hostKeyAddr(address), key); (err == nil) != accepted {
			t.Fatalf("%s accepted = %v, want %v: %v", key.Type(), err == nil, accepted, err)
		}
	}
	keyA := testHostSigner(t, "ed25519").PublicKey()
	keyB := testHostSigner(t, "ecdsa").PublicKey()
	keyC := testHostSigner(t, "ed25519").PublicKey()

	file := useHome()
	store(file, keyA)
	check := connect()
	expect(check, keyA, true)
	expect(check, keyB, false)

	store(file, keyA, keyB)
	expect(connect(), keyB, true)

	store(file, keyB)
	check = connect()
	expect(check, keyA, false)
	if got := HostKeyAlgorithms(check, address); len(got) == 0 || got[0] != keyB.Type() {
		t.Fatalf("algorithms = %v, want %s first", got, keyB.Type())
	}

	other := useHome()
	store(other, keyC)
	check = connect()
	expect(check, keyC, true)
	expect(check, keyA, false)
	expect(check, keyB, false)

	if err := os.Remove(other); err != nil {
		t.Fatal(err)
	}
	if _, err := GetSSHConfig("u", []byte("pw")); err == nil || !strings.Contains(err.Error(), "known_hosts file not found at "+other) {
		t.Fatalf("deleted file: %v", err)
	}
}
