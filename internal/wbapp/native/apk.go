package native

import (
	"archive/zip"
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"math/big"
	"strings"
	"time"
	"unicode/utf16"
)

var le = binary.LittleEndian

// aapt2 emits a UTF-16 string pool. Rewrite only the two reserved strings,
// keeping every offset (including those of the Android framework IDs) fixed.
func replaceSlot(xml []byte, slot, value string) error {
	needle, err := binary.Append(nil, le, utf16.Encode([]rune(slot)))
	if err != nil {
		return err
	}
	pos := bytes.Index(xml, needle)
	units := utf16.Encode([]rune(value))
	if pos < 2 || bytes.Count(xml, needle) != 1 || len(units) > len(needle)/2 ||
		int(le.Uint16(xml[pos-2:])) != len(needle)/2 {
		return fmt.Errorf("invalid Android manifest slot")
	}
	le.PutUint16(xml[pos-2:], uint16(len(units)))
	clear(xml[pos : pos+len(needle)])
	_, err = binary.Encode(xml[pos:], le, units)
	return err
}

func apk(name string, id [16]byte, dex, page []byte, imports []string) ([]byte, error) {
	flags := 0
	for _, imp := range imports {
		if strings.HasPrefix(imp, "wb_net.") {
			flags |= 1
		}
		if imp == "wb_snd.mic_level" {
			flags |= 2
		}
	}
	manifest, err := hosts.ReadFile(fmt.Sprintf("templates/manifest%d.host", flags))
	if err != nil {
		return nil, err
	}
	const prefix = "app.wasbas.p"
	if err := replaceSlot(manifest, prefix+strings.Repeat("0", 32), prefix+hex.EncodeToString(id[:])); err != nil {
		return nil, err
	}
	if err := replaceSlot(manifest, strings.Repeat("W", 100), name); err != nil {
		return nil, err
	}
	var out bytes.Buffer
	z := zip.NewWriter(&out)
	for _, f := range []struct {
		path string
		body []byte
	}{{"AndroidManifest.xml", manifest}, {"classes.dex", dex}, {"assets/index.html", page}} {
		if _, err := entry(z, f.path, 0644, zip.Deflate, f.body); err != nil {
			return nil, err
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	return signAPK(out.Bytes())
}

// APK Signature Scheme v2, SHA-256 with a fresh P-256 key per download.
// https://source.android.com/docs/security/features/apksigning/v2
// The key is never persisted. No caller-supplied identity or certificate is used.
func signAPK(data []byte) ([]byte, error) {
	// Only called with the bounded, non-ZIP64, comment-free ZIP created above.
	end := len(data) - 22
	dir := int(le.Uint32(data[end+16:]))
	hash := apkDigest(data[:dir], data[dir:end], data[end:])
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	cert := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "WasBas local export"},
		NotBefore: now.AddDate(0, 0, -1), NotAfter: now.AddDate(30, 0, 0),
		KeyUsage: x509.KeyUsageDigitalSignature,
	}
	der, err := x509.CreateCertificate(rand.Reader, cert, cert, &key.PublicKey, key)
	if err != nil {
		return nil, err
	}
	public, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		return nil, err
	}
	algorithm := le.AppendUint32(nil, 0x0201)
	signed := bytes.Join([][]byte{
		field(field(algorithm, field(hash))), field(field(der)), field(),
	}, nil)
	sum := sha256.Sum256(signed)
	signature, err := ecdsa.SignASN1(rand.Reader, key, sum[:])
	if err != nil {
		return nil, err
	}
	signer := field(field(signed), field(field(algorithm, field(signature))), field(public))
	pair := le.AppendUint32(nil, 0x7109871a)
	pair = append(pair, field(signer)...)
	block := le.AppendUint64(nil, uint64(8+len(pair)+8+16))
	block = le.AppendUint64(block, uint64(len(pair)))
	block = append(block, pair...)
	block = append(block, block[:8]...)
	block = append(block, "APK Sig Block 42"...)
	le.PutUint32(data[end+16:], uint32(dir+len(block)))
	tail := bytes.Clone(data[dir:])
	return append(append(data[:dir], block...), tail...), nil
}

func field(parts ...[]byte) []byte {
	value := bytes.Join(parts, nil)
	return append(le.AppendUint32(nil, uint32(len(value))), value...)
}

// Section boundaries restart chunking. The offset in the signed EOCD points to
// the beginning of the signing block, as it did before insertion.
func apkDigest(sections ...[]byte) []byte {
	var chunks []byte
	for _, section := range sections {
		for len(section) != 0 {
			n := min(len(section), 1<<20)
			h := sha256.New()
			h.Write(le.AppendUint32([]byte{0xa5}, uint32(n)))
			h.Write(section[:n])
			chunks = h.Sum(chunks)
			section = section[n:]
		}
	}
	input := le.AppendUint32([]byte{0x5a}, uint32(len(chunks)/sha256.Size))
	digest := sha256.Sum256(append(input, chunks...))
	return digest[:]
}
