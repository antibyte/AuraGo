// Package native assembles standalone WasBas apps from fixed, embedded system
// WebView hosts. The packager needs no compiler, external process or network.
package native

import (
	"archive/zip"
	"bytes"
	"compress/zlib"
	"crypto/rand"
	"embed"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"io"
	"io/fs"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	"aurago/internal/wbapp"
)

//go:embed templates/*.host
var hosts embed.FS

var ErrInvalid = errors.New("invalid native export")

// Extension is also the allowlist. Never construct a path from an unchecked target.
func Extension(target string) string {
	switch target {
	case "windows_amd64", "windows_arm64":
		return ".exe"
	case "linux_amd64", "linux_arm64", "darwin_amd64", "darwin_arm64":
		return ".zip"
	case "android":
		return ".apk"
	}
	return ""
}

func validName(s string) bool {
	return s != "" && utf8.ValidString(s) && len(s) <= 220 && len(utf16.Encode([]rune(s))) <= 100 &&
		strings.TrimSpace(s) == s && !strings.HasPrefix(s, ".") && !strings.HasSuffix(s, ".") &&
		!strings.ContainsAny(s, "/\\:*?\"<>|") && !strings.ContainsFunc(s, func(r rune) bool {
		return unicode.IsControl(r) || (r >= 0x202a && r <= 0x202e) || (r >= 0x2066 && r <= 0x2069)
	})
}

// Build returns one download. The caller treats all supplied content as an
// untrusted app, never as an update or a signed AuraGo release.
func Build(target, name string, page []byte) ([]byte, error) {
	if Extension(target) == "" || !validName(name) {
		return nil, ErrInvalid
	}
	imports, err := wbapp.NativeImports(page)
	if err != nil {
		return nil, ErrInvalid
	}
	host, err := hosts.ReadFile("templates/" + target + ".host")
	if err != nil {
		return nil, fmt.Errorf("read WebView host: %w", err)
	}
	var id [16]byte
	rand.Read(id[:])
	if target == "android" {
		return apk(name, id, host, page, imports)
	}

	var out bytes.Buffer
	if strings.HasPrefix(target, "windows_") {
		out.Write(host)
		if err := writePayload(&out, id, page); err != nil {
			return nil, err
		}
		return out.Bytes(), nil
	}

	// ZIP preserves POSIX modes through a browser download. Compress the
	// launcher separately on macOS and avoid recompressing the payload.
	z := zip.NewWriter(&out)
	if strings.HasPrefix(target, "linux_") {
		exe, err := entry(z, name, 0755, zip.Store, host)
		if err != nil {
			return nil, err
		}
		if err = writePayload(exe, id, page); err != nil {
			return nil, err
		}
	} else {
		root := name + ".app/Contents/"
		plist := fmt.Sprintf(infoPlist, html.EscapeString(name), hex.EncodeToString(id[:]))
		if _, err := entry(z, root+"Info.plist", 0644, zip.Deflate, []byte(plist)); err != nil {
			return nil, err
		}
		if _, err := entry(z, root+"MacOS/Player", 0755, zip.Deflate, host); err != nil {
			return nil, err
		}
		data, err := entry(z, root+"Resources/app.wb", 0644, zip.Store, nil)
		if err != nil {
			return nil, err
		}
		if err = writePayload(data, id, page); err != nil {
			return nil, err
		}
	}
	if err = z.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func entry(z *zip.Writer, name string, mode fs.FileMode, method uint16, data []byte) (io.Writer, error) {
	header := &zip.FileHeader{Name: name, Method: method}
	header.SetMode(mode)
	w, err := z.CreateHeader(header)
	if err == nil && len(data) != 0 {
		_, err = w.Write(data)
	}
	return w, err
}

// The footer layout is shared with src/payload.h. Keep the executable immutable
// on macOS so its embedded ad-hoc code signature remains intact.
func writePayload(w io.Writer, id [16]byte, page []byte) error {
	counter := &countWriter{Writer: w}
	stream, err := zlib.NewWriterLevel(counter, zlib.BestCompression)
	if err != nil {
		return err
	}
	if _, err = stream.Write(page); err != nil {
		return err
	}
	if err = stream.Close(); err != nil {
		return err
	}
	footer := binary.LittleEndian.AppendUint32(id[:], counter.n)
	footer = binary.LittleEndian.AppendUint32(footer, uint32(len(page)))
	_, err = w.Write(append(footer, "WBN1"...))
	return err
}

type countWriter struct {
	io.Writer
	n uint32
}

func (w *countWriter) Write(b []byte) (int, error) {
	n, err := w.Writer.Write(b)
	w.n += uint32(n)
	return n, err
}

const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Player</string>
<key>CFBundleName</key><string>%s</string>
<key>CFBundleIdentifier</key><string>app.wasbas.p%s</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSMicrophoneUsageDescription</key><string>Measure audio levels when you enable the microphone.</string>
</dict></plist>`
