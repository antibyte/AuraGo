package cactus

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// maxDepth bounds the nesting of an engine answer. The answers are at most 256 KiB and untrusted.
const maxDepth = 512

// timingKeys are the fields that differ from run to run (ai-worker.js TIMING_KEYS); every key that ends in one of
// the suffixes goes as well.
var timingKeys = map[string]bool{
	"prefill_tps": true, "decode_tps": true, "ttft_ms": true, "pass_ms": true, "peak_ram_mb": true,
	"total_time_ms": true, "time_to_first_token_ms": true, "prefill_tokens_per_second": true,
	"decode_tokens_per_second": true, "ram_usage_mb": true, "ms": true, "elapsed_ms": true, "latency_ms": true,
}

var timingSuffix = regexp.MustCompile(`_(ms|tps|mb|sec|seconds)$`)

func isTimingKey(k string) bool { return timingKeys[k] || timingSuffix.MatchString(k) }

// Canonical removes the timing keys at any depth and writes the JSON again, so equal answers compare equal. It
// mirrors JSON.stringify(dropTiming(JSON.parse(text))) of ai-worker.js byte for byte: key order kept (integer-like
// keys first in ascending order, as a JavaScript object does), the last value of a duplicate key at the position of
// the first, numbers as Number::toString writes them, strings as JSON.stringify writes them. It never panics.
func Canonical(text string) (out string, err error) {
	defer func() {
		if r := recover(); r != nil {
			out, err = "", fmt.Errorf("cactus: canonical: %v", r)
		}
	}()
	dec := json.NewDecoder(strings.NewReader(text))
	dec.UseNumber()
	v, err := canonValue(dec, 0)
	if err != nil {
		return "", err
	}
	if _, err := dec.Token(); err != io.EOF {
		return "", errors.New("cactus: canonical: unexpected data after the value")
	}
	return v, nil
}

func eofErr(err error) error {
	if err == io.EOF {
		return io.ErrUnexpectedEOF
	}
	return err
}

func canonValue(dec *json.Decoder, depth int) (string, error) {
	if depth > maxDepth {
		return "", errors.New("cactus: canonical: nesting too deep")
	}
	tok, err := dec.Token()
	if err != nil {
		return "", eofErr(err)
	}
	switch t := tok.(type) {
	case json.Delim:
		switch t {
		case '{':
			return canonObject(dec, depth)
		case '[':
			return canonArray(dec, depth)
		}
		return "", errors.New("cactus: canonical: unexpected delimiter")
	case string:
		return quote(t), nil
	case json.Number:
		return jsNumber(t)
	case bool:
		if t {
			return "true", nil
		}
		return "false", nil
	case nil:
		return "null", nil
	}
	return "", errors.New("cactus: canonical: unexpected token")
}

func canonArray(dec *json.Decoder, depth int) (string, error) {
	var sb strings.Builder
	sb.WriteByte('[')
	for first := true; dec.More(); first = false {
		v, err := canonValue(dec, depth+1)
		if err != nil {
			return "", err
		}
		if !first {
			sb.WriteByte(',')
		}
		sb.WriteString(v)
	}
	if _, err := dec.Token(); err != nil {
		return "", eofErr(err)
	}
	sb.WriteByte(']')
	return sb.String(), nil
}

type member struct{ key, val string }

func canonObject(dec *json.Decoder, depth int) (string, error) {
	var ms []member
	at := map[string]int{}
	for dec.More() {
		kt, err := dec.Token()
		if err != nil {
			return "", eofErr(err)
		}
		key, ok := kt.(string)
		if !ok {
			return "", errors.New("cactus: canonical: object key is not a string")
		}
		v, err := canonValue(dec, depth+1)
		if err != nil {
			return "", err
		}
		if i, dup := at[key]; dup {
			ms[i].val = v // the last value at the position of the first
		} else {
			at[key] = len(ms)
			ms = append(ms, member{key, v})
		}
	}
	if _, err := dec.Token(); err != nil {
		return "", eofErr(err)
	}
	// A JavaScript object lists integer-like keys first, ascending, then the others in insertion order.
	var ints, rest []member
	for _, m := range ms {
		if isIndexKey(m.key) {
			ints = append(ints, m)
		} else {
			rest = append(rest, m)
		}
	}
	sort.SliceStable(ints, func(i, j int) bool {
		a, _ := strconv.ParseUint(ints[i].key, 10, 32)
		b, _ := strconv.ParseUint(ints[j].key, 10, 32)
		return a < b
	})
	var sb strings.Builder
	sb.WriteByte('{')
	first := true
	for _, m := range append(ints, rest...) {
		if isTimingKey(m.key) {
			continue
		}
		if !first {
			sb.WriteByte(',')
		}
		first = false
		sb.WriteString(quote(m.key))
		sb.WriteByte(':')
		sb.WriteString(m.val)
	}
	sb.WriteByte('}')
	return sb.String(), nil
}

// isIndexKey reports whether a property key is an array index: the canonical decimal form of an integer below 2^32-1.
func isIndexKey(k string) bool {
	if k == "" || len(k) > 10 || (len(k) > 1 && k[0] == '0') {
		return false
	}
	for i := 0; i < len(k); i++ {
		if k[i] < '0' || k[i] > '9' {
			return false
		}
	}
	v, err := strconv.ParseUint(k, 10, 64)
	return err == nil && v < 4294967295
}

// jsNumber writes a JSON number the way JSON.stringify writes the parsed value: a value beyond the double range
// becomes null.
func jsNumber(n json.Number) (string, error) {
	f, err := strconv.ParseFloat(string(n), 64)
	if err != nil {
		if errors.Is(err, strconv.ErrRange) && math.IsInf(f, 0) {
			return "null", nil
		}
		return "", fmt.Errorf("cactus: canonical: bad number %q", string(n))
	}
	return jsFloat(f), nil
}

// jsFloat is Number::toString(10) of ECMAScript for a finite value (JSON.stringify gives null for the others).
func jsFloat(f float64) string {
	if math.IsNaN(f) || math.IsInf(f, 0) {
		return "null"
	}
	if f == 0 {
		return "0" // also -0
	}
	sign := ""
	if f < 0 {
		sign, f = "-", -f
	}
	s := strconv.FormatFloat(f, 'e', -1, 64) // d[.ddd]e±dd, the shortest digits that round-trip
	mant, expText, _ := strings.Cut(s, "e")
	exp, _ := strconv.Atoi(expText)
	digits := strings.Replace(mant, ".", "", 1)
	k, n := len(digits), exp+1 // value = 0.digits × 10^n
	switch {
	case k <= n && n <= 21:
		return sign + digits + strings.Repeat("0", n-k)
	case 0 < n && n <= 21:
		return sign + digits[:n] + "." + digits[n:]
	case -6 < n && n <= 0:
		return sign + "0." + strings.Repeat("0", -n) + digits
	}
	e := n - 1
	es := "+"
	if e < 0 {
		es, e = "-", -e
	}
	if k == 1 {
		return sign + digits + "e" + es + strconv.Itoa(e)
	}
	return sign + digits[:1] + "." + digits[1:] + "e" + es + strconv.Itoa(e)
}

const hexDigits = "0123456789abcdef"

// quote writes s as JSON.stringify does: only the quote, the backslash and the control characters are escaped.
func quote(s string) string {
	var sb strings.Builder
	sb.Grow(len(s) + 2)
	sb.WriteByte('"')
	for _, r := range s {
		switch {
		case r == '"':
			sb.WriteString(`\"`)
		case r == '\\':
			sb.WriteString(`\\`)
		case r == '\b':
			sb.WriteString(`\b`)
		case r == '\f':
			sb.WriteString(`\f`)
		case r == '\n':
			sb.WriteString(`\n`)
		case r == '\r':
			sb.WriteString(`\r`)
		case r == '\t':
			sb.WriteString(`\t`)
		case r < 0x20:
			sb.WriteString(`\u00`)
			sb.WriteByte(hexDigits[r>>4])
			sb.WriteByte(hexDigits[r&15])
		default:
			sb.WriteRune(r)
		}
	}
	sb.WriteByte('"')
	return sb.String()
}
