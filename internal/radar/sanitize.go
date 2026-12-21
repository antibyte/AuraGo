package radar

import (
	"fmt"
	"net"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// sanitizeText removes control characters, ensures valid UTF-8, collapses runs of
// whitespace, trims edges, and caps the result to maxRunes.
func sanitizeText(s string, maxRunes int) string {
	if s == "" {
		return ""
	}
	if !utf8.ValidString(s) {
		s = strings.ToValidUTF8(s, "")
	}
	var b strings.Builder
	b.Grow(min(len(s), maxRunes*4))
	lastSpace := true
	runes := 0
	for _, r := range s {
		if r == '\r' || r == '\n' || r == '\t' || unicode.IsSpace(r) {
			if !lastSpace && (maxRunes <= 0 || runes < maxRunes) {
				b.WriteByte(' ')
				lastSpace = true
				runes++
			}
			continue
		}
		if r < 0x20 || r == 0x7f || unicode.IsControl(r) {
			continue
		}
		if maxRunes > 0 && runes >= maxRunes {
			break
		}
		b.WriteRune(r)
		lastSpace = false
		runes++
	}
	return strings.TrimSpace(b.String())
}

// normalizeMAC returns uppercase colon-separated MAC ("AA:BB:CC:DD:EE:FF") or "".
// Rejects broadcast, all-zero, and multicast MACs.
func normalizeMAC(raw string) string {
	cleaned := strings.TrimSpace(raw)
	if cleaned == "" {
		return ""
	}
	// Accept common formats: aa:bb:cc:dd:ee:ff, aa-bb-cc-dd-ee-ff, aabb.ccdd.eeff, aabbccddeeff
	cleaned = strings.NewReplacer(":", "", "-", "", ".", "").Replace(cleaned)
	if len(cleaned) != 12 {
		return ""
	}
	var b [6]byte
	for i := 0; i < 6; i++ {
		hi, ok1 := hexVal(cleaned[i*2])
		lo, ok2 := hexVal(cleaned[i*2+1])
		if !ok1 || !ok2 {
			return ""
		}
		b[i] = (hi << 4) | lo
	}
	hw := net.HardwareAddr(b[:])
	// Reject 00:00:00:00:00:00 and ff:ff:ff:ff:ff:ff
	allZero, allFF := true, true
	for _, v := range b {
		if v != 0x00 {
			allZero = false
		}
		if v != 0xff {
			allFF = false
		}
	}
	if allZero || allFF {
		return ""
	}
	// Reject multicast bit (bit 0 of first octet)
	if b[0]&0x01 != 0 {
		return ""
	}
	return strings.ToUpper(fmt.Sprintf("%02x:%02x:%02x:%02x:%02x:%02x", hw[0], hw[1], hw[2], hw[3], hw[4], hw[5]))
}

func hexVal(c byte) (byte, bool) {
	switch {
	case c >= '0' && c <= '9':
		return c - '0', true
	case c >= 'a' && c <= 'f':
		return c - 'a' + 10, true
	case c >= 'A' && c <= 'F':
		return c - 'A' + 10, true
	default:
		return 0, false
	}
}

// hostKeyFor derives a stable persistence key for a device: normalized MAC when
// known (unless randomized), otherwise IP.
func hostKeyFor(ip, mac string, randomized bool) string {
	norm := normalizeMAC(mac)
	if norm != "" && !randomized {
		return "mac:" + strings.ToLower(strings.ReplaceAll(norm, ":", ""))
	}
	return "ip:" + strings.TrimSpace(ip)
}

func appendUniqueString(list []string, val string) []string {
	val = strings.TrimSpace(val)
	if val == "" || slices.Contains(list, val) {
		return list
	}
	return append(list, val)
}

func appendHostname(list []HostnameEntry, value, source string) []HostnameEntry {
	clean := strings.TrimSuffix(sanitizeText(value, 160), ".")
	if clean == "" || strings.EqualFold(clean, "localhost") {
		return list
	}
	for _, existing := range list {
		if strings.EqualFold(existing.Value, clean) && existing.Source == source {
			return list
		}
	}
	return append(list, HostnameEntry{Value: clean, Source: source})
}

func cleanHostDisplayName(h *HostRecord) string {
	if h.CustomLabel != "" {
		return h.CustomLabel
	}
	priority := []string{"inventory", "infra", "fritzbox", "mdns", "upnp", "smb", "netbios", "snmp", "tls", "rdns"}
	for _, src := range priority {
		for _, entry := range h.Hostnames {
			if entry.Source == src && entry.Value != "" {
				return entry.Value
			}
		}
	}
	if h.UPnP != nil && h.UPnP.FriendlyName != "" {
		return h.UPnP.FriendlyName
	}
	if h.Vendor != "" {
		return h.Vendor + " (" + h.IP + ")"
	}
	return h.IP
}
