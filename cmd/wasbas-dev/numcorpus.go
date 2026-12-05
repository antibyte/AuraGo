package main

import (
	"bytes"
	"fmt"
	"io"
	"math"
	"math/rand/v2"
	"os"
	"strconv"

	"aurago/internal/wasbas/numfmt"
)

func init() {
	register("numcorpus", "--out FILE [--seed N]", cmdNumCorpus)
}

// Corpus sizes; Part 0 §6.6 requires at least 10,000 f64, 8,000 f32 and 2,000 val entries.
const (
	corpusF64 = 10500
	corpusF32 = 8400
	corpusVal = 2100
)

// numCorpus is the JSON document of Part 0 §6.6.
type numCorpus struct {
	Version int         `json:"version"`
	F64     [][2]string `json:"f64"`
	F32     [][2]string `json:"f32"`
	Val     [][2]string `json:"val"`
}

func cmdNumCorpus(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("numcorpus", stderr)
	out := fl.String("out", "", "output JSON file (required)")
	seed := fl.Uint64("seed", 1, "random seed")
	pos, err := parseFlags(fl, args)
	if err != nil {
		return exitUsage
	}
	if len(pos) != 0 || *out == "" {
		fmt.Fprintln(stderr, "numcorpus: --out is required and no PATH is taken")
		return exitUsage
	}
	c := buildCorpus(*seed)
	var buf bytes.Buffer
	if err := writeJSON(&buf, c); err != nil {
		fmt.Fprintf(stderr, "numcorpus: %v\n", err)
		return exitUsage
	}
	if err := os.WriteFile(*out, buf.Bytes(), 0o644); err != nil {
		fmt.Fprintf(stderr, "numcorpus: %v\n", err)
		return exitUsage
	}
	fmt.Fprintf(stdout, "numcorpus: %d f64, %d f32, %d val entries written to %s\n", len(c.F64), len(c.F32), len(c.Val), *out)
	return exitOK
}

func buildCorpus(seed uint64) numCorpus {
	rng := rand.New(rand.NewPCG(seed, 0x6a09e667f3bcc909))
	c := numCorpus{Version: 1}
	for _, x := range f64Values(rng) {
		c.F64 = append(c.F64, [2]string{fmt.Sprintf("%016x", math.Float64bits(x)), numfmt.FormatDouble(x)})
	}
	for _, x := range f32Values(rng) {
		c.F32 = append(c.F32, [2]string{fmt.Sprintf("%08x", math.Float32bits(x)), numfmt.FormatSingle(x)})
	}
	for _, s := range valInputs(rng) {
		c.Val = append(c.Val, [2]string{s, fmt.Sprintf("%016x", math.Float64bits(numfmt.ParseVal(s)))})
	}
	return c
}

// f64Set keeps float64 values in insertion order without duplicate bit patterns.
type f64Set struct {
	seen map[uint64]bool
	list []float64
}

func (s *f64Set) add(x float64) {
	b := math.Float64bits(x)
	if !s.seen[b] {
		s.seen[b] = true
		s.list = append(s.list, x)
	}
}

func (s *f64Set) addSigned(x float64) {
	s.add(x)
	s.add(-x)
}

func (s *f64Set) addNear(x float64) {
	s.addSigned(x)
	s.addSigned(math.Nextafter(x, math.Inf(1)))
	s.addSigned(math.Nextafter(x, math.Inf(-1)))
}

func parse64(text string) float64 {
	v, _ := strconv.ParseFloat(text, 64)
	return v
}

func parse32(text string) float32 {
	v, _ := strconv.ParseFloat(text, 32)
	return float32(v)
}

// randomDecimal returns 1..maxDigits significant digits with an exponent in ±maxExp.
func randomDecimal(rng *rand.Rand, maxDigits, maxExp int) string {
	n := 1 + rng.IntN(maxDigits)
	digits := make([]byte, n)
	digits[0] = byte('1' + rng.IntN(9))
	for i := 1; i < n; i++ {
		digits[i] = byte('0' + rng.IntN(10))
	}
	return string(digits) + "e" + strconv.Itoa(rng.IntN(2*maxExp+1)-maxExp)
}

func f64Values(rng *rand.Rand) []float64 {
	s := &f64Set{seen: map[uint64]bool{}}
	s.addSigned(0)
	s.addSigned(math.Inf(1))
	s.add(math.NaN())
	s.addNear(math.SmallestNonzeroFloat64)
	s.addNear(math.Float64frombits(0x000fffffffffffff))
	s.addNear(math.Float64frombits(0x0010000000000000))
	s.addNear(math.MaxFloat64)
	for k := -30; k <= 30; k++ {
		s.addNear(parse64("1e" + strconv.Itoa(k)))
	}
	for k := -1074; k <= 1023; k += 7 {
		s.addNear(math.Ldexp(1, k))
	}
	for k := -60; k <= 60; k++ {
		s.addNear(math.Ldexp(1, k))
	}
	// Neighbours of the fixed/exponential thresholds of §6.6 step 4 (-5 <= e <= 15).
	for _, text := range []string{"1e-5", "1e-6", "9.99999e-6", "0.000099999", "1e15", "1e16", "9.999999999999999e15", "123456789012345.6", "1234567890123456.7"} {
		s.addNear(parse64(text))
	}
	for i := 0; i <= 1000; i++ {
		s.addSigned(float64(i))
	}
	for k := 1; k <= 15; k++ {
		p := math.Pow10(k)
		s.addSigned(p - 1)
		s.addSigned(p + 1)
	}
	s.addNear(1 << 53)
	s.addSigned(1<<53 - 1)
	a, b := 0.1, 0.2
	s.addSigned(a + b)
	for _, x := range []float64{0.1, 0.2, 0.3, 2.5, 1.0 / 3, 2.0 / 3, math.Pi, math.E, 1e21, 1e22, 1e23} {
		s.addSigned(x)
	}
	for len(s.list) < corpusF64 {
		switch rng.IntN(3) {
		case 0:
			s.add(math.Float64frombits(rng.Uint64()))
		case 1:
			s.addSigned(float64(rng.Int64N(1 << 53)))
		default:
			s.addSigned(parse64(randomDecimal(rng, 17, 30)))
		}
	}
	return s.list
}

// f32Set keeps float32 values in insertion order without duplicate bit patterns.
type f32Set struct {
	seen map[uint32]bool
	list []float32
}

func (s *f32Set) add(x float32) {
	b := math.Float32bits(x)
	if !s.seen[b] {
		s.seen[b] = true
		s.list = append(s.list, x)
	}
}

func (s *f32Set) addSigned(x float32) {
	s.add(x)
	s.add(-x)
}

func (s *f32Set) addNear(x float32) {
	s.addSigned(x)
	s.addSigned(math.Nextafter32(x, float32(math.Inf(1))))
	s.addSigned(math.Nextafter32(x, float32(math.Inf(-1))))
}

func f32Values(rng *rand.Rand) []float32 {
	s := &f32Set{seen: map[uint32]bool{}}
	s.addSigned(0)
	s.addSigned(float32(math.Inf(1)))
	s.add(float32(math.NaN()))
	s.addNear(math.Float32frombits(1))
	s.addNear(math.Float32frombits(0x007fffff))
	s.addNear(math.Float32frombits(0x00800000))
	s.addNear(math.MaxFloat32)
	for k := -30; k <= 30; k++ {
		s.addNear(parse32("1e" + strconv.Itoa(k)))
	}
	for k := -149; k <= 127; k++ {
		s.addNear(float32(math.Ldexp(1, k)))
	}
	// Single thresholds (-5 <= e <= 7) and the Part 0 edge values ±(2^24, 2^24+2, 1e7, 9999999, 0.1).
	for _, text := range []string{"1e-5", "1e-6", "9.99999e-6", "1e7", "1e8", "9999999", "99999999", "16777216", "16777218", "0.1", "0.00001"} {
		s.addNear(parse32(text))
	}
	for i := 0; i <= 1000; i++ {
		s.addSigned(float32(i))
	}
	for len(s.list) < corpusF32 {
		switch rng.IntN(3) {
		case 0:
			s.add(math.Float32frombits(rng.Uint32()))
		case 1:
			s.addSigned(float32(rng.IntN(1 << 24)))
		default:
			s.addSigned(parse32(randomDecimal(rng, 9, 20)))
		}
	}
	return s.list
}

func valInputs(rng *rand.Rand) []string {
	seen := map[string]bool{}
	var list []string
	add := func(text string) {
		if !seen[text] {
			seen[text] = true
			list = append(list, text)
		}
	}
	fixed := []string{
		"  12abc", "-3.5e2", "1e", ".5", "&HFF", "1_000", "- 3", "", "-0",
		"&hff", "&O17", "&o777", "&B1010", "&b2", "&H", "&", "&G1", "&HFFFFFFFFFFFFFFFFFFFF",
		"\t42", " \t -7.25", "+.5e-1", "1.5D3", "1d2", "2E+3", "1e+", "1e-", "e5", ".", "-.", "+", "-",
		"0x10", "12.34.56", "007", "1E+05", "1e999999", "1e-999999", "1e1234567", "-1e1234567", "1e0000005",
		"9007199254740993", "123456789012345678901234567890", "0.1", "1,5", "3 4",
		"0.000000000000000000000000000001", "4.9e-324", "2.4703282292062328e-324", "1.7976931348623159e308",
	}
	for _, text := range fixed {
		add(text)
	}
	for len(list) < corpusVal {
		add(randomValInput(rng))
	}
	return list
}

// randomValInput builds ASCII Val inputs: spaces, a sign, digits, a fraction, an
// exponent with an optional sign, trailing junk, and sometimes a &H/&O/&B literal.
func randomValInput(rng *rand.Rand) string {
	var b []byte
	for i := rng.IntN(3); i > 0; i-- {
		b = append(b, " \t"[rng.IntN(2)])
	}
	if rng.IntN(8) == 0 {
		b = append(b, '&', "HhOoBb"[rng.IntN(6)])
		for i := rng.IntN(12); i > 0; i-- {
			b = append(b, "0123456789abcdefABCDEFxz"[rng.IntN(24)])
		}
		return string(b)
	}
	if rng.IntN(3) == 0 {
		b = append(b, "+-"[rng.IntN(2)])
	}
	b = appendDigits(b, rng, rng.IntN(7))
	if rng.IntN(2) == 0 {
		b = append(b, '.')
		b = appendDigits(b, rng, rng.IntN(7))
	}
	if rng.IntN(2) == 0 {
		b = append(b, "eEdD"[rng.IntN(4)])
		if rng.IntN(2) == 0 {
			b = append(b, "+-"[rng.IntN(2)])
		}
		n := rng.IntN(4)
		if rng.IntN(10) == 0 {
			n = 7
		}
		b = appendDigits(b, rng, n)
	}
	if rng.IntN(4) == 0 {
		b = append(b, "x_, a"[rng.IntN(5)])
	}
	return string(b)
}

func appendDigits(b []byte, rng *rand.Rand, n int) []byte {
	for ; n > 0; n-- {
		b = append(b, byte('0'+rng.IntN(10)))
	}
	return b
}
