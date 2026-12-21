package radar

import (
	"bufio"
	"bytes"
	"compress/gzip"
	_ "embed"
	"strings"
	"sync"
)

//go:embed oui_data.gz
var embeddedOUIGzip []byte

var (
	ouiOnce  sync.Once
	ouiTable map[string]string
)

func loadOUITable() {
	ouiTable = make(map[string]string, 512)
	gz, err := gzip.NewReader(bytes.NewReader(embeddedOUIGzip))
	if err != nil {
		return
	}
	defer gz.Close()
	scanner := bufio.NewScanner(gz)
	for scanner.Scan() {
		line := scanner.Text()
		prefix, vendor, ok := strings.Cut(line, "\t")
		if !ok || len(prefix) != 6 || vendor == "" {
			continue
		}
		ouiTable[strings.ToUpper(prefix)] = vendor
	}
}

// LookupMAC resolves a MAC address against the embedded offline IEEE OUI table
// and reports whether its IEEE U/L (locally administered / randomized) bit is set.
func LookupMAC(raw string) (vendor string, randomized bool) {
	norm := normalizeMAC(raw)
	if norm == "" {
		return "", false
	}
	clean := strings.ReplaceAll(norm, ":", "")
	if len(clean) != 12 {
		return "", false
	}
	// Locally administered address check (bit 1 of first octet).
	if hi, ok1 := hexVal(clean[0]); ok1 {
		if lo, ok2 := hexVal(clean[1]); ok2 {
			b0 := (hi << 4) | lo
			if b0&0x02 != 0 {
				// Still check OUI table for known virtualized prefixes like QEMU/Docker/Hyper-V
				ouiOnce.Do(loadOUITable)
				if v, ok := ouiTable[clean[:6]]; ok {
					return v, false
				}
				return "", true
			}
		}
	}
	ouiOnce.Do(loadOUITable)
	return ouiTable[clean[:6]], false
}
