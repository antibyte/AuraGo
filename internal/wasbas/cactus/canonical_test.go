package cactus

import (
	"strings"
	"testing"
)

func TestCanonical(t *testing.T) {
	cases := []struct{ name, in, want string }{
		{"key order kept", `{"b":1,"a":2,"c":{"z":1,"y":2}}`, `{"b":1,"a":2,"c":{"z":1,"y":2}}`},
		{"nested timing keys", `{"x":{"ttft_ms":3,"k":[{"decode_tps":1,"v":2}]},"total_time_ms":5,"foo_sec":1,"bar_seconds":2,"ram_mb":9,"ms":1,"ok":true}`, `{"x":{"k":[{"v":2}]},"ok":true}`},
		{"suffix needs the underscore", `{"items":1,"hms":2,"ms_x":3}`, `{"items":1,"hms":2,"ms_x":3}`},
		{"numbers", `[30,0.5634,1e-7,1.5e+21,-0,1E2,0.1,123456789012345680000,1e21,1e-6,100,1.0,-2.5e-8,5e-324]`, `[30,0.5634,1e-7,1.5e+21,0,100,0.1,123456789012345680000,1e+21,0.000001,100,1,-2.5e-8,5e-324]`},
		{"number beyond double", `[1e999,-1e999]`, `[null,null]`},
		{"string escapes", "\"a\xe2\x80\xa8b\x5cu001f<&>\x5cu00e9\x5cn\x5ct\x5c\"\x5c\x5c\x5cb\x5cf\x5cr/\"", "\"a\xe2\x80\xa8b\x5cu001f<&>\xc3\xa9\x5cn\x5ct\x5c\"\x5c\x5c\x5cb\x5cf\x5cr/\""},
		{"duplicate keys", `{"a":1,"b":2,"a":3}`, `{"a":3,"b":2}`},
		{"integer keys first", `{"b":1,"10":2,"2":3,"01":4}`, `{"2":3,"10":2,"b":1,"01":4}`},
		{"scalars", `  null `, `null`},
		{"empty containers", `{"a":[],"b":{}}`, `{"a":[],"b":{}}`},
		{"whitespace", "{ \"a\" :\n[ 1 , 2 ] }", `{"a":[1,2]}`},
	}
	for _, c := range cases {
		got, err := Canonical(c.in)
		if err != nil {
			t.Errorf("%s: %v", c.name, err)
			continue
		}
		if got != c.want {
			t.Errorf("%s:\n got %s\nwant %s", c.name, got, c.want)
		}
	}
}

// TestCanonicalBroken feeds broken JSON: every input must give an error and none may panic.
func TestCanonicalBroken(t *testing.T) {
	bad := []string{
		"", " ", "{", "}", "[", "]", `{"a"`, `{"a":`, `{"a":1`, `{"a":1,}`, `[1,]`, `[1 2]`, `{1:2}`, `{"a" 1}`,
		`nul`, `tru`, `"abc`, `{"a":1}x`, `{"a":1}{}`, `[]]`, `01`, `.5`, `1.`, `-`, `+1`, `NaN`, `Infinity`,
		`{"a":1]`, `[1}`, "\x00", "\"\\x\"", "\"\\u12\"", "\"a\nb\"", "'a'", `{'a':1}`, `{"a":1,"a"}`, "\xef\xbb\xbf{}",
		`1e`, `1e+`, `[,1]`, `{,}`, `{"a":,}`, `:`, `,`,
		strings.Repeat("[", 100000), strings.Repeat(`{"a":`, 100000), strings.Repeat("[", 600) + strings.Repeat("]", 600),
	}
	for i, in := range bad {
		func() {
			defer func() {
				if r := recover(); r != nil {
					t.Errorf("case %d panicked: %v", i, r)
				}
			}()
			if got, err := Canonical(in); err == nil {
				short := in
				if len(short) > 40 {
					short = short[:40]
				}
				t.Errorf("case %d %q: no error, got %q", i, short, got)
			}
		}()
	}
}

func TestJSFloat(t *testing.T) {
	for in, want := range map[float64]string{
		0: "0", 1: "1", -1: "-1", 0.5: "0.5", 1e21: "1e+21", 1e20: "100000000000000000000", 1.5e-7: "1.5e-7",
		0.000001: "0.000001", 123.456: "123.456", 1e-7: "1e-7", -1.25e+30: "-1.25e+30", 4294967296: "4294967296",
	} {
		if got := jsFloat(in); got != want {
			t.Errorf("jsFloat(%v) = %s, want %s", in, got, want)
		}
	}
}
