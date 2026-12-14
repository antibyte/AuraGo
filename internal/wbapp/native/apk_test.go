package native

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/binary"
	"strings"
	"testing"
	"unicode/utf16"
)

func TestBuildAndroid(t *testing.T) {
	var previous []byte
	for bits, imports := range []string{"", `"wb_net.open"`, `"wb_snd.mic_level"`, `"wb_net.open","wb_snd.mic_level"`} {
		page := strings.Replace(sample, "[]", "["+imports+"]", 1)
		const title = "Grüße 東京 🌳"
		data, err := Build("android", title, []byte(page))
		if err != nil {
			t.Fatal(err)
		}
		files := unzip(t, data, 3)
		manifest := files["AndroidManifest.xml"]
		has := func(s string) bool {
			b, _ := binary.Append(nil, le, utf16.Encode([]rune(s)))
			return bytes.Contains(manifest, b)
		}
		if !bytes.HasPrefix(files["classes.dex"], []byte("dex\n")) || string(files["assets/index.html"]) != page ||
			!has(title) || has("android.permission.INTERNET") != (bits&1 != 0) ||
			has("android.permission.RECORD_AUDIO") != (bits&2 != 0) || has(strings.Repeat("0", 32)) {
			t.Fatalf("invalid APK contents for %s", imports)
		}
		pub := verifySignature(t, data)
		if bytes.Equal(pub, previous) {
			t.Fatal("reused export key")
		}
		previous = pub
	}
}

func verifySignature(t *testing.T, data []byte) []byte {
	t.Helper()
	end := len(data) - 22
	dir := int(le.Uint32(data[end+16:]))
	size := int(le.Uint64(data[dir-24:]))
	start := dir - size - 8
	if string(data[dir-16:dir]) != "APK Sig Block 42" || int(le.Uint64(data[start:])) != size ||
		le.Uint32(data[start+16:]) != 0x7109871a {
		t.Fatal("missing APK Signature Scheme v2")
	}
	take := func(b *[]byte) []byte {
		n := int(le.Uint32(*b))
		field := (*b)[4 : 4+n]
		*b = (*b)[4+n:]
		return field
	}
	pair := data[start+20 : dir-24]
	signers := take(&pair)
	signer := take(&signers)
	signed := take(&signer)
	signatures := take(&signer)
	public := take(&signer)
	record := take(&signatures)
	if le.Uint32(record) != 0x0201 {
		t.Fatal("wrong algorithm")
	}
	record = record[4:]
	signature := take(&record)
	sum := sha256.Sum256(signed)
	digests := take(&signed)
	certs := take(&signed)
	cert, err := x509.ParseCertificate(take(&certs))
	if err != nil || !bytes.Equal(cert.RawSubjectPublicKeyInfo, public) ||
		!ecdsa.VerifyASN1(cert.PublicKey.(*ecdsa.PublicKey), sum[:], signature) {
		t.Fatalf("invalid export signature: %v", err)
	}
	eocd := bytes.Clone(data[end:])
	le.PutUint32(eocd[16:], uint32(start))
	digest := take(&digests)[4:]
	if !bytes.Equal(take(&digest), apkDigest(data[:start], data[dir:end], eocd)) {
		t.Fatal("signature does not cover the archive")
	}
	return public
}
