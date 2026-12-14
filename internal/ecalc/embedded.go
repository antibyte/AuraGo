package ecalc

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"fmt"
	"io"

	"github.com/ulikunitz/xz"
)

// The ZIP directory preserves the paths required by Load. Compressing the
// entire archive lets XZ share repeated YAML and translations across files.
//
//go:generate python ../../scripts/build-ecalc-catalog.py
//go:embed catalog.zip.xz
var catalogArchive []byte

func embeddedCatalog() (*zip.Reader, error) {
	const maxBytes = 8 << 20
	reader, err := xz.NewReader(bytes.NewReader(catalogArchive))
	if err != nil {
		return nil, err
	}
	data, err := io.ReadAll(io.LimitReader(reader, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxBytes {
		return nil, fmt.Errorf("unpacked catalog exceeds %d bytes", maxBytes)
	}
	return zip.NewReader(bytes.NewReader(data), int64(len(data)))
}
